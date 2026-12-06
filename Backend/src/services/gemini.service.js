const { GoogleGenAI } = require("@google/genai")

const GEMINI_TIMEOUT_MS = 15000
const MAX_ATTEMPTS = 3
const BASE_RETRY_DELAY_MS = 300

const ai = new GoogleGenAI({
    apiKey: process.env.GOOGLE_GENAI_API_KEY,
    timeout: GEMINI_TIMEOUT_MS,
    maxRetries: 0
})

function createTimeoutError(timeoutMs) {
    const error = new Error(`Gemini request timed out after ${timeoutMs} ms.`)
    error.code = "GEMINI_TIMEOUT"
    return error
}

function getHttpStatus(error) {
    if (Number.isFinite(error?.status)) return error.status
    if (Number.isFinite(error?.statusCode)) return error.statusCode

    try {
        const body = JSON.parse(error?.message || "")
        return body?.error?.code
    } catch {
        return undefined
    }
}

function isQuotaExhaustionError(error) {
    return getHttpStatus(error) === 429 || /RESOURCE_EXHAUSTED|quota exceeded/i.test(String(error?.message || ""))
}

function isRetryableGeminiError(error) {
    const status = getHttpStatus(error)
    if (status === 429 && isQuotaExhaustionError(error)) return false
    if (status === 408 || status === 429 || (status >= 500 && status <= 599)) return true

    const code = `${error?.code || ""} ${error?.cause?.code || ""}`
    const message = String(error?.message || "")
    return error?.name === "APIConnectionError" ||
        error?.name === "APIConnectionTimeoutError" ||
        /ECONNRESET|ECONNREFUSED|EAI_AGAIN|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|fetch failed|network error/i.test(`${code} ${message}`)
}

function waitForRetry(delayMs, signal, timeoutMs) {
    return new Promise((resolve, reject) => {
        if (signal.aborted) {
            reject(createTimeoutError(timeoutMs))
            return
        }

        const onAbort = () => {
            clearTimeout(timer)
            reject(createTimeoutError(timeoutMs))
        }
        const timer = setTimeout(() => {
            signal.removeEventListener("abort", onAbort)
            resolve()
        }, delayMs)

        signal.addEventListener("abort", onAbort, { once: true })
    })
}

async function retryGeminiRequest(operation, {
    timeoutMs = GEMINI_TIMEOUT_MS,
    maxAttempts = MAX_ATTEMPTS,
    baseDelayMs = BASE_RETRY_DELAY_MS
} = {}) {
    const controller = new AbortController()
    const deadline = Date.now() + timeoutMs
    const timeout = setTimeout(() => controller.abort(), timeoutMs)

    try {
        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
            const remainingMs = deadline - Date.now()
            if (remainingMs <= 0 || controller.signal.aborted) throw createTimeoutError(timeoutMs)

            try {
                return await operation(controller.signal, remainingMs)
            } catch (error) {
                if (controller.signal.aborted || Date.now() >= deadline) throw createTimeoutError(timeoutMs)
                if (!isRetryableGeminiError(error) || attempt === maxAttempts) throw error

                const backoffMs = Math.min(baseDelayMs * (2 ** (attempt - 1)), deadline - Date.now())
                await waitForRetry(backoffMs, controller.signal, timeoutMs)
            }
        }
    } finally {
        clearTimeout(timeout)
    }
}

async function generateGeminiContent(request) {
    return retryGeminiRequest((abortSignal, remainingMs) => ai.models.generateContent({
        ...request,
        config: {
            ...request.config,
            abortSignal,
            httpOptions: {
                ...request.config?.httpOptions,
                timeout: remainingMs,
                retryOptions: { attempts: 1 }
            }
        }
    }))
}

module.exports = {
    generateGeminiContent,
    retryGeminiRequest,
    isRetryableGeminiError,
    isQuotaExhaustionError,
    GEMINI_TIMEOUT_MS,
    MAX_ATTEMPTS
}