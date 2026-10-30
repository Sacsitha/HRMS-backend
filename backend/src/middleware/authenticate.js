const jwt = require("jsonwebtoken");
const { createHash } = require("node:crypto");
const { getJwtSecret } = require("../config/auth");
const prisma = require("../config/prisma");

async function authenticate(req, res, next) {
    const authorization = req.get("authorization");
    const match = typeof authorization === "string"
        ? authorization.match(/^Bearer\s+(\S+)$/i)
        : null;

    if (!match) {
        return res.status(401).json({ error: "Authentication is required." });
    }

    try {
        const token = match[1];
        const payload = jwt.verify(token, getJwtSecret(), {
            algorithms: ["HS256"]
        });
        const userId = payload && typeof payload === "object"
            ? Number(payload.sub)
            : Number.NaN;
        const expiresAt = payload && typeof payload === "object"
            ? Number(payload.exp)
            : Number.NaN;

        if (
            !Number.isSafeInteger(userId)
            || userId < 1
            || !Number.isSafeInteger(expiresAt)
        ) {
            return res.status(401).json({ error: "Authentication token is invalid." });
        }

        const tokenHash = createHash("sha256").update(token).digest("hex");
        const revokedToken = await prisma.revokedToken.findUnique({
            where: { tokenHash },
            select: { tokenHash: true }
        });

        if (revokedToken) {
            return res.status(401).json({ error: "Authentication token is invalid or expired." });
        }

        req.auth = { userId, tokenHash, expiresAt: new Date(expiresAt * 1000) };
        return next();
    } catch (error) {
        if (error.name === "TokenExpiredError" || error.name === "JsonWebTokenError") {
            return res.status(401).json({ error: "Authentication token is invalid or expired." });
        }

        console.error(
            "Unable to authenticate request:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to authenticate request." });
    }
}

module.exports = authenticate;
