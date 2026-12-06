const nodemailer = require("nodemailer")

function createSmtpTransport() {
    const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env

    if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !SMTP_FROM) {
        throw new Error("SMTP configuration is missing in environment variables.")
    }

    const port = Number(SMTP_PORT)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error("SMTP port is invalid.")
    }

    return nodemailer.createTransport({
        host: SMTP_HOST,
        port,
        secure: SMTP_SECURE === "true",
        auth: {
            user: SMTP_USER,
            pass: SMTP_PASS.replace(/\s+/g, "")
        }
    })
}

async function sendGoogleOtpEmail({ to, otp }) {
    try {
        if (!to || !otp) {
            throw new Error("Recipient email (to) and OTP are required.")
        }

        const transport = createSmtpTransport()

        const mailOptions = {
            from: process.env.SMTP_FROM,
            to,
            subject: "Your AI Interview Preparation verification code",
            text: `Your verification code is ${otp}. It expires in five minutes. If you did not request this code, you can ignore this email.`
        }

        const info = await transport.sendMail(mailOptions)
        console.log("Email sent successfully: ", info.messageId)
        return info
    } catch (error) {
        console.error("🔥 NODEMAILER ERROR:", error.message)
        throw error
    }
}

module.exports = { sendGoogleOtpEmail }