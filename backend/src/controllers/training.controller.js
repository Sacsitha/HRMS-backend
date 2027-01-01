const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const {
    assertAllowedFields,
    parseDateOnly,
    parsePositiveInteger
} = require("../utils/requestValidation");

const enrollmentFields = ["startDate", "endDate", "mode", "comments"];

function toDateOnly(value) {
    return value ? value.toISOString().slice(0, 10) : null;
}

function serializeCourse(course, enrollment) {
    const startDate = toDateOnly(enrollment?.startDate);
    const endDate = toDateOnly(enrollment?.endDate);

    return {
        id: course.courseId,
        title: course.title,
        description: course.description,
        category: course.category,
        trainer: course.trainer,
        durationDays: course.durationDays,
        level: course.level,
        status: enrollment ? enrollment.status.toLowerCase() : "available",
        startDate: enrollment ? startDate || "Not scheduled" : null,
        endDate: enrollment ? endDate || "Not scheduled" : null,
        enrollmentStartDate: startDate,
        enrollmentEndDate: endDate,
        enrollmentId: enrollment?.enrollmentId ?? null,
        mode: enrollment?.mode ?? null,
        progress: enrollment?.progress ?? 0
    };
}

async function getActiveEmployee(userId) {
    const employee = await prisma.employee.findUnique({
        where: { userId },
        select: { employeeId: true, isActive: true }
    });

    if (!employee || !employee.isActive) {
        throw new AppError("An active employee profile is required for training.", 403, "FORBIDDEN");
    }

    return employee;
}

async function getTrainingCourses(req, res, next) {
    try {
        const employee = await getActiveEmployee(req.auth.userId);
        const courses = await prisma.trainingCourse.findMany({
            where: { isActive: true },
            orderBy: { title: "asc" },
            include: {
                enrollments: {
                    where: { employeeId: employee.employeeId },
                    select: {
                        enrollmentId: true,
                        status: true,
                        progress: true,
                        startDate: true,
                        endDate: true,
                        mode: true
                    }
                }
            }
        });

        return res.status(200).json({
            courses: courses.map((course) => serializeCourse(course, course.enrollments[0]))
        });
    } catch (error) {
        return next(error);
    }
}

function validateEnrollment(body) {
    assertAllowedFields(body, enrollmentFields, "Enrollment");

    if (body.mode !== "Online" && body.mode !== "In person") {
        throw new AppError("mode must be Online or In person.", 422, "VALIDATION_ERROR");
    }

    const startDate = body.startDate === undefined || body.startDate === null || body.startDate === ""
        ? null
        : parseDateOnly(body.startDate, "startDate");
    const endDate = body.endDate === undefined || body.endDate === null || body.endDate === ""
        ? null
        : parseDateOnly(body.endDate, "endDate");

    if (startDate && endDate && endDate < startDate) {
        throw new AppError("endDate must be on or after startDate.", 422, "VALIDATION_ERROR");
    }

    if (
        body.comments !== undefined
        && body.comments !== null
        && (typeof body.comments !== "string" || body.comments.length > 2000)
    ) {
        throw new AppError("comments must be a string of 2000 characters or fewer.", 422, "VALIDATION_ERROR");
    }

    return {
        startDate,
        endDate,
        mode: body.mode,
        comments: typeof body.comments === "string" ? body.comments.trim() || null : null
    };
}

async function enrollInCourse(req, res, next) {
    try {
        const courseId = parsePositiveInteger(req.params.courseId, "courseId");
        const enrollmentData = validateEnrollment(req.body);
        const employee = await getActiveEmployee(req.auth.userId);
        const course = await prisma.trainingCourse.findUnique({
            where: { courseId },
            select: { courseId: true, isActive: true }
        });

        if (!course || !course.isActive) {
            throw new AppError("Training course not found.", 404, "NOT_FOUND");
        }

        const existingEnrollment = await prisma.trainingEnrollment.findUnique({
            where: {
                employeeId_courseId: {
                    employeeId: employee.employeeId,
                    courseId
                }
            }
        });
        if (existingEnrollment) {
            throw new AppError("You are already enrolled in this course.", 409, "ALREADY_ENROLLED");
        }

        const enrollment = await prisma.trainingEnrollment.create({
            data: {
                ...enrollmentData,
                employeeId: employee.employeeId,
                courseId
            },
            include: { course: true }
        });

        return res.status(201).json({
            message: "Successfully enrolled in the training course.",
            course: serializeCourse(enrollment.course, enrollment)
        });
    } catch (error) {
        if (error && error.code === "P2002") {
            return next(new AppError("You are already enrolled in this course.", 409, "ALREADY_ENROLLED"));
        }
        return next(error);
    }
}

module.exports = { enrollInCourse, getTrainingCourses, serializeCourse, validateEnrollment };
