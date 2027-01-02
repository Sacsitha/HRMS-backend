const test = require("node:test");
const assert = require("node:assert/strict");
const otpDelivery = require("../src/utils/otpDelivery");

test("development console mode logs masked local email and SMS codes", async () => {
    const previousMode = process.env.OTP_DELIVERY_MODE;
    const previousNodeEnv = process.env.NODE_ENV;
    const previousDatabaseUrl = process.env.DATABASE_URL;
    const previousConsoleInfo = console.info;
    const messages = [];

    process.env.OTP_DELIVERY_MODE = "console";
    process.env.NODE_ENV = "development";
    process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/hrms_dev_payroll2";
    console.info = (message) => messages.push(message);

    try {
        await otpDelivery.sendEmailOtp("demo@example.invalid", "123456");
        await otpDelivery.sendSmsOtp("+94761542383", "654321");
    } finally {
        console.info = previousConsoleInfo;
        if (previousMode === undefined) delete process.env.OTP_DELIVERY_MODE;
        else process.env.OTP_DELIVERY_MODE = previousMode;
        if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = previousNodeEnv;
        if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = previousDatabaseUrl;
    }

    assert.equal(messages.length, 2);
    assert.match(messages[0], /\[LOCAL OTP ONLY\] EMAIL for d\*\*\*@example\.invalid: 123456/);
    assert.match(messages[1], /\[LOCAL OTP ONLY\] SMS for \+94\*\*\*83: 654321/);
    assert.equal(messages.some((message) => message.includes("demo@example.invalid")), false);
});

test("console OTP mode refuses to run outside development", async () => {
    const previousMode = process.env.OTP_DELIVERY_MODE;
    const previousNodeEnv = process.env.NODE_ENV;

    process.env.OTP_DELIVERY_MODE = "console";
    process.env.NODE_ENV = "production";

    try {
        await assert.rejects(
            otpDelivery.sendEmailOtp("demo@example.invalid", "123456"),
            /only allowed in development/
        );
    } finally {
        if (previousMode === undefined) delete process.env.OTP_DELIVERY_MODE;
        else process.env.OTP_DELIVERY_MODE = previousMode;
        if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = previousNodeEnv;
    }
});
