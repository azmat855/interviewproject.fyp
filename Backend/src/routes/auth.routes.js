const { Router } = require('express')
const authController = require("../controllers/auth.controller")
const authMiddleware = require("../middlewares/auth.middleware")

const authRouter = Router()

/**
 * @route POST /api/auth/register
 * @description Register a new user
 * @access Public
 */
authRouter.post("/register", authController.registerUserController)


/**
 * @route POST /api/auth/login
 * @description login user with email and password
 * @access Public
 */
authRouter.post("/login", authController.loginUserController)

authRouter.post("/google", authController.googleLoginController)
authRouter.get("/google/pending", authController.getGoogleOtpPendingController)
authRouter.post("/google/resend", authController.resendGoogleOtpController)
authRouter.post("/google/verify", authController.verifyGoogleOtpController)
authRouter.post("/google/cancel", authController.cancelGoogleOtpController)
authRouter.post("/socket-token", authMiddleware.authUser, authController.createMockInterviewTokenController)


/**
 * @route GET /api/auth/logout
 * @description clear token from user cookie and add the token in blacklist
 * @access public
 */
authRouter.get("/logout", authController.logoutUserController)


/**
 * @route GET /api/auth/get-me
 * @description get the current logged in user details
 * @access private
 */
authRouter.get("/get-me", authMiddleware.authUserIfPresent, authController.getMeController)


module.exports = authRouter