export const MAX_RESUME_SIZE_BYTES = 3 * 1024 * 1024

export function validateResumeFile(file) {
    if (!file) return

    const isPdfName = typeof file.name === "string" && file.name.toLowerCase().endsWith(".pdf")
    const isPdfType = file.type?.toLowerCase() === "application/pdf"

    if (!isPdfName || !isPdfType) {
        throw new Error("Resume must be a PDF file.")
    }

    if (file.size > MAX_RESUME_SIZE_BYTES) {
        throw new Error("Resume PDF must be 3 MB or smaller.")
    }
}