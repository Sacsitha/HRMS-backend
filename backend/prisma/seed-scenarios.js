require("dotenv").config();

const { createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { Prisma, PrismaClient } = require("@prisma/client");
const { hashPassword } = require("../src/utils/password");

const prisma = new PrismaClient();
const marker = "[HRMS-TEST]";
const documentKey = "00000000-0000-4000-8000-000000000001";
const demoPassword = "LocalOnly-Demo-2026!";
const date = (value) => new Date(`${value}T00:00:00.000Z`);
const timestamp = (value) => new Date(value);
const digest = (value) => createHash("sha256").update(`${marker}:${value}`).digest("hex");

function assertLocalScenarioDatabase() {
    if (!process.env.DATABASE_URL) {
        throw new Error("DATABASE_URL must point to the local hrms_local database.");
    }

    const url = new URL(process.env.DATABASE_URL);
    if (
        !["localhost", "127.0.0.1", "::1"].includes(url.hostname)
        || url.pathname !== "/hrms_local"
    ) {
        throw new Error("Scenario data can only be seeded into localhost/hrms_local.");
    }
}

async function ensureBy(delegate, idField, where, data) {
    const existing = await delegate.findFirst({
        where,
        select: { [idField]: true }
    });

    if (existing) {
        return delegate.update({
            where: { [idField]: existing[idField] },
            data
        });
    }

    return delegate.create({ data });
}

function makeFixturePdf() {
    const stream = "BT /F1 12 Tf 24 72 Td (Synthetic HRMS test document) Tj ET\n";
    const objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 120] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        `<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}endstream`,
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
    ];

    let content = "%PDF-1.4\n";
    const offsets = [0];
    objects.forEach((object, index) => {
        offsets.push(Buffer.byteLength(content, "ascii"));
        content += `${index + 1} 0 obj\n${object}\nendobj\n`;
    });

    const crossReferenceOffset = Buffer.byteLength(content, "ascii");
    content += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets.slice(1)) {
        content += `${String(offset).padStart(10, "0")} 00000 n \n`;
    }
    content += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
    content += `startxref\n${crossReferenceOffset}\n%%EOF\n`;
    return Buffer.from(content, "ascii");
}

async function ensureFixtureDocumentFile() {
    const directory = path.resolve(
        process.env.EMPLOYEE_DOCUMENT_DIRECTORY
            || path.join(__dirname, "..", "private-employee-documents")
    );
    const filePath = path.join(directory, documentKey);
    const contents = makeFixturePdf();

    await fs.mkdir(directory, { recursive: true });
    try {
        const existing = await fs.readFile(filePath);
        if (!existing.equals(contents)) {
            throw new Error(`Refusing to overwrite an unexpected file at ${filePath}`);
        }
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
        await fs.writeFile(filePath, contents, { flag: "wx" });
    }
    return contents.length;
}

async function seedData(tx, documentSize) {
    const roleDefinitions = [
        { roleName: "System Admin", description: "Manages accounts and permissions" },
        { roleName: "HR Manager", description: "Manages HR operations" },
        { roleName: "HR Officer", description: "Maintains employee records" },
        { roleName: "Department Manager", description: "Reviews department requests" },
        { roleName: "Recruiter", description: "Manages recruitment" },
        { roleName: "Employee", description: "Employee self-service" }
    ];
    const roles = {};
    for (const role of roleDefinitions) {
        roles[role.roleName] = await tx.role.upsert({
            where: { roleName: role.roleName },
            create: role,
            update: { description: role.description }
        });
    }

    const peopleOps = await ensureBy(
        tx.department,
        "departmentId",
        { name: `${marker} People Operations` },
        { name: `${marker} People Operations`, description: "Synthetic HR department for local verification." }
    );
    const engineering = await ensureBy(
        tx.department,
        "departmentId",
        { name: `${marker} Engineering` },
        { name: `${marker} Engineering`, description: "Synthetic engineering department for local verification." }
    );

    const positionData = [
        { departmentId: peopleOps.departmentId, name: `${marker} HR Manager` },
        { departmentId: peopleOps.departmentId, name: `${marker} Recruiter` },
        { departmentId: engineering.departmentId, name: `${marker} Engineering Manager` },
        { departmentId: engineering.departmentId, name: `${marker} Software Engineer` }
    ];
    const positions = {};
    for (const position of positionData) {
        positions[position.name] = await tx.jobPosition.upsert({
            where: {
                departmentId_name: {
                    departmentId: position.departmentId,
                    name: position.name
                }
            },
            create: position,
            update: { description: "Synthetic position for local scenario verification." }
        });
    }

    const passwordHash = await hashPassword(demoPassword);
    const userDefinitions = [
        { key: "admin", email: "seed.admin@example.invalid", role: "System Admin" },
        { key: "hr", email: "seed.hr@example.invalid", role: "HR Manager" },
        { key: "manager", email: "seed.manager@example.invalid", role: "Department Manager" },
        { key: "recruiter", email: "seed.recruiter@example.invalid", role: "Recruiter" },
        { key: "employee", email: "seed.employee@example.invalid", role: "Employee" },
        { key: "inactive", email: "seed.inactive@example.invalid", role: "Employee" }
    ];
    const users = {};
    for (const definition of userDefinitions) {
        users[definition.key] = await tx.user.upsert({
            where: { email: definition.email },
            create: { email: definition.email, passwordHash },
            update: {}
        });
        await tx.userRole.upsert({
            where: {
                userId_roleId: {
                    userId: users[definition.key].userId,
                    roleId: roles[definition.role].roleId
                }
            },
            create: {
                userId: users[definition.key].userId,
                roleId: roles[definition.role].roleId
            },
            update: {}
        });
    }
    await tx.userRole.upsert({
        where: {
            userId_roleId: {
                userId: users.hr.userId,
                roleId: roles["HR Officer"].roleId
            }
        },
        create: {
            userId: users.hr.userId,
            roleId: roles["HR Officer"].roleId
        },
        update: {}
    });

    const employeeDefinitions = [
        {
            key: "admin",
            fullName: "Avery Admin",
            email: "seed.admin@example.invalid",
            phone: "+12025550101",
            nationalId: "TEST00000001",
            departmentId: peopleOps.departmentId,
            positionId: positions[`${marker} HR Manager`].positionId,
            userId: users.admin.userId,
            isActive: true
        },
        {
            key: "hr",
            fullName: "Harper HR",
            email: "seed.hr@example.invalid",
            phone: "+12025550102",
            nationalId: "TEST00000002",
            departmentId: peopleOps.departmentId,
            positionId: positions[`${marker} HR Manager`].positionId,
            userId: users.hr.userId,
            isActive: true
        },
        {
            key: "manager",
            fullName: "Morgan Manager",
            email: "seed.manager@example.invalid",
            phone: "+12025550103",
            nationalId: "TEST00000003",
            departmentId: engineering.departmentId,
            positionId: positions[`${marker} Engineering Manager`].positionId,
            userId: users.manager.userId,
            isActive: true
        },
        {
            key: "recruiter",
            fullName: "Riley Recruiter",
            email: "seed.recruiter@example.invalid",
            phone: "+12025550104",
            nationalId: "TEST00000004",
            departmentId: peopleOps.departmentId,
            positionId: positions[`${marker} Recruiter`].positionId,
            userId: users.recruiter.userId,
            isActive: true
        },
        {
            key: "employee",
            fullName: "Casey Employee",
            email: "seed.employee@example.invalid",
            phone: "+12025550105",
            nationalId: "TEST00000005",
            departmentId: engineering.departmentId,
            positionId: positions[`${marker} Software Engineer`].positionId,
            userId: users.employee.userId,
            isActive: true
        },
        {
            key: "inactive",
            fullName: "Jordan Inactive",
            email: "seed.inactive@example.invalid",
            phone: "+12025550106",
            nationalId: "TEST00000006",
            departmentId: engineering.departmentId,
            positionId: positions[`${marker} Software Engineer`].positionId,
            userId: users.inactive.userId,
            isActive: false
        }
    ];
    const employees = {};
    for (const definition of employeeDefinitions) {
        const { key, ...data } = definition;
        employees[key] = await tx.employee.upsert({
            where: { email: data.email },
            create: {
                ...data,
                dateOfBirth: date("1990-01-15"),
                gender: "Not specified",
                nationality: "Synthetic",
                maritalStatus: "Not specified",
                personalEmail: `personal.${key}@example.invalid`,
                residentialAddress: "100 Example Street",
                city: "Example City",
                country: "Example Country",
                postalCode: "00000",
                alternativePhone: "+12025550999"
            },
            update: {
                fullName: data.fullName,
                phone: data.phone,
                userId: data.userId,
                departmentId: data.departmentId,
                positionId: data.positionId,
                isActive: data.isActive
            }
        });
    }

    const employmentDefinitions = [
        { employee: "employee", status: "Active", startDate: "2022-01-10", endDate: null },
        { employee: "manager", status: "Leave", startDate: "2020-04-15", endDate: null },
        { employee: "inactive", status: "Terminated", startDate: "2019-06-01", endDate: "2025-11-30" }
    ];
    for (const record of employmentDefinitions) {
        const employee = employees[record.employee];
        await ensureBy(
            tx.employmentRecord,
            "employmentRecordId",
            {
                employeeId: employee.employeeId,
                companyName: `${marker} Example Company`,
                startDate: date(record.startDate)
            },
            {
                employeeId: employee.employeeId,
                departmentId: employee.departmentId,
                departmentName: employee.departmentId === peopleOps.departmentId ? peopleOps.name : engineering.name,
                positionId: employee.positionId,
                positionName: record.employee === "manager"
                    ? `${marker} Engineering Manager`
                    : `${marker} Software Engineer`,
                employmentStatus: record.status,
                employmentType: "Full-time",
                startDate: date(record.startDate),
                endDate: record.endDate ? date(record.endDate) : null,
                managerName: "Morgan Manager",
                workLocation: "Example City",
                companyName: `${marker} Example Company`,
                createdByUserId: users.admin.userId
            }
        );
    }

    for (const key of ["employee", "manager"]) {
        const employee = employees[key];
        await ensureBy(
            tx.emergencyContact,
            "contactId",
            { employeeId: employee.employeeId, fullName: `${marker} Emergency Contact ${key}` },
            {
                employeeId: employee.employeeId,
                fullName: `${marker} Emergency Contact ${key}`,
                relationship: "Family member",
                phone: "+12025550888",
                email: `emergency.${key}@example.invalid`,
                address: "200 Example Avenue",
                city: "Example City",
                alternativePhone: "+12025550777"
            }
        );
    }

    const profileAuditTime = timestamp("2026-12-01T12:00:00.000Z");
    await ensureBy(
        tx.employeeProfileAudit,
        "auditId",
        {
            employeeId: employees.employee.employeeId,
            actorUserId: users.admin.userId,
            createdAt: profileAuditTime
        },
        {
            employeeId: employees.employee.employeeId,
            actorUserId: users.admin.userId,
            changedFields: ["phone", "departmentId"],
            oldValues: { phone: "+12025550000", departmentId: engineering.departmentId },
            newValues: { phone: employees.employee.phone, departmentId: engineering.departmentId },
            createdAt: profileAuditTime
        }
    );

    await tx.employeeDocument.upsert({
        where: { storageKey: documentKey },
        create: {
            employeeId: employees.employee.employeeId,
            uploadedByUserId: users.hr.userId,
            originalName: "hrms-test-document.pdf",
            mimeType: "application/pdf",
            sizeBytes: documentSize,
            storageKey: documentKey
        },
        update: {
            employeeId: employees.employee.employeeId,
            uploadedByUserId: users.hr.userId,
            originalName: "hrms-test-document.pdf",
            mimeType: "application/pdf",
            sizeBytes: documentSize
        }
    });

    const leaveTypes = {};
    for (const leaveType of [
        { name: `${marker} Annual Leave`, maxDays: 20, isActive: true },
        { name: `${marker} Sick Leave`, maxDays: 10, isActive: true },
        { name: `${marker} Personal Leave`, maxDays: 3, isActive: true },
        { name: `${marker} Inactive Leave`, maxDays: 5, isActive: false }
    ]) {
        leaveTypes[leaveType.name] = await tx.leaveType.upsert({
            where: { name: leaveType.name },
            create: leaveType,
            update: { maxDays: leaveType.maxDays, isActive: leaveType.isActive }
        });
    }

    for (const request of [
        {
            reason: `${marker} APPROVED leave scenario`,
            leaveTypeId: leaveTypes[`${marker} Annual Leave`].leaveTypeId,
            startDate: "2026-07-14",
            endDate: "2026-07-15",
            status: "APPROVED",
            reviewedBy: employees.hr.employeeId,
            reviewedAt: "2026-07-10T09:00:00.000Z"
        },
        {
            reason: `${marker} PENDING leave scenario`,
            leaveTypeId: leaveTypes[`${marker} Annual Leave`].leaveTypeId,
            startDate: "2027-01-18",
            endDate: "2027-01-19",
            status: "PENDING",
            reviewedBy: null,
            reviewedAt: null
        },
        {
            reason: `${marker} REJECTED leave scenario`,
            leaveTypeId: leaveTypes[`${marker} Sick Leave`].leaveTypeId,
            startDate: "2026-08-03",
            endDate: "2026-08-03",
            status: "REJECTED",
            reviewedBy: employees.hr.employeeId,
            reviewedAt: "2026-07-30T09:00:00.000Z"
        }
    ]) {
        await ensureBy(
            tx.leaveRequest,
            "id",
            { employeeId: employees.employee.employeeId, reason: request.reason },
            {
                employeeId: employees.employee.employeeId,
                leaveTypeId: request.leaveTypeId,
                startDate: date(request.startDate),
                endDate: date(request.endDate),
                totalDays: request.startDate === request.endDate ? 1 : 2,
                reason: request.reason,
                status: request.status,
                reviewedBy: request.reviewedBy,
                reviewedAt: request.reviewedAt ? timestamp(request.reviewedAt) : null
            }
        );
    }

    for (const attendance of [
        {
            date: "2026-12-29",
            checkIn: "2026-12-29T08:00:00.000Z",
            checkOut: "2026-12-29T16:00:00.000Z",
            hoursWorked: 8,
            status: "PRESENT",
            notes: `${marker} completed attendance`
        },
        {
            date: "2026-12-30",
            checkIn: "2026-12-30T08:30:00.000Z",
            checkOut: "2026-12-30T16:00:00.000Z",
            hoursWorked: 7.5,
            status: "LATE",
            notes: `${marker} late attendance`
        },
        {
            date: "2026-12-31",
            checkIn: null,
            checkOut: null,
            hoursWorked: null,
            status: "ABSENT",
            notes: `${marker} absent attendance`
        }
    ]) {
        const attendanceDate = date(attendance.date);
        await tx.attendance.upsert({
            where: {
                employeeId_date: {
                    employeeId: employees.employee.employeeId,
                    date: attendanceDate
                }
            },
            create: {
                employeeId: employees.employee.employeeId,
                date: attendanceDate,
                checkIn: attendance.checkIn ? timestamp(attendance.checkIn) : null,
                checkOut: attendance.checkOut ? timestamp(attendance.checkOut) : null,
                hoursWorked: attendance.hoursWorked,
                status: attendance.status,
                notes: attendance.notes
            },
            update: {
                checkIn: attendance.checkIn ? timestamp(attendance.checkIn) : null,
                checkOut: attendance.checkOut ? timestamp(attendance.checkOut) : null,
                hoursWorked: attendance.hoursWorked,
                status: attendance.status,
                notes: attendance.notes
            }
        });
    }

    const vacancyDefinitions = [
        {
            key: "open",
            jobTitle: `${marker} Open Software Engineer`,
            departmentId: engineering.departmentId,
            positionId: positions[`${marker} Software Engineer`].positionId,
            status: "Open",
            publishedAt: timestamp("2026-10-01T09:00:00.000Z")
        },
        {
            key: "draft",
            jobTitle: `${marker} Draft HR Analyst`,
            departmentId: peopleOps.departmentId,
            positionId: null,
            status: "Draft",
            publishedAt: null
        },
        {
            key: "closed",
            jobTitle: `${marker} Closed Product Manager`,
            departmentId: engineering.departmentId,
            positionId: positions[`${marker} Engineering Manager`].positionId,
            status: "Closed",
            publishedAt: timestamp("2026-03-01T09:00:00.000Z")
        }
    ];
    const vacancies = {};
    for (const vacancy of vacancyDefinitions) {
        const { key, ...data } = vacancy;
        vacancies[key] = await ensureBy(
            tx.jobVacancy,
            "vacancyId",
            { jobTitle: data.jobTitle },
            {
                ...data,
                jobDescription: `${marker} synthetic vacancy used to verify recruitment states.`,
                requirements: "Synthetic scenario data only."
            }
        );
    }

    const applicationStatuses = [
        "Submitted",
        "Screening",
        "Shortlisted",
        "Interview",
        "Rejected",
        "Selected"
    ];
    const candidates = [];
    for (let index = 0; index < applicationStatuses.length; index += 1) {
        const candidateNumber = index + 1;
        candidates.push(await ensureBy(
            tx.candidate,
            "candidateId",
            { email: `candidate.${candidateNumber}@example.invalid` },
            {
                fullName: `Test Candidate ${candidateNumber}`,
                email: `candidate.${candidateNumber}@example.invalid`,
                phone: `+120255506${String(candidateNumber).padStart(2, "0")}`
            }
        ));
    }

    const applications = [];
    for (let index = 0; index < applicationStatuses.length; index += 1) {
        const vacancy = index < 4 ? vacancies.open : vacancies.closed;
        applications.push(await ensureBy(
            tx.jobApplication,
            "applicationId",
            { candidateId: candidates[index].candidateId, vacancyId: vacancy.vacancyId },
            {
                candidateId: candidates[index].candidateId,
                vacancyId: vacancy.vacancyId,
                resumePath: `${marker}/candidate-${index + 1}.pdf`,
                applicationDate: timestamp(`2026-10-${String(index + 1).padStart(2, "0")}T10:00:00.000Z`),
                status: applicationStatuses[index]
            }
        ));
    }

    for (const interview of [
        {
            application: applications[3],
            date: "2026-11-05T14:00:00.000Z",
            status: "Completed",
            feedback: `${marker} completed interview`
        },
        {
            application: applications[5],
            date: "2027-01-20T14:00:00.000Z",
            status: "Scheduled",
            feedback: null
        }
    ]) {
        await ensureBy(
            tx.interview,
            "interviewId",
            {
                applicationId: interview.application.applicationId,
                interviewDate: timestamp(interview.date)
            },
            {
                applicationId: interview.application.applicationId,
                interviewerEmployeeId: employees.manager.employeeId,
                interviewDate: timestamp(interview.date),
                interviewType: "Video",
                durationMinutes: 45,
                interviewStatus: interview.status,
                feedback: interview.feedback
            }
        );
    }

    const screeningStatuses = ["Pending", "Completed", "Failed", "ManualReview"];
    const screenings = [];
    for (let index = 0; index < screeningStatuses.length; index += 1) {
        screenings.push(await ensureBy(
            tx.resumeScreening,
            "screeningId",
            { applicationId: applications[index].applicationId },
            {
                applicationId: applications[index].applicationId,
                matchScore: new Prisma.Decimal((95 - index * 12.5).toFixed(2)),
                matchedSkills: "JavaScript, PostgreSQL, communication",
                explanation: `${marker} synthetic screening result`,
                screeningStatus: screeningStatuses[index],
                screenedAt: index === 0 ? null : timestamp(`2026-10-${String(index + 10).padStart(2, "0")}T12:00:00.000Z`)
            }
        ));
    }

    for (let index = 0; index < screenings.length; index += 1) {
        const decision = ["Shortlisted", "Rejected", "ManualReview"][index % 3];
        await ensureBy(
            tx.screeningReview,
            "reviewId",
            {
                screeningId: screenings[index].screeningId,
                reviewerEmployeeId: employees.recruiter.employeeId
            },
            {
                screeningId: screenings[index].screeningId,
                reviewerEmployeeId: employees.recruiter.employeeId,
                decision,
                comments: `${marker} ${decision} review`
            }
        );
    }

    const policies = {};
    for (const policy of [
        { key: "draft", title: `${marker} Draft Policy`, status: "Draft" },
        { key: "approved", title: `${marker} Approved Policy`, status: "Approved" },
        { key: "archived", title: `${marker} Archived Policy`, status: "Archived" }
    ]) {
        policies[policy.key] = await ensureBy(
            tx.policyDocument,
            "policyId",
            { policyTitle: policy.title },
            {
                policyTitle: policy.title,
                policyContent: `${marker} synthetic policy content for testing status and chat references.`,
                version: "1.0",
                status: policy.status
            }
        );
    }

    const conversationTime = timestamp("2026-12-15T10:00:00.000Z");
    const conversation = await ensureBy(
        tx.chatConversation,
        "conversationId",
        { userId: users.employee.userId, startedAt: conversationTime },
        { userId: users.employee.userId, startedAt: conversationTime }
    );
    const userMessage = await ensureBy(
        tx.chatMessage,
        "messageId",
        {
            conversationId: conversation.conversationId,
            messageContent: `${marker} What does the approved leave policy say?`
        },
        {
            conversationId: conversation.conversationId,
            senderType: "User",
            messageContent: `${marker} What does the approved leave policy say?`,
            sentAt: timestamp("2026-12-15T10:00:01.000Z")
        }
    );
    const assistantMessage = await ensureBy(
        tx.chatMessage,
        "messageId",
        {
            conversationId: conversation.conversationId,
            messageContent: `${marker} The approved policy is available for reference.`
        },
        {
            conversationId: conversation.conversationId,
            senderType: "AI",
            messageContent: `${marker} The approved policy is available for reference.`,
            sentAt: timestamp("2026-12-15T10:00:03.000Z")
        }
    );
    for (const message of [userMessage, assistantMessage]) {
        await tx.chatMessagePolicyRef.upsert({
            where: {
                messageId_policyId: {
                    messageId: message.messageId,
                    policyId: policies.approved.policyId
                }
            },
            create: {
                messageId: message.messageId,
                policyId: policies.approved.policyId
            },
            update: {}
        });
    }

    for (const audit of [
        {
            action: "ASSIGN",
            targetUserId: users.employee.userId,
            oldRoleId: null,
            oldRoleName: null,
            newRoleId: roles.Employee.roleId,
            newRoleName: "Employee",
            changedAt: "2026-12-10T09:00:00.000Z"
        },
        {
            action: "UPDATE",
            targetUserId: users.manager.userId,
            oldRoleId: roles.Employee.roleId,
            oldRoleName: "Employee",
            newRoleId: roles["Department Manager"].roleId,
            newRoleName: "Department Manager",
            changedAt: "2026-12-10T09:05:00.000Z"
        },
        {
            action: "REMOVE",
            targetUserId: users.recruiter.userId,
            oldRoleId: roles.Recruiter.roleId,
            oldRoleName: "Recruiter",
            newRoleId: null,
            newRoleName: null,
            changedAt: "2026-12-10T09:10:00.000Z"
        }
    ]) {
        await ensureBy(
            tx.roleChangeAudit,
            "auditId",
            {
                actorUserId: users.admin.userId,
                targetUserId: audit.targetUserId,
                action: audit.action,
                changedAt: timestamp(audit.changedAt)
            },
            {
                actorUserId: users.admin.userId,
                targetUserId: audit.targetUserId,
                action: audit.action,
                oldRoleId: audit.oldRoleId,
                oldRoleName: audit.oldRoleName,
                newRoleId: audit.newRoleId,
                newRoleName: audit.newRoleName,
                changedAt: timestamp(audit.changedAt)
            }
        );
    }

    for (const audit of [
        { action: `${marker} LOGIN_SUCCESS`, entityType: "authentication", details: { fixture: marker, outcome: "success" } },
        { action: `${marker} LOGIN_REJECTED`, entityType: "authentication", details: { fixture: marker, outcome: "rejected" } },
        { action: `${marker} PROFILE_UPDATED`, entityType: "employee", details: { fixture: marker, outcome: "updated" } }
    ]) {
        await ensureBy(
            tx.securityAudit,
            "auditId",
            { userId: users.employee.userId, action: audit.action, entityType: audit.entityType },
            {
                userId: users.employee.userId,
                action: audit.action,
                entityType: audit.entityType,
                entityId: employees.employee.employeeId,
                details: audit.details,
                createdAt: timestamp("2026-12-12T12:00:00.000Z")
            }
        );
    }

    await tx.revokedToken.upsert({
        where: { tokenHash: digest("revoked-token") },
        create: {
            tokenHash: digest("revoked-token"),
            expiresAt: timestamp("2027-01-01T00:00:00.000Z"),
            revokedAt: timestamp("2026-12-20T00:00:00.000Z")
        },
        update: { expiresAt: timestamp("2027-01-01T00:00:00.000Z") }
    });

    for (const session of [
        { label: "expired-session", expiresAt: "2026-12-01T00:00:00.000Z" },
        { label: "future-session-no-token", expiresAt: "2027-01-31T00:00:00.000Z" }
    ]) {
        await tx.session.upsert({
            where: { sessionHash: digest(session.label) },
            create: {
                sessionHash: digest(session.label),
                userId: users.employee.userId,
                expiresAt: timestamp(session.expiresAt),
                createdAt: timestamp("2026-11-01T00:00:00.000Z")
            },
            update: {
                userId: users.employee.userId,
                expiresAt: timestamp(session.expiresAt)
            }
        });
    }

    for (const challenge of [
        { label: "expired-otp", expiresAt: "2026-12-01T00:00:00.000Z", consumedAt: null },
        { label: "consumed-otp", expiresAt: "2027-01-31T00:00:00.000Z", consumedAt: "2026-12-20T00:00:00.000Z" }
    ]) {
        await tx.otpChallenge.upsert({
            where: { challengeHash: digest(challenge.label) },
            create: {
                challengeHash: digest(challenge.label),
                userId: users.employee.userId,
                emailOtpHash: digest(`${challenge.label}-email`),
                smsOtpHash: digest(`${challenge.label}-sms`),
                attempts: challenge.label === "expired-otp" ? 3 : 1,
                expiresAt: timestamp(challenge.expiresAt),
                createdAt: timestamp("2026-11-01T00:00:00.000Z"),
                consumedAt: challenge.consumedAt ? timestamp(challenge.consumedAt) : null
            },
            update: {
                expiresAt: timestamp(challenge.expiresAt),
                consumedAt: challenge.consumedAt ? timestamp(challenge.consumedAt) : null
            }
        });
    }

    for (const reset of [
        { label: "expired-reset", expiresAt: "2026-12-01T00:00:00.000Z", consumedAt: null },
        { label: "consumed-reset", expiresAt: "2027-01-31T00:00:00.000Z", consumedAt: "2026-12-20T00:00:00.000Z" }
    ]) {
        await tx.passwordResetToken.upsert({
            where: { tokenHash: digest(reset.label) },
            create: {
                tokenHash: digest(reset.label),
                userId: users.employee.userId,
                expiresAt: timestamp(reset.expiresAt),
                createdAt: timestamp("2026-11-01T00:00:00.000Z"),
                consumedAt: reset.consumedAt ? timestamp(reset.consumedAt) : null
            },
            update: {
                expiresAt: timestamp(reset.expiresAt),
                consumedAt: reset.consumedAt ? timestamp(reset.consumedAt) : null
            }
        });
    }

    const performanceGoals = [
        { title: `${marker} Goal Not Started`, status: "NotStarted", progress: 0, completedAt: null },
        { title: `${marker} Goal In Progress`, status: "InProgress", progress: 45, completedAt: null },
        { title: `${marker} Goal Completed`, status: "Completed", progress: 100, completedAt: "2026-12-01T12:00:00.000Z" },
        { title: `${marker} Goal Cancelled`, status: "Cancelled", progress: 0, completedAt: null }
    ];
    for (const goal of performanceGoals) {
        await ensureBy(
            tx.performanceGoal,
            "goalId",
            { employeeId: employees.employee.employeeId, title: goal.title },
            {
                employeeId: employees.employee.employeeId,
                title: goal.title,
                description: `${marker} synthetic performance goal for status and progress verification.`,
                startDate: date("2026-01-01"),
                dueDate: date("2027-03-31"),
                progress: goal.progress,
                status: goal.status,
                assignedBy: employees.manager.employeeId,
                completedAt: goal.completedAt ? timestamp(goal.completedAt) : null
            }
        );
    }

    const evaluations = [];
    for (const evaluation of [
        { periodLabel: `${marker} 2026 H1 Draft`, status: "Draft", rating: "3.25", submittedAt: null },
        { periodLabel: `${marker} 2026 H2 Submitted`, status: "Submitted", rating: "4.50", submittedAt: "2026-12-15T12:00:00.000Z" }
    ]) {
        evaluations.push(await tx.performanceEvaluation.upsert({
            where: {
                employeeId_periodLabel: {
                    employeeId: employees.employee.employeeId,
                    periodLabel: evaluation.periodLabel
                }
            },
            create: {
                employeeId: employees.employee.employeeId,
                periodLabel: evaluation.periodLabel,
                workQuality: evaluation.status === "Draft" ? 3 : 5,
                productivity: evaluation.status === "Draft" ? 3 : 4,
                teamwork: evaluation.status === "Draft" ? 3 : 5,
                communication: evaluation.status === "Draft" ? 4 : 4,
                overallRating: new Prisma.Decimal(evaluation.rating),
                strengths: `${marker} clear communication`,
                improvementAreas: `${marker} planning consistency`,
                status: evaluation.status,
                evaluatedBy: employees.manager.employeeId,
                submittedAt: evaluation.submittedAt ? timestamp(evaluation.submittedAt) : null
            },
            update: {
                workQuality: evaluation.status === "Draft" ? 3 : 5,
                productivity: evaluation.status === "Draft" ? 3 : 4,
                teamwork: evaluation.status === "Draft" ? 3 : 5,
                communication: evaluation.status === "Draft" ? 4 : 4,
                overallRating: new Prisma.Decimal(evaluation.rating),
                status: evaluation.status,
                submittedAt: evaluation.submittedAt ? timestamp(evaluation.submittedAt) : null
            }
        }));
    }

    for (const feedback of [
        { type: "Strength", comment: `${marker} Strength feedback` },
        { type: "Improvement", comment: `${marker} Improvement feedback` },
        { type: "General", comment: `${marker} General feedback` }
    ]) {
        await ensureBy(
            tx.performanceFeedback,
            "feedbackId",
            { employeeId: employees.employee.employeeId, comment: feedback.comment },
            {
                employeeId: employees.employee.employeeId,
                evaluationId: evaluations[1].evaluationId,
                type: feedback.type,
                comment: feedback.comment,
                givenBy: employees.manager.employeeId
            }
        );
    }
}

async function main() {
    assertLocalScenarioDatabase();
    const documentSize = await ensureFixtureDocumentFile();
    await prisma.$transaction((tx) => seedData(tx, documentSize), {
        maxWait: 10000,
        timeout: 30000
    });

    const counts = {
        employees: await prisma.employee.count({ where: { email: { endsWith: "@example.invalid" } } }),
        leaveRequests: await prisma.leaveRequest.count({ where: { reason: { startsWith: marker } } }),
        attendance: await prisma.attendance.count({ where: { notes: { startsWith: marker } } }),
        applications: await prisma.jobApplication.count({ where: { resumePath: { startsWith: marker } } }),
        goals: await prisma.performanceGoal.count({ where: { title: { startsWith: marker } } }),
        evaluations: await prisma.performanceEvaluation.count({ where: { periodLabel: { startsWith: marker } } }),
        feedback: await prisma.performanceFeedback.count({ where: { comment: { startsWith: marker } } })
    };
    console.log("Scenario fixtures are ready in local hrms_local.");
    console.log(JSON.stringify(counts, null, 2));
}

main()
    .catch((error) => {
        console.error("Unable to seed scenario data:", error.message);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
