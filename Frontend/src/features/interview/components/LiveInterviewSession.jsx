/*
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import {
  Video,
  MessageSquareText,
  Sparkles,
  PhoneOff,
  X,
  Send,
  RotateCcw,
} from 'lucide-react'
import { useAuth } from '../../auth/hooks/useAuth.js'

const getStoredToken = () => {
  if (typeof document === 'undefined') return null

  const tokenCookie = document.cookie
    .split('; ')
    .find((entry) => entry.startsWith('token='))

  if (tokenCookie) {
    return decodeURIComponent(tokenCookie.split('=').slice(1).join('='))
  }

  return localStorage.getItem('auth_token') || null
}

const normalizeFeedback = (feedback) => {
  if (!feedback || typeof feedback !== 'object') {
    return {
      score: 0,
      summary: 'The interview has concluded. Review your transcript and continue refining your answers.',
      strengths: ['Stay confident and explain your decisions clearly.'],
      improvements: ['Practice structured examples and tighten your technical depth.'],
    }
  }

  const score = Number(feedback.matchScore ?? feedback.score ?? feedback.overallScore ?? 0)

  const summary = feedback.summary
    ?? feedback.transcriptSummary
    ?? feedback.overview
    ?? 'The mock interview was completed successfully.'

  const strengths = Array.isArray(feedback.strengths)
    ? feedback.strengths
    : typeof feedback.strengths === 'string'
      ? feedback.strengths.split(/\n|\r|\u2022|;/).map((item) => item.trim()).filter(Boolean)
      : ['Clear communication and structured thinking.']

  const improvements = Array.isArray(feedback.areasForImprovement)
    ? feedback.areasForImprovement
    : Array.isArray(feedback.improvements)
      ? feedback.improvements
      : typeof feedback.areasForImprovement === 'string'
        ? feedback.areasForImprovement.split(/\n|\r|\u2022|;/).map((item) => item.trim()).filter(Boolean)
        : ['Increase depth in system design and behavioral examples.']

  return {
    score: Number.isFinite(score) ? score : 0,
    summary,
    strengths: strengths.length ? strengths : ['Clear communication and structured thinking.'],
    improvements: improvements.length ? improvements : ['Increase depth in system design and behavioral examples.'],
  }
}

const LiveInterviewSession = ({ interviewReportId, report, onClose, onFeedback }) => {
  const { token } = useAuth()
  const socketRef = useRef(null)
  const [isInterviewEnded, setIsInterviewEnded] = useState(false)
  const [statusText, setStatusText] = useState('Connecting to your AI interviewer...')
  const [messages, setMessages] = useState([
    { id: 'welcome', speaker: 'System', text: 'Your text interview is ready. Answer each question below and the interviewer will continue.' },
  ])
  const [chatInput, setChatInput] = useState('')
  const [error, setError] = useState('')
  const [sessionError, setSessionError] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const activeToken = useMemo(() => token || getStoredToken(), [token])
  const socketBaseUrl = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001'
  const isSessionReady = Boolean(interviewReportId) && Boolean(activeToken)
  const guardError = !interviewReportId
    ? 'No interview report is available to join this session.'
    : !activeToken
      ? 'Please log in again to access the live mock interview. This session requires a valid auth token.'
      : ''

  const appendMessage = (speaker, text) => {
    if (!text || !text.trim()) return

    setMessages((current) => [
      ...current,
      {
        id: `${speaker}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        speaker,
        text: String(text).trim(),
      },
    ])
  }

  useEffect(() => {
    if (!isSessionReady) {
      return undefined
    }

    const socket = io(socketBaseUrl, {
      auth: { token: activeToken },
      transports: ['websocket'],
      reconnection: true,
      withCredentials: true,
    })

    socketRef.current = socket

    socket.on('connect', () => {
      setError('')
      setIsProcessing(true)
      setStatusText('AI interviewer is ready. Read the question and type your answer.')
      socket.emit('start-interview', { interviewReportId })
    })

    socket.on('interview-started', () => {
      setStatusText('Interview started. Answer the question below.')
      appendMessage('System', 'Interview started successfully. Please type your answer below.')
    })

    socket.on('text-response', ({ text }) => {
      setIsProcessing(false)
      setSessionError('')
      appendMessage('AI', text)
    })
    socket.on('text-message', ({ text }) => appendMessage('Candidate', text))
    socket.on('generating-feedback', ({ message }) => {
      setStatusText(message || 'Generating your interview feedback...')
      appendMessage('System', message || 'Generating your assessment...')
    })

    socket.on('interview-ended', ({ feedback: result } = {}) => {
      const score = Number(result?.matchScore ?? result?.score ?? 0)
      const normalizedResult = result ? {
        ...result,
        matchScore: Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : 0
      } : null
      setFeedback(normalizedResult)
      setCanRetry(false)
      setStatus("Completed")
      setWaiting(false)
      if (normalizedResult) onFeedback?.(normalizedResult)
    })

    socket.on('error', ({ message }) => {
      setIsProcessing(false)
      setError(message || 'The live interview encountered an error.')
      setStatusText('The interview request could not be completed. You can try again.')
    })

    const handleSessionError = ({ message } = {}) => {
      setIsProcessing(false)
      setSessionError(message || 'We could not generate the next question. Please try again.')
      setStatusText('The interviewer hit a temporary issue. Your answer has been saved.')
    }
    socket.on('session-error', handleSessionError)

    socket.on('disconnect', () => {
      if (!isInterviewEnded) {
        setStatusText('Connection lost. Your session may need to be restarted.')
      }
    })

    return () => {
      socket.off('session-error', handleSessionError)
      socket.disconnect()
      socketRef.current = null
    }
  }, [activeToken, interviewReportId, isInterviewEnded, report])

  const handleSendText = () => {
    const trimmedText = chatInput.trim()

    if (!trimmedText || !socketRef.current) {
      return
    }

    socketRef.current.emit('text-message', { text: trimmedText })
    appendMessage('Candidate', trimmedText)
    setChatInput('')
    setIsProcessing(true)
    setStatusText('Answer sent. Waiting for the next question...')
  }

  const handleRetryQuestion = () => {
    if (!socketRef.current || isProcessing) return

    setSessionError('')
    setIsProcessing(true)
    setStatusText('Retrying question generation...')
    socketRef.current.emit('retry-question')
  }

  const handleEndInterview = () => {
    if (socketRef.current) {
      socketRef.current.emit('end-interview')
    }
    setStatusText('Ending interview and generating your feedback report...')
  }

  const matchScore = feedback?.score ?? report?.matchScore ?? 0

  return (
    <section className='live-interview-panel'>
      <div className='live-interview-panel__header'>
        <div className='live-interview-panel__title-group'>
          <span className='live-interview-panel__icon'><Video size={18} /></span>
          <div>
            <h2>Live Mock Interview</h2>
            <p>{statusText}</p>
          </div>
        </div>

        <button type='button' className='live-interview-panel__close' onClick={onClose} aria-label='Close live interview'>
          <X size={16} />
        </button>
      </div>

      {(error || guardError) && <div className='live-interview-panel__error'>{error || guardError}</div>}

      {sessionError && (
        <div className='live-interview-panel__modal-backdrop'>
          <div className='live-interview-panel__error-modal' role='alertdialog' aria-modal='true' aria-labelledby='session-error-title' aria-describedby='session-error-message'>
            <button type='button' className='live-interview-panel__modal-close' onClick={() => setSessionError('')} aria-label='Dismiss error'>
              <X size={16} />
            </button>
            <h3 id='session-error-title'>Question unavailable</h3>
            <p id='session-error-message'>{sessionError}</p>
            <button type='button' className='live-interview-panel__retry-button' onClick={handleRetryQuestion} disabled={isProcessing}>
              <RotateCcw size={16} />
              Retry
            </button>
          </div>
        </div>
      )}

      <div className='live-interview-panel__controls'>
        <button type='button' className='live-interview-panel__button live-interview-panel__button--danger' onClick={handleEndInterview} disabled={isInterviewEnded}>
          <PhoneOff size={16} />
          End Interview
        </button>
      </div>

      {isInterviewEnded && feedback ? (
        <div className='live-interview-panel__report'>
          <div className='live-interview-panel__report-header'>
            <div>
              <span className='live-interview-panel__eyebrow'>Post-interview evaluation</span>
              <h3>Interview Summary</h3>
            </div>
            <div className='live-interview-panel__score'>
              <span>{Math.round(matchScore)}</span>
              <small>%</small>
            </div>
          </div>

          <div className='live-interview-panel__report-card'>
            <div>
              <p className='live-interview-panel__label'>Transcript Summary</p>
              <p>{feedback.summary}</p>
            </div>

            <div>
              <p className='live-interview-panel__label'>Strengths</p>
              <ul>
                {feedback.strengths.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>

            <div>
              <p className='live-interview-panel__label'>Areas for Improvement</p>
              <ul>
                {feedback.improvements.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className='live-interview-panel__transcript'>
            <div className='live-interview-panel__transcript-header'>
              <span className='live-interview-panel__eyebrow'>Live Transcript</span>
              <div className='live-interview-panel__live-indicator'>
                <Sparkles size={12} />
                Live
              </div>
            </div>

            <div className='live-interview-panel__messages'>
              {messages.map((message) => (
                <div key={message.id} className={`live-interview-panel__message live-interview-panel__message--${message.speaker.toLowerCase()}`}>
                  <span>{message.speaker}</span>
                  <p>{message.text}</p>
                </div>
              ))}
              {isProcessing && !isInterviewEnded && (
                <div className='live-interview-panel__message live-interview-panel__message--ai' role='status' aria-label='Interviewer is typing'>
                  <span>AI</span>
                  <div className='live-interview-panel__typing-dots' aria-hidden='true'>
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className='live-interview-panel__chat'>
            <div className='live-interview-panel__chat-header'>
              <MessageSquareText size={16} />
              <span>Quick message</span>
            </div>

            <div className='live-interview-panel__chat-input-row'>
              <input
                type='text'
                value={chatInput}
                onChange={(event) => setChatInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    handleSendText()
                  }
                }}
                placeholder='Type your answer here'
                disabled={isProcessing}
              />
              <button type='button' onClick={handleSendText} aria-label='Send answer' disabled={isProcessing}>
                <Send size={15} />
              </button>
            </div>
          </div>
        </>
      )}

      <div className='live-interview-panel__status'>
        <span>{isSessionReady ? statusText : 'Waiting for a valid session and auth token...'}</span>
      </div>
    </section>
  )
}

export default LiveInterviewSession
*/
import { useEffect, useEffectEvent, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { io } from "socket.io-client"
import ErrorNotice from "../../../components/ErrorNotice"
import LoadingSpinner from "./LoadingSpinner"
import { createMockInterviewSocketToken } from "../services/interview.api"
import "../style/live-interview.scss"

const SOCKET_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000"

const LiveInterviewSession = ({ interviewReportId, onClose, onFeedback }) => {
    const socketRef = useRef(null)
    const transcriptEndRef = useRef(null)
    const [messages, setMessages] = useState([])
    const [answer, setAnswer] = useState("")
    const [status, setStatus] = useState("Connecting")
    const [connected, setConnected] = useState(false)
    const [waiting, setWaiting] = useState(false)
    const [totalQuestions, setTotalQuestions] = useState(0)
    const [questionNumber, setQuestionNumber] = useState(0)
    const [error, setError] = useState("")
    const [canRetry, setCanRetry] = useState(false)
    const [feedback, setFeedback] = useState(null)
    const handleDisconnect = useEffectEvent((reason) => {
        setConnected(false)
        if (status !== "Completed") {
            setStatus("Disconnected")
            if (reason !== "io client disconnect") {
                setError("The interview connection was lost. Close this session and start again.")
            }
        }
    })

    useEffect(() => {
        let active = true
        let socket

        const connect = async () => {
            try {
                const { token } = await createMockInterviewSocketToken()
                if (!active) return

                socket = io(SOCKET_URL, {
                    auth: { token },
                    withCredentials: true,
                    reconnection: false
                })
                socketRef.current = socket

                socket.on("connect", () => {
                    setConnected(true)
                    setError("")
                    setWaiting(true)
                    socket.emit("start-interview", { interviewReportId })
                })
                socket.on("connect_error", (socketError) => {
                    setConnected(false)
                    setWaiting(false)
                    setStatus("Connection failed")
                    setError(socketError.message || "Could not connect to the interview server.")
                })
                socket.on("interview-started", ({ status: nextStatus, totalQuestions: count } = {}) => {
                    setStatus(nextStatus || "Ready")
                    setTotalQuestions(count || 0)
                })
                socket.on("text-response", ({ text, questionNumber: number, isFinished } = {}) => {
                    setCanRetry(false)
                    if (text) {
                        setMessages((current) => [...current, {
                            id: `${Date.now()}-${current.length}`,
                            role: "ai",
                            text
                        }])
                    }
                    if (number) setQuestionNumber(number)
                    setWaiting(false)
                    if (isFinished) {
                        setStatus("Generating feedback")
                        setWaiting(true)
                    }
                })
                socket.on("generating-feedback", () => {
                    setStatus("Generating feedback")
                    setWaiting(true)
                })
                socket.on("interview-ended", ({ feedback: result } = {}) => {
                    const score = Number(result?.matchScore ?? result?.score ?? 0)
                    const normalizedResult = result ? {
                        ...result,
                        matchScore: Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : 0
                    } : null
                    setFeedback(normalizedResult)
                    setCanRetry(false)
                    setStatus("Completed")
                    setWaiting(false)
                    if (normalizedResult) onFeedback?.(normalizedResult)
                })

                const handleSocketError = (payload) => {
                    setError(payload?.message || "The interview session encountered an error.")
                    setCanRetry(payload?.canRetry === true)
                    setWaiting(false)
                    setStatus("Needs attention")
                }
                socket.on("session-error", handleSocketError)
                socket.on("error", handleSocketError)
                socket.on("disconnect", handleDisconnect)
            } catch (connectionError) {
                setStatus("Connection failed")
                setError(connectionError.message || "Could not prepare the interview connection.")
            }
        }

        connect()
        return () => {
            active = false
            socket?.disconnect()
            socketRef.current = null
        }
    }, [interviewReportId])

    useEffect(() => {
        transcriptEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
    }, [messages, waiting])

    const sendAnswer = (event) => {
        event.preventDefault()
        const text = answer.trim()
        if (!text || !connected || waiting) return

        socketRef.current?.emit("text-message", { text })
        setMessages((current) => [...current, {
            id: `${Date.now()}-user-${current.length}`,
            role: "user",
            text
        }])
        setAnswer("")
        setWaiting(true)
    }

    const retryQuestion = () => {
        if (!connected || waiting) return
        setWaiting(true)
        setError("")
        setCanRetry(false)
        socketRef.current?.emit("retry-question")
    }

    const endInterview = () => {
        if (!connected || waiting) return
        setStatus("Ending interview")
        setWaiting(true)
        setError("")
        socketRef.current?.emit("end-interview")
    }

    const statusClass = status.toLowerCase().replaceAll(" ", "-")

    return createPortal(
        <div className="mock-interview-backdrop">
            <section className="mock-interview" role="dialog" aria-modal="true" aria-labelledby="mock-interview-title">
                <header className="mock-interview__header">
                    <div className="mock-interview__heading">
                        <p className="mock-interview__eyebrow">LIVE PRACTICE</p>
                        <h1 id="mock-interview-title">Mock interview</h1>
                    </div>
                    <div className="mock-interview__header-actions">
                        <span className={`mock-interview__status mock-interview__status--${statusClass}`}>
                            <span className="mock-interview__status-dot" />{status}
                        </span>
                        <button className="mock-interview__close" type="button" onClick={onClose} aria-label="Close interview">
                            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
                        </button>
                    </div>
                </header>

                {!feedback ? (
                    <>
                        <div className="mock-interview__progress">
                            <span>{questionNumber ? `Question ${questionNumber}` : "Preparing your session"}</span>
                            <span>{totalQuestions ? `of ${totalQuestions}` : ""}</span>
                        </div>
                        <div className="mock-interview__transcript" role="log" aria-live="polite" aria-relevant="additions">
                            {messages.length === 0 && !error && (
                                <div className="mock-interview__empty">
                                    <LoadingSpinner
                                        label={connected ? "Preparing the first interview question" : "Connecting to the interview server"}
                                        size="large"
                                        className="mock-interview__loader"
                                    />
                                </div>
                            )}
                            {messages.map((message) => (
                                <article className={`mock-message mock-message--${message.role}`} key={message.id}>
                                    <p className="mock-message__speaker">{message.role === "ai" ? "INTERVIEWER" : "YOU"}</p>
                                    <p className="mock-message__text">{message.text}</p>
                                </article>
                            ))}
                            {waiting && (
                                <div className="mock-interview__typing" aria-label="Waiting for interviewer">
                                    <span /><span /><span />
                                </div>
                            )}
                            <div ref={transcriptEndRef} />
                        </div>

                        {error && (
                            <ErrorNotice
                                className="mock-interview__toast"
                                message={error}
                                title="Session issue"
                                onDismiss={() => setError("")}
                            />
                        )}

                        <form className="mock-interview__composer" onSubmit={sendAnswer}>
                            <label className="sr-only" htmlFor="mock-answer">Your answer</label>
                            <textarea
                                id="mock-answer"
                                value={answer}
                                onChange={(event) => setAnswer(event.target.value)}
                                placeholder={connected ? "Type your answer…" : "Waiting for a secure connection…"}
                                rows={3}
                                maxLength={8000}
                                disabled={!connected || waiting || Boolean(feedback)}
                            />
                            <div className="mock-interview__composer-footer">
                                <span>{answer.length}/8000</span>
                                <div className="mock-interview__controls">
                                    <button className="mock-interview__secondary" type="button" onClick={retryQuestion} disabled={!connected || waiting || (questionNumber === 0 && !canRetry)}>
                                        {canRetry ? "Retry" : "Repeat question"}
                                    </button>
                                    <button className="mock-interview__end" type="button" onClick={endInterview} disabled={!connected || waiting}>
                                        End interview
                                    </button>
                                    <button className="mock-interview__send" type="submit" disabled={!connected || waiting || !answer.trim()}>
                                        Send answer
                                        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 10h13m-5-5 5 5-5 5" /></svg>
                                    </button>
                                </div>
                            </div>
                        </form>
                    </>
                ) : (
                    <div className="mock-feedback">
                        <div className="mock-feedback__score">
                            <div className="mock-feedback__score-ring" style={{ "--score": `${feedback.matchScore}%` }}>
                                <span>{feedback.matchScore}</span>
                            </div>
                            <p>Interview score</p>
                        </div>
                        <div className="mock-feedback__body">
                            <p className="mock-interview__eyebrow">SESSION COMPLETE</p>
                            <h2>Your interview review</h2>
                            <p className="mock-feedback__summary">{feedback.summary}</p>
                            <div className="mock-feedback__columns">
                                <section>
                                    <h3>Strengths</h3>
                                    <ul>{feedback.strengths?.map((item, index) => <li key={`strength-${index}`}>{item}</li>)}</ul>
                                </section>
                                <section>
                                    <h3>Areas to improve</h3>
                                    <ul>{feedback.areasForImprovement?.map((item, index) => <li key={`improve-${index}`}>{item}</li>)}</ul>
                                </section>
                            </div>
                            <button className="mock-interview__send mock-feedback__done" type="button" onClick={onClose}>Return to report</button>
                        </div>
                    </div>
                )}

                {status === "Generating feedback" && (
                    <div className="mock-interview__feedback-overlay" role="status" aria-live="polite">
                        <div className="mock-interview__feedback-modal">
                            <span className="mock-interview__spinner" />
                            <h2>Reviewing your answers</h2>
                            <p>Your interview feedback is being prepared.</p>
                        </div>
                    </div>
                )}
            </section>
        </div>,
        document.body
    )
}

export default LiveInterviewSession
