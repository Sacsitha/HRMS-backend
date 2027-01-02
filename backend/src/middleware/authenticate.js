const jwt = require("jsonwebtoken");
const { SESSION_COOKIE_NAME } = require("../config/session");
const { getJwtSecret } = require("../config/auth");
const models = require("../models");
const { hashSessionId } = require("../utils/session");

/**
 * Verifies a bearer token or session cookie against the persisted, unexpired session.
 * The request identity is populated only after both token and session state agree.
 */
async function authenticate(req, res, next) {
    const authorization = req.get("authorization");
    const bearerMatch = typeof authorization === "string"
        ? authorization.match(/^Bearer\s+(\S+)$/i)
        : null;
    const sessionId = req.cookies && req.cookies[SESSION_COOKIE_NAME];
    if (authorization && !bearerMatch) {
        return res.status(401).json({ error: "Authentication is required." });
    }
    if (!bearerMatch && (typeof sessionId !== "string" || !sessionId)) {
        return res.status(401).json({ error: "Authentication is required." });
    }

    try {
        let sessionHash;
        let tokenUserId;
        if (bearerMatch) {
            const payload = jwt.verify(bearerMatch[1], getJwtSecret(), {
                algorithms: ["HS256"]
            });
            if (!payload || typeof payload !== "object") {
                return res.status(401).json({ error: "Authentication token is invalid." });
            }
            tokenUserId = Number(payload.sub);
            sessionHash = payload.sid;
            if (
                !Number.isSafeInteger(tokenUserId)
                || tokenUserId < 1
                || typeof sessionHash !== "string"
                || !/^[a-f0-9]{64}$/.test(sessionHash)
            ) {
                return res.status(401).json({ error: "Authentication token is invalid." });
            }
        } else {
            sessionHash = hashSessionId(sessionId);
        }

        const session = await models.session.findBy({
            where: { sessionHash },
            select: { userId: true, expiresAt: true }
        });

        if (
            !session
            || session.expiresAt <= new Date()
            || (tokenUserId !== undefined && session.userId !== tokenUserId)
        ) {
            return res.status(401).json({ error: "Session is invalid or expired." });
        }

        req.auth = { userId: session.userId, sessionHash };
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
