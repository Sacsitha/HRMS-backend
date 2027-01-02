const { createHmac, randomBytes, randomInt, timingSafeEqual, createHash } = require("node:crypto");
const jwt = require("jsonwebtoken");
const { SESSION_COOKIE_NAME, SESSION_TTL_MS, sessionCookieOptions } = require("../config/session");
const { getJwtSecret } = require("../config/auth");
const models = require("../models");
const { hashPassword, verifyPassword } = require("../utils/password");
const { createSessionId, hashSessionId } = require("../utils/session");
const otpDelivery = require("../utils/otpDelivery");

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_SENDS = 3;
const OTP_SEND_WINDOW_MS = 15 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;
const PASSWORD_RESET_MAX_SENDS = 3;
const PASSWORD_RESET_SEND_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;
// Keep credential failures indistinguishable so responses do not disclose whether an account exists.
const INVALID_LOGIN_RESPONSE = { error: "Unable to sign in with the supplied credentials." };

function hashOtp(challengeHash, channel, otp) {
    return createHmac("sha256", getJwtSecret())
        .update(`${challengeHash}:${channel}:${otp}`)
        .digest("hex");
}

function createOtp(excludedOtp) {
    let otp;
    do {
        otp = randomInt(0, 1_000_000).toString().padStart(6, "0");
    } while (otp === excludedOtp);
    return otp;
}

function isValidMobileNumber(phone) {
    return typeof phone === "string" && /^\+[1-9]\d{7,14}$/.test(phone);
}

async function createAuthenticatedSession(userId, database = models) {
    const jwtSecret = getJwtSecret();
    const sessionId = createSessionId();
    const sessionHash = hashSessionId(sessionId);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await database.session.deleteMany({
        where: { expiresAt: { lte: new Date() } }
    });
    await database.session.create({
        data: {
            sessionHash,
            userId,
            expiresAt
        }
    });
    const token = jwt.sign(
        { sub: String(userId), sid: sessionHash },
        jwtSecret,
        { algorithm: "HS256", expiresIn: SESSION_TTL_MS / 1000 }
    );

    return {
        sessionId,
        expiresAt,
        response: {
            message: "Logged in successfully.",
            token,
            tokenType: "Bearer",
            expiresIn: SESSION_TTL_MS / 1000
        }
    };
}

async function getAuthenticatedUser(req, res) {
    try {
        const user = await models.user.findBy({
            where: { userId: req.auth.userId },
            select: {
                userId: true,
                email: true,
                employee: {
                    select: {
                        employeeId: true,
                        fullName: true,
                        email: true,
                        phone: true,
                        isActive: true
                    }
                },
                roles: { select: { role: { select: { roleName: true } } } }
            }
        });
        if (!user) return res.status(404).json({ error: "Authenticated user was not found." });
        return res.status(200).json({
            userId: user.userId,
            email: user.email,
            roles: user.roles.map(({ role }) => role.roleName),
            employee: user.employee
        });
    } catch (error) {
        console.error(
            "Unable to retrieve authenticated user:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to retrieve authenticated user." });
    }
}

async function login(req, res) {
    const email = req.body && typeof req.body.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    const password = req.body && req.body.password;

    if (
        !email
        || email.length > 150
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        || typeof password !== "string"
        || password.length > 128
    ) {
        return res.status(400).json({ error: "A valid email and password are required." });
    }

    try {
        const user = await models.user.findBy({
            where: { email },
            select: {
                userId: true,
                email: true,
                passwordHash: true,
                loginFailedAttempts: true,
                loginLockedUntil: true,
                employee: {
                    select: {
                        employeeId: true,
                        phone: true,
                        isActive: true
                    }
                }
            }
        });

        const requestTime = new Date();
        // A live lockout exits early but keeps the same response shape as other credential failures.
        if (user && user.loginLockedUntil && user.loginLockedUntil > requestTime) {
            return res.status(401).json(INVALID_LOGIN_RESPONSE);
        }

        // Expired lockouts recover on the next login attempt without requiring an administrator action.
        if (user && user.loginLockedUntil && user.loginLockedUntil <= requestTime) {
            await models.user.update({
                where: { userId: user.userId },
                data: { loginFailedAttempts: 0, loginLockedUntil: null }
            });
        }

        if (
            !user
            || !user.employee
            || user.employee.isActive === false
            || !await verifyPassword(password, user.passwordHash)
        ) {
            if (user) {
                // Increment in the database so concurrent failed attempts are not lost.
                const updatedUser = await models.user.update({
                    where: { userId: user.userId },
                    data: { loginFailedAttempts: { increment: 1 } },
                    select: { loginFailedAttempts: true }
                });
                if (updatedUser.loginFailedAttempts >= LOGIN_MAX_ATTEMPTS) {
                    // Set lockout only once the persisted failure count reaches the configured threshold.
                    await models.user.updateMany({
                        where: {
                            userId: user.userId,
                            loginFailedAttempts: { gte: LOGIN_MAX_ATTEMPTS }
                        },
                        data: { loginLockedUntil: new Date(Date.now() + LOGIN_LOCKOUT_MS) }
                    });
                }
            }
            return res.status(401).json(INVALID_LOGIN_RESPONSE);
        }

        await models.user.update({
            where: { userId: user.userId },
            data: { loginFailedAttempts: 0, loginLockedUntil: null }
        });

        if (!isValidMobileNumber(user.employee.phone)) {
            return res.status(401).json(INVALID_LOGIN_RESPONSE);
        }

        const challengeId = randomBytes(32).toString("hex");
        const challengeHash = createHash("sha256").update(challengeId).digest("hex");
        const emailOtp = createOtp();
        const now = new Date();
        const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

        const recentChallenges = await models.otpChallenge.count({
            where: {
                userId: user.userId,
                createdAt: { gte: new Date(now.getTime() - OTP_SEND_WINDOW_MS) }
            }
        });
        if (recentChallenges >= OTP_MAX_SENDS) {
            return res.status(429).json({
                error: "Too many verification codes requested. Please try again later."
            });
        }

        await models.otpChallenge.deleteMany({
            where: {
                expiresAt: { lte: now },
                createdAt: { lt: new Date(now.getTime() - OTP_SEND_WINDOW_MS) }
            }
        });
        await models.otpChallenge.create({
            data: {
                challengeHash,
                userId: user.userId,
                emailOtpHash: hashOtp(challengeHash, "email", emailOtp),
                expiresAt
            }
        });
        try {
            otpDelivery.printEmailCode(user.email, emailOtp);
        } catch {
            await models.otpChallenge.delete({ where: { challengeHash } });
            console.error("Unable to deliver sign-in OTP.");
            return res.status(503).json({
                error: "Unable to deliver verification codes. Please try again later."
            });
        }

        return res.status(200).json({
            message: "Email verification code generated.",
            challengeId,
            expiresIn: OTP_TTL_MS / 1000,
            nextStep: "email"
        });
    } catch (error) {
        console.error(
            "Unable to start login verification:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to start login verification." });
    }
}

async function verifyOtp(req, res) {
    const challengeId = req.body && req.body.challengeId;
    const code = req.body && req.body.code;
    if (
        typeof challengeId !== "string"
        || !/^[a-f0-9]{64}$/i.test(challengeId)
        || typeof code !== "string"
        || !/^\d{6}$/.test(code)
    ) {
        return res.status(400).json({
            error: "A valid challengeId and six-digit code are required."
        });
    }

    try {
        const challengeHash = createHash("sha256").update(challengeId).digest("hex");
        const challenge = await models.otpChallenge.findBy({
            where: { challengeHash }
        });
        const now = new Date();
        if (
            !challenge
            || challenge.consumedAt
            || challenge.expiresAt <= now
            || challenge.attempts >= OTP_MAX_ATTEMPTS
        ) {
            return res.status(401).json({ error: "Invalid or expired verification code." });
        }

        const isEmailStep = Boolean(challenge.emailOtpHash);
        const submittedHash = hashOtp(
            challengeHash,
            isEmailStep ? "email" : "sms",
            code
        );
        const storedHash = isEmailStep ? challenge.emailOtpHash : challenge.smsOtpHash;
        const codeMatches = typeof storedHash === "string"
            && timingSafeEqual(Buffer.from(storedHash, "hex"), Buffer.from(submittedHash, "hex"));

        if (!codeMatches) {
            await models.otpChallenge.updateMany({
                where: {
                    challengeHash,
                    attempts: { lt: OTP_MAX_ATTEMPTS },
                    consumedAt: null,
                    expiresAt: { gt: now }
                },
                data: { attempts: { increment: 1 } }
            });
            return res.status(401).json({ error: "Invalid or expired verification code." });
        }

        if (isEmailStep) {
            const smsOtp = createOtp(code);
            const smsOtpHash = hashOtp(challengeHash, "sms", smsOtp);
            await models.withTransaction(async (transaction) => {
                const employee = await transaction.employee.findBy({
                    where: { userId: challenge.userId },
                    select: { employeeId: true, isActive: true, user: { select: { email: true } } }
                });
                if (!employee || employee.isActive === false) {
                    return;
                }
                await transaction.acquireEmployeeAdvisoryLock(employee.employeeId);
                await transaction.otpChallenge.updateMany({
                    where: {
                        challengeHash,
                        emailOtpHash: challenge.emailOtpHash,
                        smsOtpHash: null,
                        attempts: { lt: OTP_MAX_ATTEMPTS },
                        consumedAt: null,
                        expiresAt: { gt: now }
                    },
                    data: {
                        emailOtpHash: null,
                        smsOtpHash,
                        attempts: 0,
                        expiresAt: new Date(Date.now() + OTP_TTL_MS)
                    }
                });
                otpDelivery.printSmsCode(employee.user.email, smsOtp);
            });
            return res.status(200).json({
                message: "Email verification succeeded.",
                nextStep: "sms",
                expiresIn: OTP_TTL_MS / 1000
            });
        }

        const authenticatedSession = await models.withTransaction(async (transaction) => {
            const employee = await transaction.employee.findBy({
                where: { userId: challenge.userId },
                select: { employeeId: true, isActive: true }
            });
            if (!employee || employee.isActive === false) {
                return null;
            }
            await transaction.acquireEmployeeAdvisoryLock(employee.employeeId);
            const currentEmployee = await transaction.employee.findBy({
                where: { userId: challenge.userId },
                select: { isActive: true }
            });
            if (!currentEmployee || currentEmployee.isActive === false) {
                return null;
            }
            const consumed = await transaction.otpChallenge.updateMany({
                where: {
                    challengeHash,
                    emailOtpHash: null,
                    smsOtpHash: submittedHash,
                    attempts: { lt: OTP_MAX_ATTEMPTS },
                    consumedAt: null,
                    expiresAt: { gt: now }
                },
                data: { consumedAt: now }
            });
            if (consumed.count !== 1) {
                return null;
            }

            return createAuthenticatedSession(challenge.userId, transaction);
        });
        if (!authenticatedSession) {
            return res.status(401).json({ error: "Invalid or expired verification code." });
        }

        res.cookie(SESSION_COOKIE_NAME, authenticatedSession.sessionId, {
            ...sessionCookieOptions,
            expires: authenticatedSession.expiresAt
        });
        return res.status(200).json(authenticatedSession.response);
    } catch (error) {
        console.error(
            "Unable to verify login OTP:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to verify login OTP." });
    }
}

async function logout(req, res) {
    try {
        await models.session.delete({
            where: { sessionHash: req.auth.sessionHash }
        });
        res.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions);

        return res.status(200).json({ message: "Logged out successfully." });
    } catch (error) {
        console.error(
            "Unable to log out:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to log out." });
    }
}

function validateNewPassword(password) {
    return typeof password === "string" && password.length >= 8 && password.length <= 128;
}

async function writeSecurityAudit(userId, action, database = models) {
    await database.securityAudit.create({
        data: { userId: userId || null, action }
    });
}

async function changePassword(req, res) {
    const currentPassword = req.body && req.body.currentPassword;
    const newPassword = req.body && req.body.newPassword;
    if (typeof currentPassword !== "string" || !validateNewPassword(newPassword)) {
        return res.status(400).json({
            error: "currentPassword is required and newPassword must be between 8 and 128 characters."
        });
    }

    try {
        const user = await models.user.findBy({
            where: { userId: req.auth.userId },
            select: { passwordHash: true }
        });
        if (!user || !await verifyPassword(currentPassword, user.passwordHash)) {
            await writeSecurityAudit(req.auth.userId, "password_change_failed");
            return res.status(401).json({ error: "Current password is incorrect." });
        }

        const passwordHash = await hashPassword(newPassword);
        const changed = await models.withTransaction(async (transaction) => {
            const updated = await transaction.user.updateMany({
                where: {
                    userId: req.auth.userId,
                    passwordHash: user.passwordHash
                },
                data: { passwordHash, loginFailedAttempts: 0, loginLockedUntil: null }
            });
            if (updated.count !== 1) {
                return false;
            }

            await transaction.session.deleteMany({
                where: {
                    userId: req.auth.userId,
                    sessionHash: { not: req.auth.sessionHash }
                }
            });
            await writeSecurityAudit(req.auth.userId, "password_change_succeeded", transaction);
            return true;
        });
        if (!changed) {
            await writeSecurityAudit(req.auth.userId, "password_change_failed");
            return res.status(401).json({ error: "Current password is incorrect." });
        }

        return res.status(200).json({ message: "Password changed successfully." });
    } catch (error) {
        console.error(
            "Unable to change password:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to change password." });
    }
}

async function requestPasswordReset(req, res) {
    const email = req.body && typeof req.body.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    if (!email || email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "A valid email address is required." });
    }

    try {
        const user = await models.user.findBy({
            where: { email },
            select: { userId: true, email: true }
        });
        if (!user) {
            await writeSecurityAudit(null, "password_reset_requested");
            return res.status(202).json({
                message: "If an account exists for that email, reset instructions will be sent."
            });
        }

        const now = new Date();
        const recentRequests = await models.passwordResetToken.count({
            where: {
                userId: user.userId,
                createdAt: { gte: new Date(now.getTime() - PASSWORD_RESET_SEND_WINDOW_MS) }
            }
        });
        await models.passwordResetToken.deleteMany({
            where: { createdAt: { lt: new Date(now.getTime() - PASSWORD_RESET_SEND_WINDOW_MS) } }
        });
        if (recentRequests >= PASSWORD_RESET_MAX_SENDS) {
            await writeSecurityAudit(user.userId, "password_reset_throttled");
            return res.status(202).json({
                message: "If an account exists for that email, reset instructions will be sent."
            });
        }

        const token = randomBytes(32).toString("base64url");
        const tokenHash = createHash("sha256").update(token).digest("hex");
        await models.withTransaction(async (transaction) => {
            await transaction.passwordResetToken.updateMany({
                where: { userId: user.userId, consumedAt: null },
                data: { consumedAt: now }
            });
            await transaction.passwordResetToken.create({
                data: {
                    tokenHash,
                    userId: user.userId,
                    expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS)
                }
            });
            await writeSecurityAudit(user.userId, "password_reset_requested", transaction);
        });

        try {
            await otpDelivery.sendPasswordResetEmail(user.email, token);
        } catch (error) {
            await models.withTransaction(async (transaction) => {
                await transaction.passwordResetToken.deleteMany({ where: { tokenHash } });
                await writeSecurityAudit(user.userId, "password_reset_delivery_failed", transaction);
            });
            console.error(
                "Unable to deliver password reset email:",
                error && (error.code || error.name) ? error.code || error.name : "Unknown error"
            );
        }

        return res.status(202).json({
            message: "If an account exists for that email, reset instructions will be sent."
        });
    } catch (error) {
        console.error(
            "Unable to request password reset:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to process password reset request." });
    }
}

async function resetPassword(req, res) {
    const token = req.body && req.body.token;
    const newPassword = req.body && req.body.newPassword;
    if (
        typeof token !== "string"
        || !/^[A-Za-z0-9_-]{43}$/.test(token)
        || !validateNewPassword(newPassword)
    ) {
        return res.status(400).json({
            error: "A valid reset token and a new password of 8 to 128 characters are required."
        });
    }

    try {
        const tokenHash = createHash("sha256").update(token).digest("hex");
        const resetRecord = await models.passwordResetToken.findBy({
            where: { tokenHash },
            select: { userId: true, expiresAt: true, consumedAt: true }
        });
        const now = new Date();
        if (!resetRecord || resetRecord.consumedAt || resetRecord.expiresAt <= now) {
            await writeSecurityAudit(resetRecord ? resetRecord.userId : null, "password_reset_failed");
            return res.status(400).json({ error: "Reset token is invalid or expired." });
        }

        const passwordHash = await hashPassword(newPassword);
        const reset = await models.withTransaction(async (transaction) => {
            const consumed = await transaction.passwordResetToken.updateMany({
                where: {
                    tokenHash,
                    userId: resetRecord.userId,
                    consumedAt: null,
                    expiresAt: { gt: now }
                },
                data: { consumedAt: now }
            });
            if (consumed.count !== 1) {
                return false;
            }

            const updated = await transaction.user.update({
                where: { userId: resetRecord.userId },
                data: { passwordHash, loginFailedAttempts: 0, loginLockedUntil: null }
            });
            await transaction.passwordResetToken.updateMany({
                where: { userId: resetRecord.userId, consumedAt: null },
                data: { consumedAt: now }
            });
            await transaction.session.deleteMany({ where: { userId: resetRecord.userId } });
            await writeSecurityAudit(resetRecord.userId, "password_reset_succeeded", transaction);
            return Boolean(updated);
        });
        if (!reset) {
            await writeSecurityAudit(resetRecord.userId, "password_reset_failed");
            return res.status(400).json({ error: "Reset token is invalid or expired." });
        }

        return res.status(200).json({
            message: "Password reset successfully. Please sign in with your new password."
        });
    } catch (error) {
        console.error(
            "Unable to reset password:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to reset password." });
    }
}


module.exports = {
    getAuthenticatedUser,
    login,
    logout,
    verifyOtp,
    changePassword,
    requestPasswordReset,
    resetPassword,
    hashOtp,
    OTP_TTL_MS,
    OTP_MAX_ATTEMPTS,
    OTP_MAX_SENDS,
    OTP_SEND_WINDOW_MS,
    LOGIN_MAX_ATTEMPTS,
    LOGIN_LOCKOUT_MS,
    PASSWORD_RESET_TTL_MS,
    PASSWORD_RESET_MAX_SENDS,
    PASSWORD_RESET_SEND_WINDOW_MS
};
