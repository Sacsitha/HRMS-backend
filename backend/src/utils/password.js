const { promisify } = require("node:util");
const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");

const scryptAsync = promisify(scrypt);

// Persist the algorithm and salt with each hash so verification remains self-describing.
async function hashPassword(password) {
    const salt = randomBytes(16).toString("hex");
    const hash = await scryptAsync(password, salt, 64);

    return `scrypt$${salt}$${hash.toString("hex")}`;
}

async function verifyPassword(password, storedHash) {
    if (typeof storedHash !== "string") {
        return false;
    }

    const [algorithm, salt, hashHex, ...extra] = storedHash.split("$");

    if (
        algorithm !== "scrypt"
        || !/^[a-f0-9]{32}$/.test(salt || "")
        || !/^[a-f0-9]{128}$/.test(hashHex || "")
        || extra.length > 0
    ) {
        return false;
    }

    const expectedHash = Buffer.from(hashHex, "hex");
    const actualHash = await scryptAsync(password, salt, expectedHash.length);

    // Compare fixed-length derived keys in constant time to avoid leaking hash matches.
    return timingSafeEqual(actualHash, expectedHash);
}

module.exports = { hashPassword, verifyPassword };
