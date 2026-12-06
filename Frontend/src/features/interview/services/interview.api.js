import axios from "axios";
import { validateResumeFile } from "./resume.validation"

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:3001"

const api = axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
})


/**
 * @description Service to generate interview report based on user self description, resume and job description.
 */
export const generateInterviewReport = async ({ jobDescription, selfDescription, resumeFile }) => {
    validateResumeFile(resumeFile)

    if (!selfDescription?.trim() && !resumeFile) {
        throw new Error("Please upload a resume PDF or enter a self-description.")
    }

    const formData = new FormData()
    formData.append("jobDescription", jobDescription)
    formData.append("selfDescription", selfDescription || "")
    if (resumeFile) {
        formData.append("resume", resumeFile)
    }

    const response = await api.post("/api/interview/", formData, {
        headers: {
            "Content-Type": "multipart/form-data"
        }
    })

    return response.data

}


/**
 * @description Service to get interview report by interviewId.
 */
export const getInterviewReportById = async (interviewId) => {
    const response = await api.get(`/api/interview/report/${interviewId}`)

    return response.data
}


/**
 * @description Service to get all interview reports of logged in user.
 */
export const getAllInterviewReports = async () => {
    const response = await api.get("/api/interview/")

    return response.data
}


/**
 * @description Service to generate resume pdf based on user self description, resume content and job description.
 */
export const generateResumePdf = async ({ interviewReportId }) => {
    try {
        const response = await api.post(`/api/interview/resume/pdf/${interviewReportId}`, null, {
            responseType: "blob"
        })

        return response.data
    } catch (error) {
        let responseData = error.response?.data
        if (responseData instanceof Blob) {
            try {
                responseData = JSON.parse(await responseData.text())
            } catch {
                responseData = null
            }
        }
        throw new Error(responseData?.message || error.message || "Resume PDF generation failed.")
    }
}

export const createMockInterviewSocketToken = async () => {
    const response = await api.post("/api/auth/socket-token")
    return response.data
}