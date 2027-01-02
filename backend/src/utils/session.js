const { createHash, randomBytes } = require("node:crypto");

// The raw bearer/cookie value is returned once; only its SHA-256 digest is persisted.
function createSessionId() {
    return randomBytes(32).toString("base64url");
}

function hashSessionId(sessionId) {
    return createHash("sha256").update(sessionId).digest("hex");
}

module.exports = { createSessionId, hashSessionId };
