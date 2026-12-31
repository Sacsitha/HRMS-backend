const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const nodemailer = require("nodemailer");

process.env.JWT_SECRET = "test-secret-with-at-least-32-characters";

const prisma = require("../src/config/prisma");
const {
    changePassword,
    requestPasswordReset,
    resetPassword,
    PASSWORD_RESET_TTL_MS
} = require("../src/controllers/authController");
const otpDelivery = require("../src/utils/otpDelivery");
const { hashPassword, verifyPassword } = require("../src/utils/password");
const { SESSION_COOKIE_NAME } = require("../src/config/session");
const app = require("../src/app");

function createResponse() {
    return {
        statusCode: 200,
        body: null,
        status(statusCode) {
            this.statusCode = statusCode;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

function saveMethods(target, names) {
    const original = Object.fromEntries(names.map((name) => [name, target[name]]));
    return () => {
        for (const [name, method] of Object.entries(original)) {
            target[name] = method;
        }
    };
}

test("change password rejects an incorrect current password and audits the attempt", async () => {
    const restoreUser = saveMethods(prisma.user, ["findUnique"]);
    const restoreAudit = saveMethods(prisma.securityAudit, ["create"]);
    const originalPassword = await hashPassword("current-password");
    const events = [];
    prisma.user.findUnique = async () => ({ passwordHash: originalPassword });
    prisma.securityAudit.create = async ({ data }) => events.push(data);

    try {
        const response = createResponse();
        await changePassword({
            auth: { userId: 7, sessionHash: "active-session" },
            body: { currentPassword: "wrong-password", newPassword: "new-password" }
        }, response);

        assert.equal(response.statusCode, 401);
        assert.deepEqual(events, [{ userId: 7, action: "password_change_failed" }]);
    } finally {
        restoreUser();
        restoreAudit();
    }
});

test("change password updates the hash, keeps the current session, revokes others, and audits", async () => {
    const restoreUser = saveMethods(prisma.user, ["findUnique", "updateMany"]);
    const restoreSession = saveMethods(prisma.session, ["deleteMany"]);
    const restoreAudit = saveMethods(prisma.securityAudit, ["create"]);
    const originalTransaction = prisma.$transaction;
    const originalPassword = await hashPassword("current-password");
    let update;
    let revokedSessions;
    const events = [];
    prisma.user.findUnique = async () => ({ passwordHash: originalPassword });
    prisma.user.updateMany = async (args) => {
        update = args;
        return { count: 1 };
    };
    prisma.session.deleteMany = async ({ where }) => {
        revokedSessions = where;
        return { count: 2 };
    };
    prisma.securityAudit.create = async ({ data }) => events.push(data);
    prisma.$transaction = async (callback) => callback(prisma);

    try {
        const response = createResponse();
        await changePassword({
            auth: { userId: 7, sessionHash: "active-session" },
            body: { currentPassword: "current-password", newPassword: "new-password" }
        }, response);

        assert.equal(response.statusCode, 200);
        assert.equal(await verifyPassword("new-password", update.data.passwordHash), true);
        assert.deepEqual(revokedSessions, {
            userId: 7,
            sessionHash: { not: "active-session" }
        });
        assert.deepEqual(events, [{ userId: 7, action: "password_change_succeeded" }]);
    } finally {
        restoreUser();
        restoreSession();
        restoreAudit();
        prisma.$transaction = originalTransaction;
    }
});

test("password change endpoint requires an active session and routes authenticated requests", async () => {
    const restoreUser = saveMethods(prisma.user, ["findUnique", "updateMany"]);
    const restoreSession = saveMethods(prisma.session, ["findUnique", "deleteMany"]);
    const restoreAudit = saveMethods(prisma.securityAudit, ["create"]);
    const originalTransaction = prisma.$transaction;
    prisma.user.findUnique = async () => ({ passwordHash: await hashPassword("current-password") });
    prisma.user.updateMany = async () => ({ count: 1 });
    prisma.session.findUnique = async () => ({
        userId: 7,
        expiresAt: new Date(Date.now() + 60_000)
    });
    prisma.session.deleteMany = async () => ({ count: 0 });
    prisma.securityAudit.create = async () => ({});
    prisma.$transaction = async (callback) => callback(prisma);

    const server = app.listen(0, "127.0.0.1");
    try {
        await once(server, "listening");
        const url = `http://127.0.0.1:${server.address().port}/api/auth/change-password`;
        const anonymous = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                currentPassword: "current-password",
                newPassword: "new-password"
            })
        });
        const authenticated = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Cookie: `${SESSION_COOKIE_NAME}=active-session`
            },
            body: JSON.stringify({
                currentPassword: "current-password",
                newPassword: "new-password"
            })
        });

        assert.equal(anonymous.status, 401);
        assert.equal(authenticated.status, 200);
    } finally {
        await new Promise((resolve) => server.close(resolve));
        restoreUser();
        restoreSession();
        restoreAudit();
        prisma.$transaction = originalTransaction;
    }
});

test("reset requests use the same response for known and unknown accounts", async () => {
    const restoreUser = saveMethods(prisma.user, ["findUnique"]);
    const restoreResetToken = saveMethods(prisma.passwordResetToken, [
        "count",
        "deleteMany",
        "updateMany",
        "create"
    ]);
    const restoreAudit = saveMethods(prisma.securityAudit, ["create"]);
    const originalTransaction = prisma.$transaction;
    const originalSend = otpDelivery.sendPasswordResetEmail;
    const events = [];
    const delivered = [];
    let knownAccount = false;
    prisma.user.findUnique = async () => knownAccount
        ? { userId: 7, email: "alex@example.com" }
        : null;
    prisma.passwordResetToken.count = async () => 0;
    prisma.passwordResetToken.deleteMany = async () => ({ count: 0 });
    prisma.passwordResetToken.updateMany = async () => ({ count: 0 });
    prisma.passwordResetToken.create = async ({ data }) => data;
    prisma.securityAudit.create = async ({ data }) => events.push(data);
    prisma.$transaction = async (callback) => callback(prisma);
    otpDelivery.sendPasswordResetEmail = async (email, token) => delivered.push({ email, token });

    try {
        const unknownResponse = createResponse();
        await requestPasswordReset({ body: { email: "unknown@example.com" } }, unknownResponse);
        knownAccount = true;
        const knownResponse = createResponse();
        await requestPasswordReset({ body: { email: " ALEX@example.com " } }, knownResponse);

        assert.equal(unknownResponse.statusCode, 202);
        assert.deepEqual(knownResponse.body, unknownResponse.body);
        assert.equal(delivered.length, 1);
        assert.equal(delivered[0].email, "alex@example.com");
        assert.match(delivered[0].token, /^[A-Za-z0-9_-]{43}$/);
        assert.equal(JSON.stringify(knownResponse.body).includes(delivered[0].token), false);
        assert.deepEqual(events, [
            { userId: null, action: "password_reset_requested" },
            { userId: 7, action: "password_reset_requested" }
        ]);
    } finally {
        restoreUser();
        restoreResetToken();
        restoreAudit();
        prisma.$transaction = originalTransaction;
        otpDelivery.sendPasswordResetEmail = originalSend;
    }
});

test("login OTP delivery prints codes only in development", async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const twilioEnvironment = [
        "TWILIO_ACCOUNT_SID",
        "TWILIO_AUTH_TOKEN",
        "TWILIO_FROM_NUMBER"
    ];
    const originalTwilioEnvironment = Object.fromEntries(
        twilioEnvironment.map((key) => [key, process.env[key]])
    );
    const originalLog = console.log;
    const printed = [];

    try {
        process.env.NODE_ENV = "development";
        console.log = (...args) => printed.push(args.join(" "));

        await otpDelivery.sendEmailOtp("alex@example.com", "123456");
        await otpDelivery.sendSmsOtp("+15550100100", "654321");

        assert.deepEqual(printed, [
            "[Development] Email OTP for alex@example.com: 123456",
            "[Development] SMS OTP for +15550100100: 654321"
        ]);

        printed.length = 0;
        process.env.NODE_ENV = "production";
        for (const key of twilioEnvironment) {
            delete process.env[key];
        }

        await assert.rejects(
            otpDelivery.sendSmsOtp("+15550100100", "654321"),
            /SMS delivery is not configured/
        );
        assert.deepEqual(printed, []);
    } finally {
        console.log = originalLog;
        if (originalNodeEnv === undefined) {
            delete process.env.NODE_ENV;
        } else {
            process.env.NODE_ENV = originalNodeEnv;
        }
        for (const [key, value] of Object.entries(originalTwilioEnvironment)) {
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }
    }
});

test("password reset email keeps the one-time token in the URL fragment", async () => {
    const originalTransport = nodemailer.createTransport;
    const environment = [
        "SMTP_HOST",
        "SMTP_PORT",
        "SMTP_USER",
        "SMTP_PASSWORD",
        "SMTP_FROM",
        "SMTP_SECURE",
        "PASSWORD_RESET_URL"
    ];
    const originalEnvironment = Object.fromEntries(
        environment.map((key) => [key, process.env[key]])
    );
    let message;
    process.env.SMTP_HOST = "smtp.example.com";
    process.env.SMTP_PORT = "587";
    process.env.SMTP_USER = "";
    process.env.SMTP_PASSWORD = "";
    process.env.SMTP_FROM = "HRMS <no-reply@example.com>";
    process.env.SMTP_SECURE = "false";
    process.env.PASSWORD_RESET_URL = "https://hrms.example.com/reset-password";
    nodemailer.createTransport = () => ({
        sendMail: async (outgoingMessage) => { message = outgoingMessage; }
    });

    try {
        await otpDelivery.sendPasswordResetEmail("alex@example.com", "A".repeat(43));
        const link = message.text.match(/https:\/\/\S+/)[0];
        const url = new URL(link);

        assert.equal(message.to, "alex@example.com");
        assert.equal(url.searchParams.has("token"), false);
        assert.equal(new URLSearchParams(url.hash.slice(1)).get("token"), "A".repeat(43));
    } finally {
        nodemailer.createTransport = originalTransport;
        for (const [key, value] of Object.entries(originalEnvironment)) {
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }
    }
});

test("reset tokens expire, are consumed once, update the password, and revoke all sessions", async () => {
    const restoreResetToken = saveMethods(prisma.passwordResetToken, ["findUnique", "updateMany"]);
    const restoreUser = saveMethods(prisma.user, ["update"]);
    const restoreSession = saveMethods(prisma.session, ["deleteMany"]);
    const restoreAudit = saveMethods(prisma.securityAudit, ["create"]);
    const originalTransaction = prisma.$transaction;
    const token = "A".repeat(43);
    let record = {
        userId: 7,
        expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
        consumedAt: null
    };
    let newPasswordHash;
    let revokedSessions = false;
    const events = [];

    prisma.passwordResetToken.findUnique = async () => record && { ...record };
    prisma.passwordResetToken.updateMany = async ({ where, data }) => {
        if (where.consumedAt === null && record && !record.consumedAt && record.expiresAt > new Date()) {
            record = { ...record, consumedAt: data.consumedAt };
            return { count: 1 };
        }
        return { count: 0 };
    };
    prisma.user.update = async ({ data }) => {
        newPasswordHash = data.passwordHash;
        return { userId: 7 };
    };
    prisma.session.deleteMany = async ({ where }) => {
        revokedSessions = where.userId === 7;
        return { count: 1 };
    };
    prisma.securityAudit.create = async ({ data }) => events.push(data);
    prisma.$transaction = async (callback) => callback(prisma);

    try {
        const response = createResponse();
        await resetPassword({ body: { token, newPassword: "new-password" } }, response);
        assert.equal(response.statusCode, 200);
        assert.equal(await verifyPassword("new-password", newPasswordHash), true);
        assert.equal(record.consumedAt instanceof Date, true);
        assert.equal(revokedSessions, true);
        assert.deepEqual(events, [{ userId: 7, action: "password_reset_succeeded" }]);

        const replayResponse = createResponse();
        await resetPassword({ body: { token, newPassword: "another-password" } }, replayResponse);
        assert.equal(replayResponse.statusCode, 400);
        assert.deepEqual(replayResponse.body, { error: "Reset token is invalid or expired." });

        record = { userId: 7, expiresAt: new Date(Date.now() - 1), consumedAt: null };
        const expiredResponse = createResponse();
        await resetPassword({ body: { token, newPassword: "another-password" } }, expiredResponse);
        assert.equal(expiredResponse.statusCode, 400);
    } finally {
        restoreResetToken();
        restoreUser();
        restoreSession();
        restoreAudit();
        prisma.$transaction = originalTransaction;
    }
});
