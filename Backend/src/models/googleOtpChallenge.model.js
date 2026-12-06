const mongoose = require("mongoose")

const googleOtpChallengeSchema = new mongoose.Schema({
    firebaseUid: {
        type: String,
        required: true,
        unique: true
    },
    email: {
        type: String,
        required: true
    },
    displayName: {
        type: String,
        default: ""
    },
    challengeTokenHash: {
        type: String,
        required: true,
        unique: true
    },
    otpHash: {
        type: String,
        required: true
    },
    expiresAt: {
        type: Date,
        required: true,
        index: { expires: 0 }
    },
    lastSentAt: {
        type: Date,
        required: true
    },
    attempts: {
        type: Number,
        default: 0
    },
    resendCount: {
        type: Number,
        default: 0
    }
}, { timestamps: true })

module.exports = mongoose.model("googleOtpChallenges", googleOtpChallengeSchema)