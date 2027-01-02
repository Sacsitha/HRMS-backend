const createRepository = require("./repository");
const createAttendanceModel = require("./attendance.model");
const createEmployeeModel = require("./employee.model");
const createLeaveRequestModel = require("./leaveRequest.model");
const createLeaveTypeModel = require("./leaveType.model");

const entities = [
    "attendance",
    "candidate",
    "chatConversation",
    "chatMessage",
    "chatMessagePolicyRef",
    "department",
    "emergencyContact",
    "employee",
    "employeeDocument",
    "employeeProfileAudit",
    "employmentRecord",
    "interview",
    "jobApplication",
    "jobPosition",
    "jobVacancy",
    "leaveRequest",
    "leaveType",
    "otpChallenge",
    "passwordResetToken",
    "performanceEvaluation",
    "performanceFeedback",
    "performanceGoal",
    "policyDocument",
    "revokedToken",
    "resumeScreening",
    "role",
    "roleChangeAudit",
    "securityAudit",
    "screeningReview",
    "session",
    "user",
    "userRole",
];

function createModels(client) {
    const models = Object.fromEntries(
        entities.map((entity) => [entity, createRepository(client, entity)]),
    );

    Object.assign(models.employee, createEmployeeModel(client));
    Object.assign(models.attendance, createAttendanceModel(client));
    Object.assign(models.leaveRequest, createLeaveRequestModel(client));
    Object.assign(models.leaveType, createLeaveTypeModel(client));

    // Serialize updates to an employee's employment history within the current transaction.
    models.acquireEmployeeAdvisoryLock = (employeeId) =>
        client.$executeRaw`SELECT pg_advisory_xact_lock(${employeeId})`;

    // Rebuild every repository from Prisma's transaction client to preserve transaction isolation.
    models.withTransaction = (callback, options) =>
        client.$transaction(
            (transactionClient) => callback(createModels(transactionClient)),
            options,
        );

    return models;
}

module.exports = createModels;
