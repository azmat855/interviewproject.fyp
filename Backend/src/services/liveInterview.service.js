const { GoogleGenAI } = require("@google/genai")
const { z } = require("zod")
const { zodToJsonSchema } = require("zod-to-json-schema")
const interviewReportModel = require("../models/interviewReport.model")

const ai = new GoogleGenAI({
    apiKey: process.env.GOOGLE_GENAI_API_KEY
})

// Configurable threshold limits for question counts
const QUESTION_LIMITS = [
    { minWords: 330, questions: 15 },
    { minWords: 240, questions: 13 },
    { minWords: 200, questions: 10 },
    { minWords: 150, questions: 9 },
    { minWords: 80,  questions: 7 }
]
const DEFAULT_QUESTION_COUNT = 5
const MAX_GENERATION_ATTEMPTS = 3

function getGeminiErrorMessage(error) {
    let providerError = error
    const rawMessage = error?.message

    if (typeof rawMessage === "string") {
        try {
            providerError = JSON.parse(rawMessage)?.error || error
        } catch {
            providerError = error
        }
    }

    const details = String(providerError?.message || rawMessage || error)
    const errorCode = String(providerError?.code || error?.code || "")
    const errorStatus = String(providerError?.status || error?.status || "")
    const errorSummary = `${errorCode} ${errorStatus} ${details}`

    if (/429|RESOURCE_EXHAUSTED|quota/i.test(errorSummary)) {
        return "The AI service has reached its request limit. Please wait before retrying."
    }

    if (/404|NOT_FOUND|model.*(not found|unavailable)/i.test(errorSummary)) {
        return "The configured Gemini model is unavailable. Please check GEMINI_MODEL setting."
    }

    if (/401|403|UNAUTHENTICATED|PERMISSION_DENIED|API_KEY_INVALID/i.test(errorSummary)) {
        return "Gemini API authentication failed. Check GOOGLE_GENAI_API_KEY settings."
    }

    const safeDetails = details
        .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[redacted]")
        .replace(/https?:\/\/\S+/g, "[link]")
        .slice(0, 240)

    return safeDetails
        ? `Gemini request failed: ${safeDetails}`
        : "The AI service could not complete that request. Please try again shortly."
}

// Schemas for Question & Feedback
const questionSchema = z.object({
    question: z.string().min(10).max(240),
    category: z.enum(["Technical", "Behavioral", "System Design", "Problem Solving"]).optional().default("Technical")
})
const questionJsonSchema = zodToJsonSchema(questionSchema, { target: "openApi3" })

const feedbackSchema = z.object({
    matchScore: z.number().int().min(0).max(100),
    summary: z.string().nonempty(),
    strengths: z.array(z.string()).min(1),
    areasForImprovement: z.array(z.string()).min(1)
})
const rawJsonSchema = zodToJsonSchema(feedbackSchema, { target: "openApi3" })

// Text normalization & similarity check to detect duplicate questions
function normalizeText(text = "") {
    return text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
}

function isDuplicateQuestion(candidate, previousQuestions) {
    const normCandidate = normalizeText(candidate)
    if (!normCandidate) return true

    const candidateWords = new Set(normCandidate.split(" "))

    for (const prev of previousQuestions) {
        const normPrev = normalizeText(prev)
        if (!normPrev) continue

        if (normCandidate === normPrev) return true

        const prevWords = new Set(normPrev.split(" "))
        const intersection = [...candidateWords].filter(word => prevWords.has(word)).length
        const union = new Set([...candidateWords, ...prevWords]).size
        const similarity = union ? intersection / union : 0

        // Reject if Jaccard similarity is 75% or higher
        if (similarity >= 0.75) return true
    }
    return false
}

class ProductionInterviewSession {
    constructor(socket, reportData) {
        this.socket = socket
        this.reportData = reportData
        this.transcriptHistory = []
        this.questionsAsked = []
        this.questionCount = 0
        this.isProcessing = false
        this.maxQuestions = this.calculateQuestionsFromJD(reportData?.jobDescription)
    }

    calculateQuestionsFromJD(jobDescription) {
        if (!jobDescription || typeof jobDescription !== 'string') return DEFAULT_QUESTION_COUNT
        const wordCount = jobDescription.trim().split(/\s+/).length

        for (const limit of QUESTION_LIMITS) {
            if (wordCount > limit.minWords) return limit.questions
        }
        return DEFAULT_QUESTION_COUNT
    }

    async init() {
        await this.generateAndAskNextQuestion()
    }

    async generateAndAskNextQuestion() {
        if (this.isProcessing || this.questionCount >= this.maxQuestions) return

        this.isProcessing = true
        this.questionCount += 1

        try {
            const title = this.reportData?.title || "Target Role"
            const jobDescription = this.reportData?.jobDescription || "Not specified"
            const previousQuestionsText = this.questionsAsked
                .map((q, idx) => `${idx + 1}. ${q}`)
                .join("\n") || "No previous questions."

            const recentHistory = this.transcriptHistory.slice(-10).join("\n")
            const systemInstruction = `You are a friendly technical interviewer conducting a realistic mock interview.
Ask ONE short, clear, easy-to-understand question at a time in strict JSON format.
Keep questions concise (1-2 sentences, under 30 words), use simple plain English, and focus on one practical concept or light scenario per question. Avoid multi-part questions or overly complex jargon.`

            let acceptedQuestion = null

            // Retry loop up to MAX_GENERATION_ATTEMPTS if AI generates a duplicate
            for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
                const prompt = `Job Title: ${title}
Job Description:
${jobDescription}
Question Number: ${this.questionCount} of ${this.maxQuestions}

Previous questions already asked (DO NOT repeat or paraphrase these concepts/topics):
${previousQuestionsText}

Recent transcript history:
${recentHistory || "Interview started."}
Candidate Resume Summary: ${this.reportData?.resume || "Provided in job description"}

Question Guidelines:
- Ask ONE new interview question directly relevant to the job description.
- Keep it short and easy to follow (1-2 sentences, around 15-30 words).
- If using a scenario, keep it simple, practical, and everyday—avoid multi-part questions or heavy jargon.
- Focus on a completely different core concept from previous questions.`

                const response = await ai.models.generateContent({
                    model: "gemini-3-flash-preview",
                    contents: prompt,
                    config: {
                        systemInstruction,
                        temperature: 0.6,
                        responseMimeType: "application/json",
                        responseSchema: questionJsonSchema
                    }
                })

                if (!response?.text) continue

                const rawParsed = JSON.parse(response.text)
                const validation = questionSchema.safeParse(rawParsed)

                if (!validation.success) continue

                const generatedQuestion = validation.data.question.trim()

                if (!isDuplicateQuestion(generatedQuestion, this.questionsAsked)) {
                    acceptedQuestion = generatedQuestion
                    break
                } else {
                    console.warn(`[Session ${this.reportData?._id}] Duplicate question detected on attempt ${attempt + 1}, retrying...`)
                }
            }

            if (!acceptedQuestion) {
                throw new Error("AI repeatedly generated similar questions. Please retry.")
            }

            this.questionsAsked.push(acceptedQuestion)
            this.transcriptHistory.push(`AI: ${acceptedQuestion}`)

            this.socket.emit("text-response", {
                text: acceptedQuestion,
                questionNumber: this.questionCount,
                totalQuestions: this.maxQuestions
            })

        } catch (error) {
            console.error(`[Session ${this.reportData?._id}] Gemini API Failure:`, error?.message || error)
            this.questionCount -= 1
            this.socket.emit("session-error", {
                message: getGeminiErrorMessage(error),
                error: error?.message || "Gemini API Error"
            })
        } finally {
            this.isProcessing = false
        }
    }

    async sendTextMessage(text) {
        const answer = text?.trim()
        if (!answer || this.isProcessing) return

        this.transcriptHistory.push(`Candidate: ${answer}`)
        await this.generateAndAskNextQuestion()
    }

    async generateFinalFeedback() {
        const transcript = this.transcriptHistory.join("\n")

        if (!transcript.trim()) {
            throw new Error("Cannot generate feedback for an empty transcript.")
        }

        const roleTitle = this.reportData?.title || 'Target Role'
        const jobDesc = this.reportData?.jobDescription || 'Not specified'

        const systemInstruction = `You are a Principal Software Architect evaluating a candidate's mock interview performance.
Analyze the transcript rigorously against the Job Description and return a structured JSON evaluation.`

        const prompt = `Job Title: ${roleTitle}
Job Description: ${jobDesc}

Interview Transcript:
${transcript}`

        let feedback

        try {
            const response = await ai.models.generateContent({
                model: "gemini-3-flash-preview",
                contents: prompt,
                config: {
                    systemInstruction: systemInstruction,
                    responseMimeType: "application/json",
                    responseSchema: rawJsonSchema
                }
            })

            const rawJson = JSON.parse(response.text)
            const parsedFeedback = feedbackSchema.safeParse(rawJson)

            if (!parsedFeedback.success) {
                throw new Error(`Zod Schema Validation Error: ${JSON.stringify(parsedFeedback.error.format())}`)
            }

            feedback = parsedFeedback.data

        } catch (error) {
            console.error(`[Session ${this.reportData?._id}] Final Feedback Generation Error:`, error?.message || error)
            throw new Error(getGeminiErrorMessage(error))
        }

        const updatedReport = await interviewReportModel.findByIdAndUpdate(
            this.reportData?._id,
            {
                $set: {
                    status: "Completed",
                    transcript: this.transcriptHistory,
                    summary: feedback.summary,
                    strengths: feedback.strengths,
                    areasForImprovement: feedback.areasForImprovement,
                    interviewScore: feedback.matchScore
                }
            },
            { returnDocument: "after", runValidators: true }
        )

        if (!updatedReport) {
            throw new Error("Interview report not found; feedback could not be saved.")
        }

        return feedback
    }
}

module.exports = ProductionInterviewSession