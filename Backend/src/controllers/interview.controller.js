const pdfParseModule = require("pdf-parse")
const { generateInterviewReport, generateResumePdf } = require("../services/ai.service")
const interviewReportModel = require("../models/interviewReport.model")

async function generateInterViewReportController(req, res) {
    try {
        const selfDescription = typeof req.body?.selfDescription === "string"
            ? req.body.selfDescription.trim()
            : ""
        const jobDescription = typeof req.body?.jobDescription === "string"
            ? req.body.jobDescription.trim()
            : ""

        if (!jobDescription) {
            return res.status(400).json({ message: "Job description is required." })
        }

        if (!req.file && !selfDescription) {
            return res.status(400).json({
                message: "Please upload a resume PDF or enter a self-description."
            })
        }

        let resumeText = ""
        if (req.file) {
            if (!Buffer.isBuffer(req.file.buffer) || !req.file.buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
                return res.status(400).json({ message: "The uploaded file is not a valid PDF." })
            }

            try {
                if (typeof pdfParseModule === "function") {
                    const data = await pdfParseModule(req.file.buffer)
                    resumeText = data.text || ""
                } else if (pdfParseModule.PDFParse) {
                    const parser = new pdfParseModule.PDFParse(new Uint8Array(req.file.buffer))
                    const result = await parser.getText()
                    resumeText = result.text || ""
                } else if (typeof pdfParseModule.default === "function") {
                    const data = await pdfParseModule.default(req.file.buffer)
                    resumeText = data.text || ""
                } else {
                    throw new Error("Unable to resolve pdf-parse module format.")
                }
            } catch {
                return res.status(400).json({
                    message: "Unable to read the resume PDF. Please upload a valid, text-based PDF or use a self-description."
                })
            }
        }

        if (!resumeText.trim() && !selfDescription) {
            return res.status(400).json({
                message: "We couldn't read text from the PDF. Please use a text-based PDF or add a self-description."
            })
        }

        const interViewReportByAi = await generateInterviewReport({
            resume: resumeText || "Not provided",
            selfDescription: selfDescription || "Not provided",
            jobDescription
        })

        const interviewReport = await interviewReportModel.create({
            user: req.user.id,
            resume: resumeText || undefined,
            selfDescription: selfDescription || undefined,
            jobDescription,
            ...interViewReportByAi
        })

        return res.status(201).json({
            message: "Interview report generated successfully.",
            interviewReport
        })

    } catch (error) {
        console.error("Error generating interview report:", error)
        return res.status(500).json({
            message: "Internal server error while generating interview report.",
            error: error.message
        })
    }
}

async function getInterviewReportByIdController(req, res) {
    try {
        const { interviewId } = req.params
        const interviewReport = await interviewReportModel.findOne({ _id: interviewId, user: req.user.id })

        if (!interviewReport) {
            return res.status(404).json({ message: "Interview report not found." })
        }

        return res.status(200).json({
            message: "Interview report fetched successfully.",
            interviewReport
        })
    } catch (error) {
        return res.status(500).json({ message: "Server error", error: error.message })
    }
}

async function getAllInterviewReportsController(req, res) {
    try {
        const interviewReports = await interviewReportModel
            .find({ user: req.user.id })
            .sort({ createdAt: -1 })
            .select("title matchScore createdAt updatedAt")

        return res.status(200).json({
            message: "Interview reports fetched successfully.",
            interviewReports
        })
    } catch (error) {
        return res.status(500).json({ message: "Server error", error: error.message })
    }
}

async function generateResumePdfController(req, res) {
    try {
        const { interviewReportId } = req.params
        const interviewReport = await interviewReportModel.findOne({ _id: interviewReportId, user: req.user.id })

        if (!interviewReport) {
            return res.status(404).json({ message: "Interview report not found." })
        }

        const { resume, jobDescription, selfDescription } = interviewReport
        const pdfBuffer = await generateResumePdf({ resume, jobDescription, selfDescription })

        res.set({
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename=resume_${interviewReportId}.pdf`
        })

        return res.send(pdfBuffer)
    } catch (error) {
        const quotaExceeded = Number(error.status) === 429 || /RESOURCE_EXHAUSTED|quota exceeded/i.test(error.message || "")
        const message = quotaExceeded
            ? "Resume PDF generation is temporarily unavailable because the Gemini API quota has been reached. Wait for the quota reset or update the API billing/quota."
            : "PDF generation failed. Please try again later."

        console.error("Resume PDF generation failed:", quotaExceeded ? "Gemini API quota exceeded." : error.message)
        return res.status(quotaExceeded ? 429 : 500).json({ message })
    }
}

module.exports = {
    generateInterViewReportController,
    getInterviewReportByIdController,
    getAllInterviewReportsController,
    generateResumePdfController
}