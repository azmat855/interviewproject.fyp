const jwt = require("jsonwebtoken")
const tokenBlacklistModel = require("../models/blacklist.model")

async function authUser(req, res, next) {
    try {
        const token = req.cookies?.token || req.headers.authorization?.split(" ")[1]

        if (!token) {
            return res.status(401).json({
                message: "Token not provided."
            })
        }

        // Check if token is blacklisted
        const isTokenBlacklisted = await tokenBlacklistModel.findOne({ token })
        if (isTokenBlacklisted) {
            return res.status(401).json({
                message: "Token is invalid or expired."
            })
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET)
        req.user = decoded
        next()
    } catch (err) {
        return res.status(401).json({
            message: "Invalid token."
        })
    }
}

async function authUserIfPresent(req, res, next) {
    try {
        const token = req.cookies?.token || req.headers.authorization?.split(" ")[1]

        if (!token) {
            req.user = null
            return next()
        }

        // Check if token is blacklisted
        const isTokenBlacklisted = await tokenBlacklistModel.findOne({ token })
        if (isTokenBlacklisted) {
            req.user = null
            return next()
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET)
        req.user = decoded
        next()
    } catch (err) {
        // Agar optional route hai aur token invalid/expired hai, toh error dene ki bajaye user ko null kar dein
        req.user = null
        next()
    }
}

module.exports = { authUser, authUserIfPresent }