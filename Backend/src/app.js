const express = require("express")
const cookieParser = require("cookie-parser")
const cors = require("cors")


const app = express()
app.set("trust proxy", 1)

const getAllowedOrigins = () => {
    const raw = [process.env.FRONTEND_URL, process.env.ALLOWED_ORIGINS]
        .filter(Boolean)
        .join(",")

    return raw
        .split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter(Boolean)
}

const isAllowedOrigin = (origin) => {
    if (!origin) return true

    const normalized = origin.replace(/\/+$/, "")
    if (/^(http|https):\/\/(localhost|127\.0\.0\.1):\d+$/.test(normalized)) {
        return true
    }

    return getAllowedOrigins().includes(normalized)
}

app.use(express.json())
app.use(cookieParser())
app.use(cors({
    origin: (origin, callback) => {
        if (isAllowedOrigin(origin)) {
            callback(null, true)
            return
        }

        callback(new Error("Not allowed by CORS"))
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
}))

/* require all the routes here */
const authRouter = require("./routes/auth.routes")
const interviewRouter = require("./routes/interview.routes")


/* using all the routes here */
app.use("/api/auth", authRouter)
app.use("/api/interview", interviewRouter)



module.exports = app