const userModel = require("../models/user.model")
const bcrypt = require("bcryptjs")
const jwt = require("jsonwebtoken")
const tokenBlacklistModel = require("../models/blacklist.model")
const {
    GoogleOtpError,
    startGoogleOtp,
    getPendingGoogleOtp,
    resendGoogleOtp,
    verifyGoogleOtp,
    cancelGoogleOtp
} = require("../services/googleOtp.service")

const isProduction = () => process.env.NODE_ENV === "production"

const baseCookieOptions = (path = "/") => {
    const prod = isProduction()
    return {
        httpOnly: true,
        secure: prod,
        sameSite: prod ? "none" : "lax",
        path
    }
}

const authCookieOptions = () => baseCookieOptions("/")
const googleOtpCookieOptions = () => baseCookieOptions("/api/auth")

const clearAuthCookie = (res) => res.clearCookie("token", authCookieOptions())
const clearGoogleOtpCookie = (res) => res.clearCookie("google_otp_pending", googleOtpCookieOptions())

function handleGoogleOtpError(error, res) {
    if (error.shouldClearChallenge) clearGoogleOtpCookie(res)

    const status = error instanceof GoogleOtpError ? error.status : 500
    const message = status === 500 ? "Email verification could not be completed. Please try again." : error.message
    const response = { message }

    if (error.shouldClearChallenge) response.challengeExpired = true
    if (error.attemptsRemaining !== undefined) response.attemptsRemaining = error.attemptsRemaining
    if (error.retryAfterSeconds !== undefined) {
        response.retryAfterSeconds = error.retryAfterSeconds
        res.set("Retry-After", String(error.retryAfterSeconds))
    }

    return res.status(status).json(response)
}

function issueUserSession(res, user) {
    const token = jwt.sign(
        { id: user._id, username: user.username },
        process.env.JWT_SECRET,
        { expiresIn: "1d" }
    )

    res.cookie("token", token, authCookieOptions())
    return res.status(200).json({
        message: "User logged in successfully.",
        user: { id: user._id, username: user.username, email: user.email }
    })
}

/**
 * @name registerUserController
 * @description register a new user, expects username, email and password in the request body
 * @access Public
 */
async function registerUserController(req, res) {

    const { username, email, password } = req.body

    if (!username || !email || !password) {
        return res.status(400).json({
            message: "Please provide username, email and password"
        })
    }

    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;

        if (!passwordRegex.test(password)) {
            return res.status(400).json({
                message: "Password must be at least 8 characters long, include an uppercase letter, a lowercase letter, a number, and a special character."
            });
        }

    const isUserAlreadyExists = await userModel.findOne({
        $or: [ { username }, { email } ]
    })

    if (isUserAlreadyExists) {
        return res.status(400).json({
            message: "Account already exists with this email address or username"
        })
    }

    const hash = await bcrypt.hash(password, 10)

    const user = await userModel.create({
        username,
        email,
        password: hash
    })

    const token = jwt.sign(
        { id: user._id, username: user.username },
        process.env.JWT_SECRET,
        { expiresIn: "1d" }
    )

    res.cookie("token", token, authCookieOptions())


    res.status(201).json({
        message: "User registered successfully",
        user: {
            id: user._id,
            username: user.username,
            email: user.email
        }
    })

}


/**
 * @name loginUserController
 * @description login a user, expects email and password in the request body
 * @access Public
 */
async function loginUserController(req, res) {

    const { email, password } = req.body

    const user = await userModel.findOne({ email })

    if (!user) {
        return res.status(400).json({
            message: "Invalid email or password"
        })
    }

    if (!user.password) {
        return res.status(400).json({ message: "Invalid email or password" })
    }

    const isPasswordValid = await bcrypt.compare(password, user.password)

    if (!isPasswordValid) {
        return res.status(400).json({
            message: "Invalid email or password"
        })
    }

    const token = jwt.sign(
        { id: user._id, username: user.username },
        process.env.JWT_SECRET,
        { expiresIn: "1d" }
    )

    res.cookie("token", token, authCookieOptions())
    res.status(200).json({
        message: "User loggedIn successfully.",
        user: {
            id: user._id,
            username: user.username,
            email: user.email
        }
    })
}

async function googleLoginController(req, res) {
    try {
        const result = await startGoogleOtp(req.body?.idToken, req.cookies?.google_otp_pending)
        const { challengeToken, ...challenge } = result
        res.cookie("google_otp_pending", challengeToken, {
            ...googleOtpCookieOptions(),
            maxAge: Math.max(0, new Date(challenge.expiresAt).getTime() - Date.now())
        })
        return res.status(202).json(challenge)
    } catch (error) {
        return handleGoogleOtpError(error, res)
    }
}

async function getGoogleOtpPendingController(req, res) {
    try {
        const challenge = await getPendingGoogleOtp(req.cookies?.google_otp_pending)
        return res.status(200).json(challenge)
    } catch (error) {
        return handleGoogleOtpError(error, res)
    }
}

async function resendGoogleOtpController(req, res) {
    try {
        const challenge = await resendGoogleOtp(req.cookies?.google_otp_pending)
        res.cookie("google_otp_pending", req.cookies.google_otp_pending, {
            ...googleOtpCookieOptions(),
            maxAge: Math.max(0, new Date(challenge.expiresAt).getTime() - Date.now())
        })
        return res.status(200).json(challenge)
    } catch (error) {
        return handleGoogleOtpError(error, res)
    }
}

async function verifyGoogleOtpController(req, res) {
    try {
        const user = await verifyGoogleOtp(req.cookies?.google_otp_pending, req.body?.otp)
        clearGoogleOtpCookie(res)
        return issueUserSession(res, user)
    } catch (error) {
        return handleGoogleOtpError(error, res)
    }
}

async function cancelGoogleOtpController(req, res) {
    try {
        await cancelGoogleOtp(req.cookies?.google_otp_pending)
    } finally {
        clearGoogleOtpCookie(res)
    }
    return res.status(204).end()
}

function createMockInterviewTokenController(req, res) {
    const token = jwt.sign(
        { id: req.user.id, username: req.user.username, scope: "mock-interview" },
        process.env.JWT_SECRET,
        { expiresIn: "10m" }
    )

    return res.status(200).json({ token })
}


/**
 * @name logoutUserController
 * @description clear token from user cookie and add the token in blacklist
 * @access public
 */
async function logoutUserController(req, res) {
    const token = req.cookies.token

    if (token) {
        await tokenBlacklistModel.create({ token })
    }

    clearAuthCookie(res)

    res.status(200).json({
        message: "User logged out successfully"
    })
}

/**
 * @name getMeController
 * @description get the current logged in user details.
 * @access private
 */
async function getMeController(req, res) {
    if (!req.user?.id) {
        return res.status(200).json({ message: "No active session.", user: null })
    }

    const user = await userModel.findById(req.user.id)

    if (!user) {
        clearAuthCookie(res)
        return res.status(200).json({ message: "No active session.", user: null })
    }

    res.status(200).json({
        message: "User details fetched successfully",
        user: {
            id: user._id,
            username: user.username,
            email: user.email
        }
    })

}



module.exports = {
    registerUserController,
    loginUserController,
    googleLoginController,
    getGoogleOtpPendingController,
    resendGoogleOtpController,
    verifyGoogleOtpController,
    cancelGoogleOtpController,
    createMockInterviewTokenController,
    logoutUserController,
    getMeController
}