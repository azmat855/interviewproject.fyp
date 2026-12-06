import React, { useState, useRef } from 'react'
import "../style/home.scss"
import { useInterview } from '../hooks/useInterview.js'
import { useNavigate } from 'react-router'
import { useAuth } from '../../auth/hooks/useAuth.js'
import { ClipboardList, UserRound } from 'lucide-react'
import ErrorNotice from "../../../components/ErrorNotice"
import EmptyState from "../../../components/EmptyState"
import LoadingSpinner from "../components/LoadingSpinner"
import { validateResumeFile } from "../services/resume.validation"

const Home = () => {

    const { loading, generateReport, reports, error: reportError, clearError } = useInterview()
    const { user, handleLogout } = useAuth()
    const [ jobDescription, setJobDescription ] = useState("")
    const [ selfDescription, setSelfDescription ] = useState("")
    const [ errorMessage, setErrorMessage ] = useState("")
    const [ loggingOut, setLoggingOut ] = useState(false)
    const [ selectedResumeFile, setSelectedResumeFile ] = useState(null)
    const resumeInputRef = useRef()

    const navigate = useNavigate()

    const handleGenerateReport = async () => {
        const resumeFile = selectedResumeFile
        const trimmedJobDescription = jobDescription.trim()
        const trimmedSelfDescription = selfDescription.trim()

        if (!trimmedJobDescription) {
            setErrorMessage("Please paste the job description before generating the interview plan.")
            return
        }

        if (!trimmedSelfDescription && !resumeFile) {
            setErrorMessage("Please add either a resume or a brief self-description to continue.")
            return
        }

        try {
            validateResumeFile(resumeFile)
            setErrorMessage("")
            const data = await generateReport({ jobDescription: trimmedJobDescription, selfDescription: trimmedSelfDescription, resumeFile })
            if (data?._id) {
                navigate(`/interview/${data._id}`)
            }
        } catch (error) {
            setErrorMessage(error.message || "Unable to generate the interview strategy right now. Please try again.")
        }
    }

    const handleResumeFileChange = (event) => {
        const file = event.target.files?.[0] || null
        setSelectedResumeFile(null)

        if (!file) return

        try {
            validateResumeFile(file)
            setSelectedResumeFile(file)
            setErrorMessage("")
        } catch (error) {
            event.target.value = ""
            setErrorMessage(error.message)
        }
    }

    const handleRemoveResume = () => {
        if (resumeInputRef.current) resumeInputRef.current.value = ""
        setSelectedResumeFile(null)
        setErrorMessage("")
    }

    const handleLogoutClick = async () => {
        setErrorMessage("")
        setLoggingOut(true)
        try {
            await handleLogout()
            navigate('/login', { replace: true })
        } catch (error) {
            setErrorMessage(error.message || "Unable to log out. Please try again.")
        } finally {
            setLoggingOut(false)
        }
    }

    if (loading) {
        return (
            <main className='loading-screen home-loading-screen' aria-busy='true'>
                <LoadingSpinner label="Loading interview workspace" size="large" />
            </main>
        )
    }

    return (
        <div className='home-page'>

            {/* Page Header */}
            <header className='page-header'>
                <div className='header-topbar'>
                    <div className='user-pill'>
                        <UserRound className='user-pill__icon' size={18} aria-hidden='true' />
                        <span className='user-pill__greeting'>Hi,</span>
                        <span className='user-pill__name'>{user?.username || 'User'}</span>
                    </div>
                    <div className='header-actions'>
                        <button
                            type='button'
                            className='header-action-btn header-action-btn--danger'
                            onClick={handleLogoutClick}
                            disabled={loggingOut}
                        >
                            {loggingOut ? "Signing out..." : "Logout"}
                        </button>
                    </div>
                </div>
                <h1>Create Your Custom <span className='highlight'>Interview Plan</span></h1>
                <p>Let our AI analyze the job requirements and your unique profile to build a winning strategy.</p>
            </header>

            <ErrorNotice
                message={errorMessage || reportError}
                title={errorMessage ? "Request issue" : "Reports could not be loaded"}
                onDismiss={() => {
                    setErrorMessage("")
                    clearError()
                }}
            />

            {/* Main Card */}
            <div className='interview-card'>
                <div className='interview-card__body'>

                    {/* Left Panel - Job Description */}
                    <div className='panel panel--left'>
                        <div className='panel__header'>
                            <span className='panel__icon'>
                                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /></svg>
                            </span>
                            <h2>Target Job Description</h2>
                            <span className='badge badge--required'>Required</span>
                        </div>
                        <textarea
                            onChange={(e) => { setJobDescription(e.target.value) }}
                            className='panel__textarea'
                            placeholder={`Paste the full job description here...\ne.g. 'Senior Frontend Engineer at Google requires proficiency in React, TypeScript, and large-scale system design...'`}
                            maxLength={5000}
                        />
                        <div className='char-counter'>0 / 5000 chars</div>
                    </div>

                    {/* Vertical Divider */}
                    <div className='panel-divider' />

                    {/* Right Panel - Profile */}
                    <div className='panel panel--right'>
                        <div className='panel__header'>
                            <span className='panel__icon'>
                                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
                            </span>
                            <h2>Your Profile</h2>
                        </div>

                        {/* Upload Resume */}
                        <div className='upload-section'>
                            <label className='section-label'>
                                Upload Resume (Optional)
                            </label>
                            <label className='dropzone' htmlFor='resume'>
                                <span className='dropzone__icon'>
                                    <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="16 16 12 12 8 16" /><line x1="12" y1="12" x2="12" y2="21" /><path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3" /></svg>
                                </span>
                                <p className='dropzone__title'>Click to upload or drag &amp; drop</p>
                                <p className='dropzone__subtitle'>PDF only, up to 3 MB</p>
                                <input
                                    ref={resumeInputRef}
                                    hidden
                                    type='file'
                                    id='resume'
                                    name='resume'
                                    accept='.pdf,application/pdf'
                                    onChange={handleResumeFileChange}
                                />
                            </label>
                            {selectedResumeFile && (
                                <div className='selected-resume'>
                                    <span className='selected-resume__name'>{selectedResumeFile.name}</span>
                                    <button type='button' onClick={handleRemoveResume}>Remove</button>
                                </div>
                            )}
                        </div>

                        {/* OR Divider */}
                        <div className='or-divider'><span>AND / OR</span></div>

                        {/* Quick Self-Description */}
                        <div className='self-description'>
                            <label className='section-label' htmlFor='selfDescription'>Quick Self-Description (Optional)</label>
                            <textarea
                                onChange={(e) => { setSelfDescription(e.target.value) }}
                                id='selfDescription'
                                name='selfDescription'
                                className='panel__textarea panel__textarea--short'
                                placeholder="Briefly describe your experience, key skills, and years of experience if you don't have a resume handy..."
                            />
                        </div>

                        {/* Info Box */}
                        <div className='info-box'>
                            <span className='info-box__icon'>
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" stroke="#1a1f27" strokeWidth="2" /><line x1="12" y1="16" x2="12.01" y2="16" stroke="#1a1f27" strokeWidth="2" /></svg>
                            </span>
                            <p>Add a <strong>resume PDF</strong>, a <strong>self-description</strong>, or both. At least one is required.</p>
                        </div>
                    </div>
                </div>

                {/* Card Footer */}
                <div className='interview-card__footer'>
                    <span className='footer-info'>AI-Powered Strategy Generation &bull; Approx 30s</span>
                    <button
                        onClick={handleGenerateReport}
                        className='generate-btn'>
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z" /></svg>
                        Generate My Interview Strategy
                    </button>
                </div>
            </div>

            {/* Recent Reports List */}
            {(!reportError || reports.length > 0) && (
                <section className='recent-reports'>
                    <h2>My Recent Interview Plans</h2>
                    {reports.length > 0 ? (
                        <ul className='reports-list'>
                            {reports.map(report => (
                                <li key={report._id} className='report-item' onClick={() => navigate(`/interview/${report._id}`)}>
                                    <h3>{report.title || 'Untitled Position'}</h3>
                                    <p className='report-meta'>Generated on {new Date(report.createdAt).toLocaleDateString()}</p>
                                    <p className={`match-score ${report.matchScore >= 80 ? 'score--high' : report.matchScore >= 60 ? 'score--mid' : 'score--low'}`}>Match Score: {report.matchScore}%</p>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <EmptyState
                            icon={<ClipboardList size={21} strokeWidth={1.8} />}
                            eyebrow="YOUR WORKSPACE"
                            title="No interview plans yet"
                            description="Your saved plans will appear here after you generate one."
                        />
                    )}
                </section>
            )}

            {/* Page Footer */}
            <footer className='page-footer'>
                <a href='#'>Privacy Policy</a>
                <a href='#'>Terms of Service</a>
                <a href='#'>Help Center</a>
            </footer>
        </div>
    )
}

export default Home