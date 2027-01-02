const nodemailer = require("nodemailer");
const twilio = require("twilio");

// Console OTPs are limited to local development and never include full recipient details.
function maskRecipient(recipient, isEmail) {
    if (isEmail) {
        const separator = recipient.indexOf("@");
        return separator > 0 ? `${recipient[0]}***${recipient.slice(separator)}` : "***";
    }

    return `${recipient.slice(0, 3)}***${recipient.slice(-2)}`;
}

function isSafeLocalDevelopmentDatabase() {
    try {
        const databaseUrl = new URL(process.env.DATABASE_URL);
        const host = databaseUrl.hostname.toLowerCase();
        const databaseName = decodeURIComponent(databaseUrl.pathname.slice(1));
        return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(host)
            && databaseName === "hrms_dev_payroll2";
    } catch {
        return false;
    }
}

function logDevelopmentOtp(channel, recipient, code, isEmail) {
    if (process.env.OTP_DELIVERY_MODE !== "console") {
        return false;
    }

    if (process.env.NODE_ENV !== "development") {
        throw new Error("Console OTP delivery is only allowed in development.");
    }
    if (!isSafeLocalDevelopmentDatabase()) {
        throw new Error("Console OTP delivery requires loopback database hrms_dev_payroll2.");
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

    console.info(`[LOCAL OTP ONLY] ${channel} for ${maskRecipient(recipient, isEmail)}: ${code}`);
    return true;
}

async function sendEmailOtp(email, code) {
    if (logDevelopmentOtp("EMAIL", email, code, true)) return;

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
    if (logDevelopmentOtp("SMS", phone, code, false)) return;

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
    // Keep the one-time token in the URL fragment so browsers do not send it in the initial HTTP request.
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

function printEmailCode(email, code) {
    if (process.env.NODE_ENV !== "development") {
        throw new Error("Email code delivery is not configured");
    }
    console.log(`[DEV] Email code for ${email}: ${code}`);
}

function printSmsCode(phone, code) {
    if (process.env.NODE_ENV !== "development") {
        throw new Error("SMS code delivery is not configured");
    }
    console.log(`[DEV] SMS code for ${phone}: ${code}`);
}

module.exports = {
    sendEmailOtp,
    sendSmsOtp,
    sendPasswordResetEmail,
    logDevelopmentOtp,
    printEmailCode,
    printSmsCode
};
