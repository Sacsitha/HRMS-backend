const nodemailer = require("nodemailer");
const twilio = require("twilio");

async function sendEmailOtp(email, code) {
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

module.exports = { sendEmailOtp, sendSmsOtp };
