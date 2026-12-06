const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const interviewReportModel = require("../models/interviewReport.model");
const {
    generateMockInterviewFeedback,
    generateMockInterviewQuestion
} = require("../services/ai.service");

const MAX_ANSWER_LENGTH = 8000;
const MAX_GENERATION_ATTEMPTS = 3;
const sessions = new Map();

function getDynamicQuestionCount(jobDescription = "") {
    const wordCount = jobDescription.trim().split(/\s+/).filter(Boolean).length;

    if (wordCount >= 330) return 15;
    if (wordCount >= 240) return 13;
    if (wordCount >= 200) return 12;
    if (wordCount >= 140) return 10;
    if (wordCount >= 90) return 8;
    if (wordCount >= 80) return 7;

    return 6;
}

function emitSessionError(socket, message, { canRetry = false } = {}) {
    socket.emit("session-error", { message, canRetry });
}

function normalizeQuestion(question = "") {
    return question
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
}

// Exact aur near-duplicate questions detect karein.
function isDuplicateQuestion(candidate, previousQuestions) {
    const normalizedCandidate = normalizeQuestion(candidate);

    if (!normalizedCandidate) return true;

    const candidateWords = new Set(normalizedCandidate.split(" "));

    for (const previous of previousQuestions) {
        const normalizedPrevious = normalizeQuestion(previous);

        if (!normalizedPrevious) continue;

        if (normalizedCandidate === normalizedPrevious) {
            return true;
        }

        const previousWords = new Set(normalizedPrevious.split(" "));
        const intersection = [...candidateWords].filter(word =>
            previousWords.has(word)
        ).length;

        const union = new Set([...candidateWords, ...previousWords]).size;
        const similarity = union ? intersection / union : 0;

        // Bohat similar wording ko bhi reject karein.
        if (similarity >= 0.82) return true;
    }

    return false;
}

async function sendNextQuestion(socket, session) {
    if (session.generating || session.finishing) return;

    if (session.currentQuestion) {
        // Existing unanswered question ko dobara generate na karein.
        return;
    }

    if (session.questionIndex >= session.totalQuestions) {
        return finishInterview(socket, session);
    }

    session.generating = true;

    try {
        let acceptedQuestion = null;

        for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
            const questionNumber = session.questionIndex + 1;

            const result = await generateMockInterviewQuestion({
                title: session.report.title,
                jobDescription: session.report.jobDescription,
                conversation: session.answers,
                previousQuestions: [...session.questionsAsked],
                questionNumber,
                totalQuestions: session.totalQuestions
            });

            if (!result || typeof result.question !== "string") {
                const error = new Error("AI returned an invalid question.");
                error.code = "AI_INVALID_RESPONSE";
                throw error;
            }

            if (
                !isDuplicateQuestion(
                    result.question,
                    session.questionsAsked
                )
            ) {
                acceptedQuestion = {
                    question: result.question.trim(),
                    category: result.category
                };
                break;
            }

            console.warn(
                `[Mock Interview] Duplicate question rejected. Attempt ${attempt + 1}`
            );
        }

        if (!acceptedQuestion) {
            const error = new Error(
                "AI repeatedly generated a similar question."
            );
            error.code = "AI_DUPLICATE_QUESTION";
            throw error;
        }

        session.currentQuestion = acceptedQuestion;

        // Track immediately, even before the candidate answers.
        session.questionsAsked.push(acceptedQuestion.question);

        socket.emit("text-response", {
            text: acceptedQuestion.question,
            questionNumber: session.questionIndex + 1,
            totalQuestions: session.totalQuestions,
            isFinished: false
        });
    } catch (error) {
        console.error("Question generation failed:", error.message);

        emitSessionError(
            socket,
            error.code === "AI_DUPLICATE_QUESTION"
                ? "AI repeated a previous question. Please retry."
                : "Could not generate a question. Please retry.",
            { canRetry: true }
        );
    } finally {
        session.generating = false;
    }
}

async function finishInterview(socket, session) {
    if (session.finishing) return;

    session.finishing = true;
    socket.emit("generating-feedback");

    try {
        const feedback = await generateMockInterviewFeedback({
            title: session.report.title,
            jobDescription: session.report.jobDescription,
            conversation: session.answers
        });

        if (!feedback) {
            throw new Error("AI feedback was empty.");
        }

        const transcript = session.answers.flatMap(({ question, answer }) => [
            `AI: ${question}`,
            `Candidate: ${answer}`
        ]);
        const savedReport = await interviewReportModel.findOneAndUpdate(
            { _id: session.report._id, user: socket.user.id },
            {
                $set: {
                    status: "Completed",
                    transcript,
                    interviewScore: feedback.matchScore,
                    summary: feedback.summary,
                    strengths: feedback.strengths,
                    areasForImprovement: feedback.areasForImprovement
                }
            },
            { new: true, runValidators: true }
        );

        if (!savedReport) {
            throw new Error("Interview report not found; feedback could not be saved.");
        }

        socket.emit("interview-ended", { feedback });

        sessions.delete(socket.id);
    } catch (error) {
        console.error("Feedback generation failed:", error.message);

        session.finishing = false;

        emitSessionError(
            socket,
            "Interview feedback could not be generated. Please retry.",
            { canRetry: true }
        );
    }
}

function registerInterviewSocket(io) {
    io.use((socket, next) => {
        try {
            const token = socket.handshake.auth?.token;

            if (!token) {
                return next(new Error("Authentication token missing."));
            }

            const identity = jwt.verify(token, process.env.JWT_SECRET);

            if (
                identity.scope !== "mock-interview" ||
                !identity.id
            ) {
                return next(new Error("Invalid interview authorization."));
            }

            socket.user = {
                id: identity.id,
                username: identity.username || "Candidate"
            };

            next();
        } catch (error) {
            next(new Error("Session expired. Please sign in again."));
        }
    });

    io.on("connection", socket => {
        socket.on("start-interview", async ({ interviewReportId } = {}) => {
            try {
                // Prevent duplicate start events on the same socket.
                if (sessions.has(socket.id)) {
                    const existingSession = sessions.get(socket.id);

                    socket.emit("interview-started", {
                        status: "Ready",
                        totalQuestions: existingSession.totalQuestions
                    });

                    if (existingSession.currentQuestion) {
                        socket.emit("text-response", {
                            text: existingSession.currentQuestion.question,
                            questionNumber: existingSession.questionIndex + 1,
                            totalQuestions: existingSession.totalQuestions,
                            isFinished: false
                        });
                    }

                    return;
                }

                if (!mongoose.isValidObjectId(interviewReportId)) {
                    return emitSessionError(
                        socket,
                        "Invalid interview report ID."
                    );
                }

                const report = await interviewReportModel.findOne({
                    _id: interviewReportId,
                    user: socket.user.id
                }).lean();

                if (!report) {
                    return emitSessionError(
                        socket,
                        "Report not found or access denied."
                    );
                }

                if (!report.jobDescription?.trim()) {
                    return emitSessionError(
                        socket,
                        "The job description is missing from this report."
                    );
                }

                const session = {
                    report,
                    questionIndex: 0,
                    totalQuestions: getDynamicQuestionCount(
                        report.jobDescription
                    ),
                    currentQuestion: null,
                    questionsAsked: [],
                    answers: [],
                    generating: false,
                    finishing: false
                };

                // Store before the first asynchronous generation.
                sessions.set(socket.id, session);

                socket.emit("interview-started", {
                    status: "Ready",
                    totalQuestions: session.totalQuestions
                });

                await sendNextQuestion(socket, session);
            } catch (error) {
                console.error("Start interview failed:", error.message);
                emitSessionError(socket, "Could not start the interview.");
            }
        });

        socket.on("text-message", async ({ text } = {}) => {
            const session = sessions.get(socket.id);

            if (!session) {
                return emitSessionError(
                    socket,
                    "No active interview. Please restart."
                );
            }

            if (session.finishing || session.generating) return;

            if (!session.currentQuestion) {
                return emitSessionError(
                    socket,
                    "There is no question waiting for an answer."
                );
            }

            if (
                typeof text !== "string" ||
                !text.trim() ||
                text.length > MAX_ANSWER_LENGTH
            ) {
                return emitSessionError(
                    socket,
                    `Answer must contain 1 to ${MAX_ANSWER_LENGTH} characters.`
                );
            }

            const currentQuestion = session.currentQuestion;

            session.answers.push({
                question: currentQuestion.question,
                category: currentQuestion.category,
                answer: text.trim()
            });

            session.currentQuestion = null;
            session.questionIndex += 1;

            await sendNextQuestion(socket, session);
        });

        socket.on("retry-question", async () => {
            const session = sessions.get(socket.id);

            if (!session) {
                return emitSessionError(socket, "No active interview.");
            }

            if (session.generating || session.finishing) return;

            if (session.currentQuestion) {
                // Retry means redisplay the same question, not count it again.
                socket.emit("text-response", {
                    text: session.currentQuestion.question,
                    questionNumber: session.questionIndex + 1,
                    totalQuestions: session.totalQuestions,
                    isFinished: false
                });
                return;
            }

            await sendNextQuestion(socket, session);
        });

        socket.on("end-interview", async () => {
            const session = sessions.get(socket.id);

            if (!session) {
                return emitSessionError(socket, "No active interview.");
            }

            await finishInterview(socket, session);
        });

        socket.on("disconnect", () => {
            sessions.delete(socket.id);
        });
    });
}

module.exports = registerInterviewSocket;
