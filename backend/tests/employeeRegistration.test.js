const test = require("node:test");
const assert = require("node:assert/strict");
const { validateRegistration } = require("../src/controllers/employeeController");
const { hashPassword } = require("../src/utils/password");

test("validates and normalizes registration input", () => {
    const result = validateRegistration({
        fullName: "  Alex Employee ",
        email: "  ALEX@example.com ",
        password: "a-long-password",
        phone: " +1 555 0100 "
    });

    assert.equal(result.error, undefined);
    assert.deepEqual(result.value, {
        fullName: "Alex Employee",
        email: "alex@example.com",
        password: "a-long-password",
        phone: "+1 555 0100"
    });
});

test("allows registration without an optional phone number", () => {
    const result = validateRegistration({
        fullName: "Alex Employee",
        email: "alex@example.com",
        password: "a-long-password"
    });

    assert.equal(result.error, undefined);
    assert.equal(result.value.phone, null);
});

test("rejects missing fields, malformed email, short password, and invalid phone", () => {
    const required = validateRegistration({});
    const email = validateRegistration({
        fullName: "Alex Employee",
        email: "not-an-email",
        password: "a-long-password"
    });
    const password = validateRegistration({
        fullName: "Alex Employee",
        email: "alex@example.com",
        password: "short"
    });
    const phone = validateRegistration({
        fullName: "Alex Employee",
        email: "alex@example.com",
        password: "a-long-password",
        phone: 123
    });

    assert.match(required.error, /fullName/);
    assert.match(email.error, /valid email/);
    assert.match(password.error, /password/);
    assert.match(phone.error, /phone/);
});

test("stores passwords as salted scrypt hashes", async () => {
    const firstHash = await hashPassword("a-long-password");
    const secondHash = await hashPassword("a-long-password");

    assert.match(firstHash, /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    assert.notEqual(firstHash, secondHash);
    assert.equal(firstHash.includes("a-long-password"), false);
});
