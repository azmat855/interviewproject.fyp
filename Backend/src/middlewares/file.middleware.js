const multer = require("multer")
const path = require("path")

const MAX_RESUME_SIZE_BYTES = 3 * 1024 * 1024

function isPdfUpload(file) {
    return typeof file?.originalname === "string" &&
        path.extname(file.originalname).toLowerCase() === ".pdf" &&
        typeof file.mimetype === "string" &&
        file.mimetype.toLowerCase() === "application/pdf"
}

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: MAX_RESUME_SIZE_BYTES
    },
    fileFilter: (req, file, callback) => {
        if (!isPdfUpload(file)) {
            return callback(new Error("Resume must be a PDF file."))
        }

        return callback(null, true)
    }
})

function handleResumeUploadError(error, res) {
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ message: "Resume PDF must be 3 MB or smaller." })
    }

    if (error instanceof multer.MulterError && error.code === "LIMIT_UNEXPECTED_FILE") {
        return res.status(400).json({ message: "Upload no more than one resume PDF." })
    }

    return res.status(400).json({ message: error.message || "Resume upload failed." })
}

function uploadResume(req, res, next) {
    upload.single("resume")(req, res, (error) => {
        if (error) return handleResumeUploadError(error, res)
        return next()
    })
}

module.exports = {
    uploadResume,
    isPdfUpload,
    handleResumeUploadError,
    MAX_RESUME_SIZE_BYTES
}