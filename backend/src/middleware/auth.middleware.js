const jwt = require("jsonwebtoken");

function requireAuth(req, res, next) {
    const authorization = req.get("authorization");
    const match = authorization && /^Bearer\s+(\S+)$/i.exec(authorization.trim());

    if (!match) {
        return res.status(401).json({ error: "Bearer token required" });
    }

    const secret = process.env.JWT_SECRET;
    if (typeof secret !== "string" || Buffer.byteLength(secret, "utf8") < 32) {
        return next(new Error("JWT_SECRET must contain at least 32 bytes"));
    }

    try {
        const claims = jwt.verify(match[1], secret, { algorithms: ["HS256"] });
        if (
            typeof claims !== "object" ||
            typeof claims.sub !== "string" ||
            !claims.sub.trim() ||
            !Number.isInteger(claims.exp)
        ) {
            return res.status(401).json({ error: "Invalid bearer token" });
        }

        req.auth = claims;
        return next();
    } catch {
        return res.status(401).json({ error: "Invalid bearer token" });
    }
}

module.exports = { requireAuth };
