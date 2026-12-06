const assert = require("node:assert/strict")
const { after, beforeEach, test } = require("node:test")

process.env.GOOGLE_GENAI_API_KEY ||= "unit-test-key"

const pdfParsePath = require.resolve("pdf-parse")
const originalPdfParseModule = require.cache[pdfParsePath]
let pdfParseError = null
require.cache[pdfParsePath] = {
    exports: async () => {
        if (pdfParseError) throw pdfParseError
        return { text: "Extracted resume text" }
    }
}

const interviewReportModel = require("../src/models/interviewReport.model")
const aiService = require("../src/services/ai.service")
const multer = require("multer")
const {
    handleResumeUploadError,
    isPdfUpload,
    MAX_RESUME_SIZE_BYTES
} = require("../src/middlewares/file.middleware")

const originalCreate = interviewReportModel.create
const originalGenerateInterviewReport = aiService.generateInterviewReport
const generatedInputs = []
const storedReports = []

aiService.generateInterviewReport = async (input) => {
    generatedInputs.push(input)
    return {
        title: "Backend Engineer",
        matchScore: 80,
        technicalQuestions: [],
        behavioralQuestions: [],
        skillGaps: [],
        preparationPlan: []
    }
}

interviewReportModel.create = async (report) => {
    storedReports.push(report)
    return { ...report, _id: "generated-report-id" }
}

const { generateInterViewReportController } = require("../src/controllers/interview.controller")

after(() => {
    interviewReportModel.create = originalCreate
    aiService.generateInterviewReport = originalGenerateInterviewReport
    if (originalPdfParseModule) {
        require.cache[pdfParsePath] = originalPdfParseModule
    } else {
        delete require.cache[pdfParsePath]
    }
})

beforeEach(() => {
    pdfParseError = null
    generatedInputs.length = 0
    storedReports.length = 0
})

function makeRequest({ body = {}, file } = {}) {
    return {
        body,
        file,
        user: { id: "candidate-id" }
    }
}

function makeResponse() {
    return {
        statusCode: 200,
        body: null,
        status(statusCode) {
            this.statusCode = statusCode
            return this
        },
        json(body) {
            this.body = body
            return this
        }
    }
}

test("accepts a self-description without a resume and omits resume from storage", async () => {
    const response = makeResponse()

    await generateInterViewReportController(makeRequest({
        body: {
            jobDescription: "Backend role",
            selfDescription: "Five years building Node.js APIs."
        }
    }), response)

    assert.equal(response.statusCode, 201)
    assert.equal(generatedInputs[0].resume, "Not provided")
    assert.equal(generatedInputs[0].selfDescription, "Five years building Node.js APIs.")
    assert.equal(storedReports[0].resume, undefined)
    assert.equal(storedReports[0].selfDescription, "Five years building Node.js APIs.")
})

test("accepts a PDF resume without a self-description", async () => {
    const response = makeResponse()

    await generateInterViewReportController(makeRequest({
        body: { jobDescription: "Backend role" },
        file: {
            originalname: "candidate.pdf",
            mimetype: "application/pdf",
            buffer: Buffer.from("%PDF-1.7\nresume")
        }
    }), response)

    assert.equal(response.statusCode, 201)
    assert.equal(generatedInputs[0].resume, "Extracted resume text")
    assert.equal(generatedInputs[0].selfDescription, "Not provided")
    assert.equal(storedReports[0].resume, "Extracted resume text")
    assert.equal(storedReports[0].selfDescription, undefined)
})

test("accepts both a PDF resume and a self-description", async () => {
    const response = makeResponse()

    await generateInterViewReportController(makeRequest({
        body: {
            jobDescription: "Backend role",
            selfDescription: "Experienced API developer."
        },
        file: {
            originalname: "candidate.pdf",
            mimetype: "application/pdf",
            buffer: Buffer.from("%PDF-1.7\nresume")
        }
    }), response)

    assert.equal(response.statusCode, 201)
    assert.equal(generatedInputs[0].resume, "Extracted resume text")
    assert.equal(generatedInputs[0].selfDescription, "Experienced API developer.")
})

test("rejects a request when both profile inputs are empty", async () => {
    const response = makeResponse()

    await generateInterViewReportController(makeRequest({
        body: { jobDescription: "Backend role", selfDescription: "  " }
    }), response)

    assert.equal(response.statusCode, 400)
    assert.match(response.body.message, /resume PDF or enter a self-description/i)
    assert.equal(generatedInputs.length, 0)
    assert.equal(storedReports.length, 0)
})

test("rejects a file that does not contain a PDF signature", async () => {
    const response = makeResponse()

    await generateInterViewReportController(makeRequest({
        body: { jobDescription: "Backend role" },
        file: {
            originalname: "candidate.pdf",
            mimetype: "application/pdf",
            buffer: Buffer.from("not a PDF")
        }
    }), response)

    assert.equal(response.statusCode, 400)
    assert.match(response.body.message, /not a valid PDF/i)
    assert.equal(generatedInputs.length, 0)
})

test("requires a job description before generating a report", async () => {
    const response = makeResponse()

    await generateInterViewReportController(makeRequest({
        body: { selfDescription: "Experienced API developer." }
    }), response)

    assert.equal(response.statusCode, 400)
    assert.match(response.body.message, /job description is required/i)
})

test("accepts only PDF metadata and keeps the 3 MB limit", () => {
    assert.equal(MAX_RESUME_SIZE_BYTES, 3 * 1024 * 1024)
    assert.equal(isPdfUpload({ originalname: "resume.pdf", mimetype: "application/pdf" }), true)
    assert.equal(isPdfUpload({ originalname: "resume.docx", mimetype: "application/pdf" }), false)
    assert.equal(isPdfUpload({ originalname: "resume.pdf", mimetype: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), false)
})

test("returns clear upload errors for oversized and unexpected files", () => {
    const makeUploadResponse = () => ({
        statusCode: 200,
        body: null,
        status(statusCode) {
            this.statusCode = statusCode
            return this
        },
        json(body) {
            this.body = body
            return this
        }
    })

    const oversizedResponse = makeUploadResponse()
    handleResumeUploadError(new multer.MulterError("LIMIT_FILE_SIZE"), oversizedResponse)
    assert.equal(oversizedResponse.statusCode, 413)
    assert.match(oversizedResponse.body.message, /3 MB or smaller/i)

    const unexpectedFileResponse = makeUploadResponse()
    handleResumeUploadError(new multer.MulterError("LIMIT_UNEXPECTED_FILE"), unexpectedFileResponse)
    assert.equal(unexpectedFileResponse.statusCode, 400)
    assert.match(unexpectedFileResponse.body.message, /one resume PDF/i)
})

test("the report model does not require resume text", () => {
    const report = new interviewReportModel({
        title: "Backend Engineer",
        jobDescription: "Build APIs"
    })

    assert.equal(report.validateSync(), undefined)
})

test("returns a clear validation message when the uploaded PDF cannot be parsed", async () => {
    pdfParseError = new Error("Invalid PDF structure")
    const response = makeResponse()

    await generateInterViewReportController(makeRequest({
        body: { jobDescription: "Backend role" },
        file: {
            originalname: "candidate.pdf",
            mimetype: "application/pdf",
            buffer: Buffer.from("%PDF-1.7\ninvalid document")
        }
    }), response)

    assert.equal(response.statusCode, 400)
    assert.match(response.body.message, /valid, text-based PDF/i)
    assert.equal(generatedInputs.length, 0)
})