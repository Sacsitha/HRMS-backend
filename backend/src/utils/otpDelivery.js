const nodemailer = require("nodemailer");
const twilio = require("twilio");

function writeDevelopmentOtp(channel, destination, code) {
    if (process.env.HRMS_DEV_OTP_CONSOLE !== "true") {
        return false;
    }

    if (process.env.NODE_ENV !== "development") {
        throw new Error("Console OTP delivery is only available in development.");
    }

    let databaseUrl;
    try {
        databaseUrl = new URL(process.env.DATABASE_URL || "");
    } catch {
        throw new Error("Console OTP delivery requires the local development database.");
    }

    const databaseName = decodeURIComponent(databaseUrl.pathname.replace(/^\//, ""));
    if (
        databaseName !== "hrms_dev_payroll2"
        || !["localhost", "127.0.0.1", "::1", "[::1]"].includes(databaseUrl.hostname)
    ) {
        throw new Error("Console OTP delivery requires loopback database hrms_dev_payroll2.");
    }

    console.info(`[LOCAL DEV OTP] ${channel} code for ${destination}: ${code}`);
    return true;
}

async function sendEmailOtp(email, code) {
    if (writeDevelopmentOtp("Email", email, code)) {
        return;
    }

    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;

    if (!SMTP_HOST || !SMTP_PORT || !SMTP_FROM || Boolean(SMTP_USER) !== Boolean(SMTP_PASSWORD)) {
        throw new Error("SMTP delivery is not configured.");
    }

    const transport = nodemailer.createTransport({
        host: SMTP_HOST,
        port: Number(SMTP_PORT),
        secure: process.env.SMTP_SECURE === "true",
        ...(SMTP_USER ? { auth: { user: SMTP_USER, pass: SMTP_PASSWORD } } : {})
    });

    await transport.sendMail({
        from: SMTP_FROM,
        to: email,
        subject: "Your HRMS sign-in verification code",
        text: `Your HRMS sign-in code is ${code}. It expires in 5 minutes.`
    });
}

async function sendSmsOtp(phone, code) {
    if (writeDevelopmentOtp("SMS", phone, code)) {
        return;
    }

    const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER } = process.env;

    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_FROM_NUMBER) {
        throw new Error("SMS delivery is not configured.");
    }

    const client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
    await client.messages.create({
        body: `Your HRMS sign-in code is ${code}. It expires in 5 minutes.`,
        from: TWILIO_FROM_NUMBER,
        to: phone
    });
}

async function sendPasswordResetEmail(email, token) {
    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
    const resetUrl = process.env.PASSWORD_RESET_URL;

    if (
        !SMTP_HOST
        || !SMTP_PORT
        || !SMTP_FROM
        || Boolean(SMTP_USER) !== Boolean(SMTP_PASSWORD)
        || !resetUrl
    ) {
        throw new Error("Password reset email delivery is not configured.");
    }

    const url = new URL(resetUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error("Password reset URL must use HTTP or HTTPS.");
    }
    const fragment = new URLSearchParams(url.hash.slice(1));
    fragment.set("token", token);
    url.hash = fragment.toString();
    const transport = nodemailer.createTransport({
        host: SMTP_HOST,
        port: Number(SMTP_PORT),
        secure: process.env.SMTP_SECURE === "true",
        ...(SMTP_USER ? { auth: { user: SMTP_USER, pass: SMTP_PASSWORD } } : {})
    });

    await transport.sendMail({
        from: SMTP_FROM,
        to: email,
        subject: "Reset your HRMS password",
        text: `Use this link to reset your HRMS password: ${url.toString()}\nThis link expires in 15 minutes and can be used once.`
    });
}

module.exports = { sendEmailOtp, sendSmsOtp, sendPasswordResetEmail };
