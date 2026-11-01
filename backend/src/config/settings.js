function getSettings(environment = process.env) {
    const port = Number(environment.PORT || 5000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error("PORT must be an integer between 1 and 65535");
    }

    const jwtSecret = environment.JWT_SECRET;
    if (typeof jwtSecret !== "string" || Buffer.byteLength(jwtSecret, "utf8") < 32) {
        throw new Error("JWT_SECRET must contain at least 32 bytes");
    }

    return { port, jwtSecret };
}

module.exports = { getSettings };
