const nodemailer = require("nodemailer");

function isDevelopment() {
    return process.env.NODE_ENV === "development";
}

function printEmailCode(email, code) {
    if (!isDevelopment()) {
        throw new Error("Email code delivery is not configured.");
    }

    console.log(`[DEV] Email code for ${email}: ${code}`);
}

function printSmsCode(email, code) {
    if (!isDevelopment()) {
        throw new Error("SMS code delivery is not configured.");
    }

    console.log(`[DEV] SMS code for ${email}: ${code}`);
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

module.exports = { printEmailCode, printSmsCode, sendPasswordResetEmail };
