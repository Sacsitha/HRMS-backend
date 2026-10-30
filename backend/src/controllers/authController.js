const { createHmac, randomBytes, randomInt, timingSafeEqual, createHash } = require("node:crypto");
const jwt = require("jsonwebtoken");
const { SESSION_COOKIE_NAME, SESSION_TTL_MS, sessionCookieOptions } = require("../config/session");
const { getJwtSecret } = require("../config/auth");
const prisma = require("../config/prisma");
const { verifyPassword } = require("../utils/password");
const { createSessionId, hashSessionId } = require("../utils/session");
const otpDelivery = require("../utils/otpDelivery");

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_SENDS = 3;
const OTP_SEND_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;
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

async function createAuthenticatedSession(userId, database = prisma) {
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
        const user = await prisma.user.findUnique({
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
                        phone: true
                    }
                }
            }
        });

        const requestTime = new Date();
        // Return the same credential error for locked, missing, and invalid accounts to limit account discovery.
        if (user && user.loginLockedUntil && user.loginLockedUntil > requestTime) {
            return res.status(401).json(INVALID_LOGIN_RESPONSE);
        }

        // Expired lockouts recover on the next login attempt without requiring an administrator action.
        if (user && user.loginLockedUntil && user.loginLockedUntil <= requestTime) {
            await prisma.user.update({
                where: { userId: user.userId },
                data: { loginFailedAttempts: 0, loginLockedUntil: null }
            });
        }

        if (
            !user
            || !user.employee
            || !await verifyPassword(password, user.passwordHash)
        ) {
            if (user) {
                // Increment in the database so concurrent failed attempts are not lost.
                const updatedUser = await prisma.user.update({
                    where: { userId: user.userId },
                    data: { loginFailedAttempts: { increment: 1 } },
                    select: { loginFailedAttempts: true }
                });
                if (updatedUser.loginFailedAttempts >= LOGIN_MAX_ATTEMPTS) {
                    // Set lockout only once the persisted failure count reaches the configured threshold.
                    await prisma.user.updateMany({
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

        await prisma.user.update({
            where: { userId: user.userId },
            data: { loginFailedAttempts: 0, loginLockedUntil: null }
        });

        if (!isValidMobileNumber(user.employee.phone)) {
            return res.status(401).json(INVALID_LOGIN_RESPONSE);
        }

        const challengeId = randomBytes(32).toString("hex");
        const challengeHash = createHash("sha256").update(challengeId).digest("hex");
        const emailOtp = createOtp();
        const smsOtp = createOtp(emailOtp);
        const now = new Date();
        const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

        const recentChallenges = await prisma.otpChallenge.count({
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

        await prisma.otpChallenge.deleteMany({
            where: {
                expiresAt: { lte: now },
                createdAt: { lt: new Date(now.getTime() - OTP_SEND_WINDOW_MS) }
            }
        });
        await prisma.otpChallenge.create({
            data: {
                challengeHash,
                userId: user.userId,
                emailOtpHash: hashOtp(challengeHash, "email", emailOtp),
                smsOtpHash: hashOtp(challengeHash, "sms", smsOtp),
                expiresAt
            }
        });

        const deliveryResults = await Promise.allSettled([
            otpDelivery.sendEmailOtp(user.email, emailOtp),
            otpDelivery.sendSmsOtp(user.employee.phone, smsOtp)
        ]);
        if (deliveryResults.some((result) => result.status === "rejected")) {
            await prisma.otpChallenge.delete({ where: { challengeHash } });
            console.error("Unable to deliver sign-in OTP through all configured channels.");
            return res.status(503).json({
                error: "Unable to deliver verification codes. Please try again later."
            });
        }

        return res.status(200).json({
            message: "Verification codes sent to your email and mobile number.",
            challengeId,
            expiresIn: OTP_TTL_MS / 1000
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
    const emailOtp = req.body && req.body.emailOtp;
    const smsOtp = req.body && req.body.smsOtp;
    if (
        typeof challengeId !== "string"
        || !/^[a-f0-9]{64}$/i.test(challengeId)
        || typeof emailOtp !== "string"
        || !/^\d{6}$/.test(emailOtp)
        || typeof smsOtp !== "string"
        || !/^\d{6}$/.test(smsOtp)
    ) {
        return res.status(400).json({
            error: "A valid challengeId, six-digit emailOtp, and six-digit smsOtp are required."
        });
    }

    try {
        const challengeHash = createHash("sha256").update(challengeId).digest("hex");
        const challenge = await prisma.otpChallenge.findUnique({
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

        const submittedEmailOtpHash = hashOtp(challengeHash, "email", emailOtp);
        const submittedSmsOtpHash = hashOtp(challengeHash, "sms", smsOtp);
        const emailOtpMatches = timingSafeEqual(
            Buffer.from(challenge.emailOtpHash, "hex"),
            Buffer.from(submittedEmailOtpHash, "hex")
        );
        const smsOtpMatches = timingSafeEqual(
            Buffer.from(challenge.smsOtpHash, "hex"),
            Buffer.from(submittedSmsOtpHash, "hex")
        );

        if (!emailOtpMatches || !smsOtpMatches) {
            await prisma.otpChallenge.updateMany({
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

        const authenticatedSession = await prisma.$transaction(async (transaction) => {
            const consumed = await transaction.otpChallenge.updateMany({
                where: {
                    challengeHash,
                    emailOtpHash: submittedEmailOtpHash,
                    smsOtpHash: submittedSmsOtpHash,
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
        await prisma.session.delete({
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

module.exports = {
    login,
    logout,
    verifyOtp,
    hashOtp,
    OTP_TTL_MS,
    OTP_MAX_ATTEMPTS,
    OTP_MAX_SENDS,
    OTP_SEND_WINDOW_MS,
    LOGIN_MAX_ATTEMPTS,
    LOGIN_LOCKOUT_MS
};
