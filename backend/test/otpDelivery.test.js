const assert = require("node:assert/strict");
const test = require("node:test");
const { sendEmailOtp, sendSmsOtp } = require("../src/utils/otpDelivery");

const localDatabaseUrl = "postgresql://local:local@127.0.0.1:5432/hrms_dev_payroll2?schema=public";

async function withEnvironment(values, run) {
    const previous = new Map(
        Object.keys(values).map((key) => [key, process.env[key]]),
    );
    for (const [key, value] of Object.entries(values)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
    try {
        await run();
    } finally {
        for (const [key, value] of previous) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    }
}

test("development OTP console logs masked recipients only for hrms_dev_payroll2", async () => {
    await withEnvironment({
        NODE_ENV: "development",
        OTP_DELIVERY_MODE: "console",
        HRMS_DEV_OTP_CONSOLE: undefined,
        DATABASE_URL: localDatabaseUrl,
        SMTP_HOST: undefined,
        SMTP_PORT: undefined,
        SMTP_FROM: undefined,
        TWILIO_ACCOUNT_SID: undefined,
        TWILIO_AUTH_TOKEN: undefined,
        TWILIO_FROM_NUMBER: undefined,
    }, async () => {
        const messages = [];
        const originalInfo = console.info;
        console.info = (message) => messages.push(message);
        try {
            await sendEmailOtp("hr.manager@example.invalid", "123456");
            await sendSmsOtp("+15555550101", "654321");
        } finally {
            console.info = originalInfo;
        }

        assert.deepEqual(messages, [
            "[LOCAL OTP ONLY] EMAIL for h***@example.invalid: 123456",
            "[LOCAL OTP ONLY] SMS for +15***01: 654321",
        ]);
        assert.equal(messages.some((message) => message.includes("hr.manager")), false);
        assert.equal(messages.some((message) => message.includes("+15555550101")), false);
    });
});

test("development OTP console refuses production and non-target databases", async () => {
    await withEnvironment({
        NODE_ENV: "development",
        OTP_DELIVERY_MODE: "console",
        DATABASE_URL: localDatabaseUrl,
    }, async () => {
        const messages = [];
        const originalInfo = console.info;
        console.info = (message) => messages.push(message);
        try {
            process.env.NODE_ENV = "production";
            await assert.rejects(
                sendEmailOtp("hr.manager@example.invalid", "123456"),
                /only allowed in development/,
            );

            process.env.NODE_ENV = "development";
            process.env.DATABASE_URL = "postgresql://local:local@127.0.0.1:5432/hrms_db";
            await assert.rejects(
                sendSmsOtp("+15555550101", "654321"),
                /requires loopback database hrms_dev_payroll2/,
            );
        } finally {
            console.info = originalInfo;
        }

        assert.deepEqual(messages, []);
    });
});

test("development OTP console is off by default", async () => {
    await withEnvironment({
        NODE_ENV: "development",
        OTP_DELIVERY_MODE: undefined,
        HRMS_DEV_OTP_CONSOLE: undefined,
        DATABASE_URL: localDatabaseUrl,
        SMTP_HOST: undefined,
        SMTP_PORT: undefined,
        SMTP_FROM: undefined,
        TWILIO_ACCOUNT_SID: undefined,
        TWILIO_AUTH_TOKEN: undefined,
        TWILIO_FROM_NUMBER: undefined,
    }, async () => {
        await assert.rejects(
            sendEmailOtp("hr.manager@example.invalid", "123456"),
            /SMTP delivery is not configured/,
        );
        await assert.rejects(
            sendSmsOtp("+15555550101", "654321"),
            /SMS delivery is not configured/,
        );
    });
});
