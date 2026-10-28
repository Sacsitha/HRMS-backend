const { promisify } = require("node:util");
const { randomBytes, scrypt } = require("node:crypto");

const scryptAsync = promisify(scrypt);

async function hashPassword(password) {
    const salt = randomBytes(16).toString("hex");
    const hash = await scryptAsync(password, salt, 64);

    return `scrypt$${salt}$${hash.toString("hex")}`;
}

module.exports = { hashPassword };
