import { getAllInterviewReports, generateInterviewReport, getInterviewReportById, generateResumePdf } from "../services/interview.api"
import { useContext, useEffect, useEffectEvent, useState } from "react"
import { InterviewContext } from "../interview.context"
import { useParams } from "react-router"


export const useInterview = () => {

    const context = useContext(InterviewContext)
    const { interviewId } = useParams()
    const [error, setError] = useState("")

    if (!context) {
        throw new Error("useInterview must be used within an InterviewProvider")
    }

    const { loading, setLoading, report, setReport, reports, setReports } = context

    const generateReport = async ({ jobDescription, selfDescription, resumeFile }) => {
        setLoading(true)
        setError("")
        try {
            const response = await generateInterviewReport({ jobDescription, selfDescription, resumeFile })
            if (!response?.interviewReport) throw new Error("The server did not return an interview report.")
            setReport(response.interviewReport)
            return response.interviewReport
        } catch (error) {
            setError(error.response?.data?.message || error.message || "Could not generate the interview report.")
            throw error
        } finally {
            setLoading(false)
        }
    }

    const getReportById = async (interviewId) => {
        setLoading(true)
        setReport(null)
        setError("")
        try {
            const response = await getInterviewReportById(interviewId)
            if (!response?.interviewReport) throw new Error("The interview report was not found.")
            setReport(response.interviewReport)
            return response.interviewReport
        } catch (error) {
            setReport(null)
            setError(error.response?.data?.message || error.message || "Could not load the interview report.")
            return null
        } finally {
            setLoading(false)
        }
    }

    const getReports = async () => {
        setLoading(true)
        setError("")
        try {
            const response = await getAllInterviewReports()
            const nextReports = response?.interviewReports || []
            setReports(nextReports)
            return nextReports
        } catch (error) {
            setReports([])
            setError(error.response?.data?.message || error.message || "Could not load interview reports.")
            return []
        } finally {
            setLoading(false)
        }
    }

    const getResumePdf = async (interviewReportId) => {
        const response = await generateResumePdf({ interviewReportId })
        const pdfBlob = response instanceof Blob
            ? response
            : new Blob([response], { type: "application/pdf" })
        if (!pdfBlob.size) throw new Error("The generated resume PDF is empty.")

        const url = window.URL.createObjectURL(pdfBlob)
        const link = document.createElement("a")
        link.href = url
        link.setAttribute("download", `resume_${interviewReportId}.pdf`)
        document.body.appendChild(link)
        link.click()
        link.remove()
        window.setTimeout(() => window.URL.revokeObjectURL(url), 1000)
    }

    const updateReportFromMockFeedback = (feedback) => {
        if (!feedback) return

        const normalizedScore = Math.max(0, Math.min(100, Number(feedback.matchScore ?? feedback.score ?? 0)))

        setReport((current) => current ? {
            ...current,
            matchScore: current.matchScore,
            interviewScore: Number.isFinite(normalizedScore) ? normalizedScore : 0,
            summary: feedback.summary ?? current.summary,
            strengths: feedback.strengths ?? current.strengths,
            areasForImprovement: feedback.areasForImprovement ?? current.areasForImprovement,
            status: "Completed",
        } : current)

        setReports((currentReports) => currentReports.map((item) =>
            String(item._id) === String(interviewId)
                ? { ...item, interviewScore: Number.isFinite(normalizedScore) ? normalizedScore : 0, status: "Completed" }
                : item
        ))
    }

    const loadCurrentInterview = useEffectEvent((currentInterviewId) => {
        if (currentInterviewId) {
            getReportById(currentInterviewId)
        } else {
            getReports()
        }
    })

    useEffect(() => {
        const timer = window.setTimeout(() => loadCurrentInterview(interviewId), 0)
        return () => window.clearTimeout(timer)
    }, [ interviewId ])

    return { loading, report, reports, error, clearError: () => setError(""), generateReport, getReportById, getReports, getResumePdf, updateReportFromMockFeedback }

}