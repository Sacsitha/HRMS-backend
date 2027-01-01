const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const app = require("../src/app");
const prisma = require("../src/config/prisma");
const { SESSION_COOKIE_NAME } = require("../src/config/session");
const { hashSessionId } = require("../src/utils/session");

const sessionId = "training-api-test-session";
const sessionHash = hashSessionId(sessionId);
const originalMethods = [];
const sessionCookie = `${SESSION_COOKIE_NAME}=${sessionId}`;
let server;
let baseUrl;

function replaceMethod(target, methodName, implementation) {
    if (!originalMethods.some((entry) => entry.target === target && entry.methodName === methodName)) {
        originalMethods.push({ target, methodName, original: target[methodName] });
    }
    target[methodName] = implementation;
}

function restoreMethods() {
    for (const { target, methodName, original } of originalMethods) {
        target[methodName] = original;
    }
    originalMethods.length = 0;
}

function sampleCourse(courseId) {
    return {
        courseId,
        title: `Training ${courseId}`,
        description: "A sample course description.",
        category: "Professional skills",
        trainer: "Training Coordinator",
        durationDays: 2,
        level: "Beginner",
        isActive: true
    };
}

before(async () => {
    replaceMethod(prisma.session, "findUnique", async ({ where }) =>
        where.sessionHash === sessionHash
            ? { userId: 17, expiresAt: new Date(Date.now() + 60_000) }
            : null);
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    restoreMethods();
    await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
    });
});

test("training course API requires an authenticated session", async () => {
    const response = await fetch(`${baseUrl}/api/training/courses`);
    assert.equal(response.status, 401);
});

test("course listing returns status for the current employee only", async () => {
    let query;
    replaceMethod(prisma.employee, "findUnique", async ({ where }) => {
        assert.deepEqual(where, { userId: 17 });
        return { employeeId: 42, isActive: true };
    });
    replaceMethod(prisma.trainingCourse, "findMany", async (args) => {
        query = args;
        return [
            { ...sampleCourse(1), enrollments: [] },
            {
                ...sampleCourse(2),
                enrollments: [{
                    enrollmentId: 8,
                    status: "ENROLLED",
                    progress: 20,
                    startDate: new Date("2027-03-01T00:00:00.000Z"),
                    endDate: null,
                    mode: "Online"
                }]
            },
            {
                ...sampleCourse(3),
                enrollments: [{
                    enrollmentId: 9,
                    status: "COMPLETED",
                    progress: 100,
                    startDate: null,
                    endDate: null,
                    mode: "In person"
                }]
            }
        ];
    });

    const response = await fetch(`${baseUrl}/api/training/courses`, {
        headers: { Cookie: sessionCookie }
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(query.where, { isActive: true });
    assert.deepEqual(query.include.enrollments.where, { employeeId: 42 });
    assert.deepEqual(body.courses.map((course) => course.status), ["available", "enrolled", "completed"]);
    assert.equal(body.courses[1].startDate, "2027-03-01");
    assert.equal(body.courses[2].progress, 100);
});

test("enrollment persists the authenticated employee and selected course", async () => {
    const course = sampleCourse(5);
    let savedEnrollment;
    replaceMethod(prisma.employee, "findUnique", async () => ({ employeeId: 42, isActive: true }));
    replaceMethod(prisma.trainingCourse, "findUnique", async () => ({
        courseId: course.courseId,
        isActive: true
    }));
    replaceMethod(prisma.trainingEnrollment, "findUnique", async () => null);
    replaceMethod(prisma.trainingEnrollment, "create", async ({ data }) => {
        savedEnrollment = data;
        return {
            enrollmentId: 21,
            ...data,
            status: "ENROLLED",
            progress: 0,
            course
        };
    });

    const response = await fetch(`${baseUrl}/api/training/courses/5/enroll`, {
        method: "POST",
        headers: { Cookie: sessionCookie, "Content-Type": "application/json" },
        body: JSON.stringify({
            startDate: "2027-03-01",
            endDate: "2027-03-02",
            mode: "Online",
            comments: "Please share the course materials."
        })
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(savedEnrollment.employeeId, 42);
    assert.equal(savedEnrollment.courseId, 5);
    assert.equal(savedEnrollment.startDate.toISOString(), "2027-03-01T00:00:00.000Z");
    assert.equal(body.course.status, "enrolled");
    assert.equal(body.course.title, course.title);
});

test("enrollment rejects spoofed employee IDs and invalid dates", async () => {
    const spoofedResponse = await fetch(`${baseUrl}/api/training/courses/5/enroll`, {
        method: "POST",
        headers: { Cookie: sessionCookie, "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "Online", employeeId: 99 })
    });
    const invalidDateResponse = await fetch(`${baseUrl}/api/training/courses/5/enroll`, {
        method: "POST",
        headers: { Cookie: sessionCookie, "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "Online", startDate: "2027-02-30" })
    });

    assert.equal(spoofedResponse.status, 422);
    assert.equal(invalidDateResponse.status, 422);
});

test("an employee cannot enroll in the same course twice", async () => {
    replaceMethod(prisma.employee, "findUnique", async () => ({ employeeId: 42, isActive: true }));
    replaceMethod(prisma.trainingCourse, "findUnique", async () => ({
        courseId: 5,
        isActive: true
    }));
    replaceMethod(prisma.trainingEnrollment, "findUnique", async () => ({ enrollmentId: 21 }));

    const response = await fetch(`${baseUrl}/api/training/courses/5/enroll`, {
        method: "POST",
        headers: { Cookie: sessionCookie, "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "In person" })
    });

    assert.equal(response.status, 409);
    assert.match((await response.json()).message, /already enrolled/i);
});
