const nodemailer = require("nodemailer");
const twilio = require("twilio");

function maskEmailAddress(email) {
    const [localPart, domain] = email.split("@");
    const visibleStart = localPart.slice(0, 1);
    const visibleEnd = localPart.length > 2 ? localPart.slice(-1) : "";
    const maskedMiddle = "*".repeat(Math.max(1, localPart.length - visibleStart.length - visibleEnd.length));
    return `${visibleStart}${maskedMiddle}${visibleEnd}@${domain}`;
}

function maskPhoneNumber(phone) {
    const digits = phone.replace(/\D/g, "");
    const visibleDigits = digits.slice(-4);
    const maskedDigits = "*".repeat(Math.max(1, digits.length - visibleDigits.length));
    return `${phone.startsWith("+") ? "+" : ""}${maskedDigits}${visibleDigits}`;
}

function logConsoleOtps({ email, phone, emailOtp, smsOtp, expiresAt }) {
    if (process.env.NODE_ENV !== "development") {
        return;
    }

    console.info([
        "[HRMS DEVELOPMENT OTP]",
        `Employee Email (masked): ${maskEmailAddress(email)}`,
        `Email Verification Code: ${emailOtp}`,
        `Mobile Number (masked): ${maskPhoneNumber(phone)}`,
        `Mobile Verification Code: ${smsOtp}`,
        `OTP expiry time: ${expiresAt.toISOString()} (5 minutes)`
    ].join("\n"));
}

async function sendEmailOtp(email, code) {
    if (process.env.NODE_ENV === "development") {
        return;
    }

    if (process.env.OTP_DELIVERY_MODE === "console") {
        throw new Error("Console OTP delivery is only enabled in development.");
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
    if (process.env.NODE_ENV === "development") {
        return;
    }

    if (process.env.OTP_DELIVERY_MODE === "console") {
        throw new Error("Console OTP delivery is only enabled in development.");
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

module.exports = { logConsoleOtps, sendEmailOtp, sendSmsOtp, sendPasswordResetEmail };
