const assert = require("node:assert/strict")
const { after, test } = require("node:test")
const jwt = require("jsonwebtoken")

process.env.JWT_SECRET ||= "unit-test-jwt-secret"
process.env.GOOGLE_GENAI_API_KEY ||= "unit-test-key"

const interviewReportModel = require("../src/models/interviewReport.model")
const aiService = require("../src/services/ai.service")
const originalFindOne = interviewReportModel.findOne
const originalFindOneAndUpdate = interviewReportModel.findOneAndUpdate
const originalGenerateQuestion = aiService.generateMockInterviewQuestion
const originalGenerateFeedback = aiService.generateMockInterviewFeedback

const reportId = "64b64c1d9a2c3e4f5a6b7c8d"
const userId = "64b64c1d9a2c3e4f5a6b7c8e"
const report = {
    _id: reportId,
    user: userId,
    title: "Backend Engineer",
    jobDescription: "Build Node.js APIs."
}
const feedback = {
    matchScore: 88,
    summary: "Clear and technically sound answers.",
    strengths: ["Structured reasoning"],
    areasForImprovement: ["Add more implementation detail"]
}

let questionCount = 0
let updateQuery
let updateDocument
let completionWasEmittedAfterSave = false
let reportWasSaved = false

interviewReportModel.findOne = (query) => ({
    lean: async () => {
        assert.deepEqual(query, { _id: reportId, user: userId })
        return report
    }
})

interviewReportModel.findOneAndUpdate = async (query, update, options) => {
    updateQuery = query
    updateDocument = update
    assert.deepEqual(options, { new: true, runValidators: true })
    reportWasSaved = true
    return { ...report, ...update.$set }
}

aiService.generateMockInterviewQuestion = async () => ({
    question: `Question ${++questionCount}`,
    category: "Technical"
})
aiService.generateMockInterviewFeedback = async () => feedback

const registerInterviewSocket = require("../src/sockets/interview.socket")

after(() => {
    interviewReportModel.findOne = originalFindOne
    interviewReportModel.findOneAndUpdate = originalFindOneAndUpdate
    aiService.generateMockInterviewQuestion = originalGenerateQuestion
    aiService.generateMockInterviewFeedback = originalGenerateFeedback
})

test("persists the owner-scoped transcript and feedback before completing the socket session", async () => {
    const middleware = []
    let connectionHandler
    const io = {
        use(handler) {
            middleware.push(handler)
        },
        on(event, handler) {
            if (event === "connection") connectionHandler = handler
        }
    }
    const handlers = new Map()
    const emitted = []
    const socket = {
        id: "test-socket",
        handshake: {
            auth: {
                token: jwt.sign({ id: userId, scope: "mock-interview" }, process.env.JWT_SECRET)
            }
        },
        on(event, handler) {
            handlers.set(event, handler)
        },
        emit(event, payload) {
            if (event === "interview-ended") {
                completionWasEmittedAfterSave = reportWasSaved
            }
            emitted.push({ event, payload })
        }
    }

    registerInterviewSocket(io)
    await new Promise((resolve, reject) => {
        middleware[0](socket, (error) => error ? reject(error) : resolve())
    })
    connectionHandler(socket)

    await handlers.get("start-interview")({ interviewReportId: reportId })
    await handlers.get("text-message")({ text: "I would validate the request with a schema." })
    await handlers.get("end-interview")()

    assert.deepEqual(updateQuery, { _id: reportId, user: userId })
    assert.deepEqual(updateDocument.$set, {
        status: "Completed",
        transcript: [
            "AI: Question 1",
            "Candidate: I would validate the request with a schema."
        ],
        interviewScore: feedback.matchScore,
        summary: feedback.summary,
        strengths: feedback.strengths,
        areasForImprovement: feedback.areasForImprovement
    })
    assert.equal(completionWasEmittedAfterSave, true)
    assert.deepEqual(emitted.find(({ event }) => event === "interview-ended")?.payload, { feedback })
})