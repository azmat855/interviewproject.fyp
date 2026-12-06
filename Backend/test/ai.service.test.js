const assert = require("node:assert/strict")
const { test } = require("node:test")

process.env.GOOGLE_GENAI_API_KEY ||= "unit-test-key"

const geminiService = require("../src/services/gemini.service")
let mockResponse
let mockRequest
geminiService.generateGeminiContent = async (request) => {
    mockRequest = request
    return mockResponse
}

const { generateMockInterviewQuestion } = require("../src/services/ai.service")

const interviewInput = {
    title: "Backend Engineer",
    jobDescription: "Build secure Node.js APIs and maintain reliable services.",
    conversation: [],
    questionNumber: 1,
    totalQuestions: 6
}

test("returns a schema-validated Gemini question", async () => {
    mockResponse = {
        text: JSON.stringify({
            question: "How would you design a rate limiter for a Node.js API?",
            category: "Technical"
        }),
        candidates: [{ finishReason: "STOP" }]
    }

    const question = await generateMockInterviewQuestion(interviewInput)

    assert.deepEqual(question, {
        question: "How would you design a rate limiter for a Node.js API?",
        category: "Technical"
    })
})

test("includes every previously asked question in the Gemini prompt", async () => {
    mockResponse = {
        text: JSON.stringify({
            question: "How would you secure refresh token rotation?",
            category: "Technical"
        }),
        candidates: [{ finishReason: "STOP" }]
    }

    const previousQuestions = ["How would you design a rate limiter for a Node.js API?"]
    const answeredQuestion = "How do you validate API requests?"

    await generateMockInterviewQuestion({
        ...interviewInput,
        conversation: [{ question: answeredQuestion, answer: "Validate inputs with a schema." }],
        previousQuestions
    })

    assert.ok(mockRequest.contents.includes(previousQuestions[0]))
    assert.ok(mockRequest.contents.includes(answeredQuestion))
    assert.match(mockRequest.contents, /same underlying skill, concept, scenario, or expected answer/)
    assert.ok(mockRequest.contents.includes(interviewInput.jobDescription))
})

test("rejects a truncated response with a safe typed error", async () => {
    mockResponse = {
        text: '{"question":"A valid interview question',
        candidates: [{ finishReason: "MAX_TOKENS" }]
    }

    await assert.rejects(
        generateMockInterviewQuestion(interviewInput),
        { code: "AI_INVALID_RESPONSE" }
    )
})

test("rejects malformed and empty response text", async (context) => {
    for (const text of ['{"question":"unfinished', "  ", undefined]) {
        await context.test(`text ${JSON.stringify(text)}`, async () => {
            mockResponse = {
                text,
                candidates: [{ finishReason: "STOP" }]
            }

            await assert.rejects(
                generateMockInterviewQuestion(interviewInput),
                { code: "AI_INVALID_RESPONSE" }
            )
        })
    }
})

test("rejects a category outside the supported enum", async () => {
    mockResponse = {
        text: JSON.stringify({
            question: "How would you design a rate limiter for a Node.js API?",
            category: "System Design"
        }),
        candidates: [{ finishReason: "STOP" }]
    }

    await assert.rejects(
        generateMockInterviewQuestion(interviewInput),
        { code: "AI_INVALID_RESPONSE" }
    )
})