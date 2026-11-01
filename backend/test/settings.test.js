const assert = require("node:assert/strict");
const { test } = require("node:test");
const { getSettings } = require("../src/config/settings");

const validSecret = "a-secret-that-is-at-least-thirty-two-bytes";

test("settings accept a valid port and JWT secret", () => {
    assert.deepEqual(
        getSettings({ PORT: "5050", JWT_SECRET: validSecret }),
        { port: 5050, jwtSecret: validSecret }
    );
});

test("settings reject invalid ports and short JWT secrets", () => {
    assert.throws(() => getSettings({ PORT: "70000", JWT_SECRET: validSecret }), /PORT/);
    assert.throws(() => getSettings({ PORT: "5000", JWT_SECRET: "too-short" }), /JWT_SECRET/);
    assert.throws(() => getSettings({ PORT: "5000" }), /JWT_SECRET/);
});
