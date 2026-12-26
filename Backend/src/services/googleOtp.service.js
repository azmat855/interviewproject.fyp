const {
    createHash,
    createHmac,
    randomBytes,
    randomInt,
    timingSafeEqual
} = require("crypto")
const firebaseAdminApp = require("../config/firebase.admin")
const googleOtpChallengeModel = require("../models/googleOtpChallenge.model")
const userModel = require("../models/user.model")
const { sendGoogleOtpEmail } = require("./email.service")

const OTP_TTL_MS = 5 * 60 * 1000
const RESEND_COOLDOWN_MS = 60 * 1000
const MAX_RESENDS = 3
const MAX_ATTEMPTS = 5

class GoogleOtpError extends Error {
    constructor(status, message, options = {}) {
        super(message)
        this.status = status
        this.shouldClearChallenge = options.shouldClearChallenge || false
        this.attemptsRemaining = options.attemptsRemaining
        this.retryAfterSeconds = options.retryAfterSeconds
    }
}

function requireOtpHashSecret() {
    const secret = process.env.OTP_HASH_SECRET
    if (!secret || Buffer.byteLength(secret) < 32) {
        throw new GoogleOtpError(503, "Email verification is not configured on the server.")
    }
    return secret
}

function hashChallengeToken(token) {
    return createHash("sha256").update(token).digest("hex")
}

function hashOtp(otp, challengeToken, firebaseUid, email) {
    return createHmac("sha256", requireOtpHashSecret())
        .update(`${challengeToken}:${firebaseUid}:${email}:${otp}`)
        .digest("hex")
}

function getEmailDeliveryError(error) {
    const code = error.code || error.originalCode
    const responseCode = Number(error.responseCode)

    if (code === "EAUTH" || responseCode === 535 || responseCode === 530) {
        return "The email provider rejected SMTP authentication. Check the SMTP username and app password in the backend settings."
    }
    if (code === "SELF_SIGNED_CERT_IN_CHAIN" || error.originalCode === "SELF_SIGNED_CERT_IN_CHAIN" || code === "ETLS") {
        return "The backend could not verify the email server certificate. Restart it with the configured system CA settings."
    }
    if (["ESOCKET", "ECONNECTION", "ETIMEDOUT", "ECONNREFUSED", "EDNS"].includes(code)) {
        return "The backend could not connect to the email server. Check the SMTP host, port, TLS mode, and network connection."
    }
    if ([421, 450, 451, 452, 454].includes(responseCode)) {
        return "The email provider is temporarily throttling delivery. Wait briefly, then request a new code."
    }
    if ([550, 553, 554].includes(responseCode) || code === "EENVELOPE") {
        return "The email provider rejected the sender or recipient. Check SMTP_FROM and verify that the destination email can receive messages."
    }

    return "The email provider rejected the verification email. Check the backend email logs and SMTP settings."
}

function maskEmail(email) {
    const [local, domain] = email.split("@")
    const visiblePrefix = local.slice(0, 1)
    const maskLength = Math.max(3, Math.min(local.length - 1, 8))
    return `${visiblePrefix}${"*".repeat(maskLength)}@${domain}`
}

function challengeResponse(challenge) {
    return {
        maskedEmail: maskEmail(challenge.email),
        expiresAt: challenge.expiresAt.toISOString(),
        resendAvailableAt: new Date(challenge.lastSentAt.getTime() + RESEND_COOLDOWN_MS).toISOString(),
        attemptsRemaining: Math.max(0, MAX_ATTEMPTS - challenge.attempts)
    }
}

async function findChallenge(token) {
    if (typeof token !== "string" || token.length !== 64) return null
    return googleOtpChallengeModel.findOne({ challengeTokenHash: hashChallengeToken(token) })
}

async function verifyGoogleIdentity(idToken) {
    if (typeof idToken !== "string" || !idToken.trim() || idToken.length > 10000) {
        throw new GoogleOtpError(400, "A valid Firebase ID token is required.")
    }

    let identity
    try {
        const { getAuth } = await import("firebase-admin/auth")
        identity = await getAuth(firebaseAdminApp).verifyIdToken(idToken)
    } catch {
        throw new GoogleOtpError(401, "Invalid Firebase ID token.")
    }

    const email = typeof identity.email === "string" ? identity.email.trim().toLowerCase() : ""
    if (
        !identity.uid ||
        !email ||
        identity.email_verified !== true ||
        identity.firebase?.sign_in_provider !== "google.com"
    ) {
        throw new GoogleOtpError(401, "A verified Google account is required.")
    }

    return { ...identity, email }
}

function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

async function linkVerifiedGoogleIdentity(emailUser, firebaseUid) {
    if (emailUser.firebaseUid === firebaseUid) return emailUser
    if (emailUser.firebaseUid) {
        throw new GoogleOtpError(409, "This email is linked to a different Google account. Sign in with that Google account or use the existing method.")
    }

    try {
        const linkedUser = await userModel.findOneAndUpdate({
            _id: emailUser._id,
            $or: [{ firebaseUid: { $exists: false } }, { firebaseUid: null }]
        }, { $set: { firebaseUid } }, { new: true, runValidators: true })
        if (linkedUser) return linkedUser
    } catch (error) {
        if (error.code !== 11000) throw error
    }

    const userWithGoogleIdentity = await userModel.findOne({ firebaseUid })
    if (userWithGoogleIdentity && userWithGoogleIdentity._id.equals(emailUser._id)) {
        return userWithGoogleIdentity
    }

    throw new GoogleOtpError(409, "This email is linked to a different Google account. Sign in with that Google account or use the existing method.")
}

async function ensureNoUnsafeAccountLink(identity) {
    const linkedUser = await userModel.findOne({ firebaseUid: identity.uid })
    if (linkedUser) return linkedUser

    const emailUser = await userModel.findOne({
        email: { $regex: `^${escapeRegExp(identity.email)}$`, $options: "i" }
    })
    if (emailUser?.firebaseUid && emailUser.firebaseUid !== identity.uid) {
        throw new GoogleOtpError(409, "This email is linked to a different Google account. Sign in with that Google account or use the existing method.")
    }

    return null
}

async function startGoogleOtp(idToken, pendingToken) {
    const existingChallenge = await findChallenge(pendingToken)
    if (existingChallenge && existingChallenge.expiresAt > new Date()) {
        return { challengeToken: pendingToken, ...challengeResponse(existingChallenge) }
    }
    if (existingChallenge) {
        await googleOtpChallengeModel.deleteOne({ _id: existingChallenge._id })
    }

    const identity = await verifyGoogleIdentity(idToken)
    requireOtpHashSecret()
    await ensureNoUnsafeAccountLink(identity)

    const sameIdentityChallenge = await googleOtpChallengeModel.findOne({
        firebaseUid: identity.uid,
        expiresAt: { $gt: new Date() }
    })
    if (sameIdentityChallenge) {
        await googleOtpChallengeModel.deleteOne({ _id: sameIdentityChallenge._id })
    }

    await googleOtpChallengeModel.deleteMany({ firebaseUid: identity.uid, expiresAt: { $lte: new Date() } })

    const now = new Date()
    const otp = String(randomInt(0, 1000000)).padStart(6, "0")
    const challengeToken = randomBytes(32).toString("hex")
    let challenge
    try {
        challenge = await googleOtpChallengeModel.create({
            firebaseUid: identity.uid,
            email: identity.email,
            displayName: typeof identity.name === "string" ? identity.name.slice(0, 120) : "",
            challengeTokenHash: hashChallengeToken(challengeToken),
            otpHash: hashOtp(otp, challengeToken, identity.uid, identity.email),
            expiresAt: new Date(now.getTime() + OTP_TTL_MS),
            lastSentAt: now
        })
    } catch (error) {
        console.error("DB SAVE ERROR:", error)
        if (error.code === 11000) {
            const duplicateFields = Object.keys(error.keyPattern || error.keyValue || {})
            if (duplicateFields.includes("firebaseUid")) {
                throw new GoogleOtpError(409, "An email verification is already pending for this Google account.")
            }
            if (duplicateFields.includes("challengeTokenHash")) {
                throw new GoogleOtpError(503, "Could not create a unique email verification challenge. Please try again.")
            }
        }
        throw error
    }

    console.info("Google OTP challenge saved to MongoDB:", {
        id: challenge._id.toString(),
        database: googleOtpChallengeModel.db.name,
        collection: googleOtpChallengeModel.collection.collectionName,
        expiresAt: challenge.expiresAt.toISOString()
    })

    try {
        await sendGoogleOtpEmail({ to: identity.email, otp })
    } catch (error) {
        console.error("🔥 ASAL NODEMAILER ERROR (Start):", error)
        throw new GoogleOtpError(503, getEmailDeliveryError(error))
    }

    return { challengeToken, ...challengeResponse(challenge) }
}

async function getPendingGoogleOtp(pendingToken) {
    const challenge = await findChallenge(pendingToken)
    if (!challenge || challenge.expiresAt <= new Date()) {
        if (challenge) await googleOtpChallengeModel.deleteOne({ _id: challenge._id })
        throw new GoogleOtpError(401, "Your email verification has expired. Start Google sign-in again.", { shouldClearChallenge: true })
    }
    return challengeResponse(challenge)
}

async function resendGoogleOtp(pendingToken) {
    requireOtpHashSecret()
    const challenge = await findChallenge(pendingToken)
    const now = new Date()

    if (!challenge || challenge.expiresAt <= now) {
        if (challenge) await googleOtpChallengeModel.deleteOne({ _id: challenge._id })
        throw new GoogleOtpError(410, "Your email verification has expired. Start Google sign-in again.", { shouldClearChallenge: true })
    }
    if (challenge.resendCount >= MAX_RESENDS) {
        await googleOtpChallengeModel.deleteOne({ _id: challenge._id })
        throw new GoogleOtpError(429, "You have reached the resend limit. Start Google sign-in again.", { shouldClearChallenge: true })
    }

    const resendAt = challenge.lastSentAt.getTime() + RESEND_COOLDOWN_MS
    if (now.getTime() < resendAt) {
        throw new GoogleOtpError(429, "Please wait before requesting another code.", {
            retryAfterSeconds: Math.ceil((resendAt - now.getTime()) / 1000)
        })
    }

    const otp = String(randomInt(0, 1000000)).padStart(6, "0")
    const nextExpiry = new Date(now.getTime() + OTP_TTL_MS)
    const updated = await googleOtpChallengeModel.findOneAndUpdate({
        _id: challenge._id,
        expiresAt: { $gt: now },
        resendCount: challenge.resendCount,
        lastSentAt: challenge.lastSentAt
    }, {
        $set: { otpHash: hashOtp(otp, pendingToken, challenge.firebaseUid, challenge.email), lastSentAt: now, expiresAt: nextExpiry },$inc: { resendCount: 1 }
    }, { new: true })

    if (!updated) {
        throw new GoogleOtpError(409, "The verification challenge changed. Refresh and try again.")
    }

    try {
        await sendGoogleOtpEmail({ to: updated.email, otp })
    } catch (error) {
        console.error("🔥 ASAL NODEMAILER ERROR (Resend):", error)
        throw new GoogleOtpError(503, getEmailDeliveryError(error))
    }

    return challengeResponse(updated)
}

async function createGoogleUser(challenge) {
    const linkedUser = await userModel.findOne({ firebaseUid: challenge.firebaseUid })
    if (linkedUser) return linkedUser

    const emailUser = await userModel.findOne({
        email: { $regex: `^${escapeRegExp(challenge.email)}$`, $options: "i" }
    })
    if (emailUser) return linkVerifiedGoogleIdentity(emailUser, challenge.firebaseUid)

    const baseUsername = (challenge.displayName || challenge.email.split("@")[0])
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9_.-]/g, "")
        .slice(0, 24) || `google_${challenge.firebaseUid.slice(0, 10)}`

    for (let suffix = 0; suffix < 100; suffix += 1) {
        const suffixText = suffix ? String(suffix + 1) : ""
        const username = `${baseUsername.slice(0, 30 - suffixText.length)}${suffixText}`
        try {
            return await userModel.create({
                username,
                email: challenge.email,
                authProvider: "google",
                firebaseUid: challenge.firebaseUid
            })
        } catch (error) {
            if (error.code !== 11000) throw error
            const concurrentUser = await userModel.findOne({ firebaseUid: challenge.firebaseUid })
            if (concurrentUser) return concurrentUser
            const emailConflict = await userModel.findOne({ email: challenge.email })
            if (emailConflict) return linkVerifiedGoogleIdentity(emailConflict, challenge.firebaseUid)
        }
    }

    throw new GoogleOtpError(409, "Could not create an account for this Google identity.")
}

async function verifyGoogleOtp(pendingToken, otp) {
    if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
        throw new GoogleOtpError(400, "Enter the six-digit verification code.")
    }

    const pending = await findChallenge(pendingToken)
    const now = new Date()
    if (!pending || pending.expiresAt <= now) {
        if (pending) await googleOtpChallengeModel.deleteOne({ _id: pending._id })
        throw new GoogleOtpError(410, "Your email verification has expired. Start Google sign-in again.", { shouldClearChallenge: true })
    }

    const challenge = await googleOtpChallengeModel.findOneAndUpdate({
        _id: pending._id,
        expiresAt: { $gt: now },
        attempts: { $lt: MAX_ATTEMPTS }
    }, { $inc: { attempts: 1 } }, { new: true })

    if (!challenge) {
        await googleOtpChallengeModel.deleteOne({ _id: pending._id, attempts: { $gte: MAX_ATTEMPTS } })
        throw new GoogleOtpError(429, "Too many incorrect codes. Start Google sign-in again.", { shouldClearChallenge: true })
    }

    const suppliedHash = Buffer.from(hashOtp(otp, pendingToken, challenge.firebaseUid, challenge.email), "hex")
    const storedHash = Buffer.from(challenge.otpHash, "hex")
    if (suppliedHash.length !== storedHash.length || !timingSafeEqual(suppliedHash, storedHash)) {
        const attemptsRemaining = Math.max(0, MAX_ATTEMPTS - challenge.attempts)
        if (attemptsRemaining === 0) {
            await googleOtpChallengeModel.deleteOne({ _id: challenge._id })
        }
        throw new GoogleOtpError(
            attemptsRemaining ? 400 : 429,
            attemptsRemaining ? `Incorrect code. ${attemptsRemaining} attempt${attemptsRemaining === 1 ? "" : "s"} remaining.` : "Too many incorrect codes. Start Google sign-in again.",
            { shouldClearChallenge: attemptsRemaining === 0, attemptsRemaining }
        )
    }

    const consumed = await googleOtpChallengeModel.findOneAndDelete({
        _id: challenge._id,
        otpHash: challenge.otpHash,
        expiresAt: { $gt: new Date() }
    })
    if (!consumed) {
        throw new GoogleOtpError(409, "This verification code was already used or replaced. Request another code.")
    }

    return createGoogleUser(consumed)
}

async function cancelGoogleOtp(pendingToken) {
    const challenge = await findChallenge(pendingToken)
    if (challenge) await googleOtpChallengeModel.deleteOne({ _id: challenge._id })
}

module.exports = {
    GoogleOtpError,
    startGoogleOtp,
    getPendingGoogleOtp,
    resendGoogleOtp,
    verifyGoogleOtp,
    cancelGoogleOtp
}