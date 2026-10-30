const jwt = require("jsonwebtoken");
const { SESSION_COOKIE_NAME, SESSION_TTL_MS, sessionCookieOptions } = require("../config/session");
const { getJwtSecret } = require("../config/auth");
const prisma = require("../config/prisma");
const { verifyPassword } = require("../utils/password");
const { createSessionId, hashSessionId } = require("../utils/session");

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
                employee: {
                    select: { employeeId: true }
                }
            }
        });

        if (
            !user
            || !user.employee
            || !await verifyPassword(password, user.passwordHash)
        ) {
            return res.status(401).json({ error: "Invalid email or password." });
        }

        const jwtSecret = getJwtSecret();
        const sessionId = createSessionId();
        const sessionHash = hashSessionId(sessionId);
        const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
        await prisma.session.deleteMany({
            where: { expiresAt: { lte: new Date() } }
        });
        await prisma.session.create({
            data: {
                sessionHash,
                userId: user.userId,
                expiresAt
            }
        });
        const token = jwt.sign(
            { sub: String(user.userId), sid: sessionHash },
            jwtSecret,
            { algorithm: "HS256", expiresIn: SESSION_TTL_MS / 1000 }
        );

        res.cookie(SESSION_COOKIE_NAME, sessionId, {
            ...sessionCookieOptions,
            expires: expiresAt
        });
        return res.status(200).json({
            message: "Logged in successfully.",
            token,
            tokenType: "Bearer",
            expiresIn: SESSION_TTL_MS / 1000
        });
    } catch (error) {
        console.error(
            "Unable to log in:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to log in." });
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

module.exports = { login, logout };
