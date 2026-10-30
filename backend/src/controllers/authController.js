const jwt = require("jsonwebtoken");
const prisma = require("../config/prisma");
const { getJwtSecret } = require("../config/auth");
const { verifyPassword } = require("../utils/password");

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

        const token = jwt.sign(
            { sub: String(user.userId) },
            getJwtSecret(),
            { algorithm: "HS256", expiresIn: "1h" }
        );

        return res.status(200).json({
            token,
            tokenType: "Bearer",
            expiresIn: 3600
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
        await prisma.revokedToken.deleteMany({
            where: { expiresAt: { lte: new Date() } }
        });
        await prisma.revokedToken.upsert({
            where: { tokenHash: req.auth.tokenHash },
            create: {
                tokenHash: req.auth.tokenHash,
                expiresAt: req.auth.expiresAt
            },
            update: { expiresAt: req.auth.expiresAt }
        });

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
