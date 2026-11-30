const { createHash, randomBytes } = require("node:crypto");

function createSessionId() {
    return randomBytes(32).toString("base64url");
}

function hashSessionId(sessionId) {
    return createHash("sha256").update(sessionId).digest("hex");
}

module.exports = { createSessionId, hashSessionId };
