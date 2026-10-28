const jwt = require("jsonwebtoken");
const { getJwtSecret } = require("../config/auth");

function authenticate(req, res, next) {
    const authorization = req.get("authorization");
    const match = typeof authorization === "string"
        ? authorization.match(/^Bearer ([^\s]+)$/i)
        : null;

    if (!match) {
        return res.status(401).json({ error: "Authentication is required." });
    }

    try {
        const payload = jwt.verify(match[1], getJwtSecret(), {
            algorithms: ["HS256"]
        });
        const userId = payload && typeof payload === "object"
            ? Number(payload.sub)
            : Number.NaN;

        if (!Number.isSafeInteger(userId) || userId < 1) {
            return res.status(401).json({ error: "Authentication token is invalid." });
        }

        req.auth = { userId };
        return next();
    } catch (error) {
        if (error.name === "TokenExpiredError" || error.name === "JsonWebTokenError") {
            return res.status(401).json({ error: "Authentication token is invalid or expired." });
        }

        console.error("Unable to authenticate request:", error.message);
        return res.status(500).json({ error: "Unable to authenticate request." });
    }
}

module.exports = authenticate;
