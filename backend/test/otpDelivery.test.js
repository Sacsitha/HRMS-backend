const assert = require("node:assert/strict");
const { test } = require("node:test");
const { logConsoleOtps, sendEmailOtp, sendSmsOtp } = require("../src/utils/otpDelivery");

test("development OTP logging labels codes and masks recipient details", () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalConsoleInfo = console.info;
    const messages = [];
    process.env.NODE_ENV = "development";
    console.info = (message) => messages.push(message);

    try {
        logConsoleOtps({
            email: "demo.hrms@example.com",
            phone: "+15551234567",
            emailOtp: "123456",
            smsOtp: "654321",
            expiresAt: new Date("2027-01-01T00:05:00.000Z")
        });
    } finally {
        console.info = originalConsoleInfo;
        if (originalNodeEnv === undefined) {
            delete process.env.NODE_ENV;
        } else {
            process.env.NODE_ENV = originalNodeEnv;
        }
    }

    assert.equal(messages.length, 1);
    assert.match(messages[0], /Employee Email \(masked\): d\*{7}s@example\.com/);
    assert.match(messages[0], /Email Verification Code: 123456/);
    assert.match(messages[0], /Mobile Number \(masked\): \+\*{7}4567/);
    assert.match(messages[0], /Mobile Verification Code: 654321/);
    assert.match(messages[0], /OTP expiry time: 2027-01-01T00:05:00\.000Z \(5 minutes\)/);
});

test("OTP logging is disabled outside development", () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalConsoleInfo = console.info;
    const messages = [];
    process.env.NODE_ENV = "production";
    console.info = (message) => messages.push(message);

    try {
        logConsoleOtps({
            email: "demo.hrms@example.com",
            phone: "+15551234567",
            emailOtp: "123456",
            smsOtp: "654321",
            expiresAt: new Date("2027-01-01T00:05:00.000Z")
        });
    } finally {
        console.info = originalConsoleInfo;
        if (originalNodeEnv === undefined) {
            delete process.env.NODE_ENV;
        } else {
            process.env.NODE_ENV = originalNodeEnv;
        }
    }

    assert.deepEqual(messages, []);
});

test("development OTP delivery never sends email or SMS", async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalDeliveryMode = process.env.OTP_DELIVERY_MODE;
    process.env.NODE_ENV = "development";
    delete process.env.OTP_DELIVERY_MODE;

    try {
        await sendEmailOtp("demo.hrms@example.com", "123456");
        await sendSmsOtp("+15551234567", "654321");
    } finally {
        if (originalNodeEnv === undefined) {
            delete process.env.NODE_ENV;
        } else {
            process.env.NODE_ENV = originalNodeEnv;
        }
        if (originalDeliveryMode === undefined) {
            delete process.env.OTP_DELIVERY_MODE;
        } else {
            process.env.OTP_DELIVERY_MODE = originalDeliveryMode;
        }
    }
});
