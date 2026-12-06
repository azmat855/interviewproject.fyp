import { useEffect, useState } from "react"
import { useNavigate } from "react-router"
import { signOut } from "firebase/auth"
import { firebaseAuth } from "../../../firebase"
import { useAuth } from "../hooks/useAuth"
import { getGoogleOtpPending } from "../services/auth.api"
import ErrorNotice from "../../../components/ErrorNotice"
import "../auth.form.scss"

const formatCountdown = (milliseconds) => {
    const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}

const GoogleOtp = () => {
    const navigate = useNavigate()
    const { handleGoogleOtpVerify, handleGoogleOtpResend, handleGoogleOtpCancel } = useAuth()
    const [challenge, setChallenge] = useState(null)
    const [otp, setOtp] = useState("")
    const [errorMessage, setErrorMessage] = useState("")
    const [attemptsRemaining, setAttemptsRemaining] = useState(null)
    const [clock, setClock] = useState(Date.now())
    const [busy, setBusy] = useState(false)

    useEffect(() => {
        let active = true
        getGoogleOtpPending()
            .then((pending) => {
                if (active) setChallenge(pending)
            })
            .catch((error) => {
                if (active) {
                    navigate("/login", {
                        replace: true,
                        state: { authMessage: error.message || "Start Google sign-in to request a new code." }
                    })
                }
            })

        return () => {
            active = false
        }
    }, [navigate])

    useEffect(() => {
        const timer = window.setInterval(() => setClock(Date.now()), 1000)
        return () => window.clearInterval(timer)
    }, [])

    const expiresIn = challenge ? new Date(challenge.expiresAt).getTime() - clock : 0
    const resendIn = challenge ? new Date(challenge.resendAvailableAt).getTime() - clock : 0

    const handleSubmit = async (event) => {
        event.preventDefault()
        setErrorMessage("")
        setBusy(true)
        try {
            const user = await handleGoogleOtpVerify(otp)
            if (user) navigate("/", { replace: true })
        } catch (error) {
            setErrorMessage(error.message || "We could not verify that code. Try again.")
            if (error.attemptsRemaining !== undefined) setAttemptsRemaining(error.attemptsRemaining)
            if (error.attemptsRemaining === 0 || error.challengeExpired) {
                await signOut(firebaseAuth).catch(() => {})
                navigate("/login", {
                    replace: true,
                    state: { authMessage: error.message || "Start Google sign-in to request a new code." }
                })
            }
        } finally {
            setBusy(false)
        }
    }

    const handleResend = async () => {
        setErrorMessage("")
        setBusy(true)
        try {
            setChallenge(await handleGoogleOtpResend())
            setAttemptsRemaining(null)
            setOtp("")
        } catch (error) {
            setErrorMessage(error.message || "We could not resend the code.")
            if (error.retryAfterSeconds) {
                setChallenge((current) => ({
                    ...current,
                    resendAvailableAt: new Date(Date.now() + error.retryAfterSeconds * 1000).toISOString()
                }))
            }
            if (error.challengeExpired) {
                await signOut(firebaseAuth).catch(() => {})
                navigate("/login", {
                    replace: true,
                    state: { authMessage: error.message || "Start Google sign-in to request a new code." }
                })
            }
        } finally {
            setBusy(false)
        }
    }

    const handleCancel = async () => {
        setBusy(true)
        try {
            await handleGoogleOtpCancel()
        } catch {
            setErrorMessage("The verification could not be cancelled. You can still return to sign-in.")
        } finally {
            await signOut(firebaseAuth).catch(() => {})
            navigate("/login", { replace: true })
        }
    }

    if (!challenge) {
        return (
            <main className="otp-page" aria-busy="true">
                <section className="otp-panel otp-loading" aria-live="polite">
                    <span className="button-spinner" aria-hidden="true" />
                    <p>Preparing email verification...</p>
                </section>
            </main>
        )
    }

    return (
        <main className="otp-page">
            <section className="otp-panel" aria-labelledby="otp-heading">
                
                <p className="otp-kicker">GOOGLE SIGN-IN</p>
                <h1 id="otp-heading">Verify Your Email</h1>
                <p className="otp-description">
                    Enter the six-digit code sent to <strong>{challenge.maskedEmail}</strong>.
                </p>
                <p className={`otp-countdown${expiresIn <= 0 ? " is-expired" : ""}`} id="otp-expiry" aria-live="polite">
                    {expiresIn > 0 ? `Code expires in ${formatCountdown(expiresIn)}` : "This code has expired."}
                </p>

                <ErrorNotice message={errorMessage} title="Verification issue" onDismiss={() => setErrorMessage("")} />
                {attemptsRemaining !== null && attemptsRemaining > 0 && (
                    <p className="otp-attempts" aria-live="polite">{attemptsRemaining} verification attempt{attemptsRemaining === 1 ? "" : "s"} remaining</p>
                )}

                <form onSubmit={handleSubmit}>
                    <div className="input-group">
                        <label htmlFor="google-otp">Verification code</label>
                        <input
                            id="google-otp"
                            name="otp"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            pattern="[0-9]{6}"
                            maxLength={6}
                            value={otp}
                            onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                            placeholder="000000"
                            aria-describedby="otp-expiry"
                            required
                            autoFocus
                            disabled={expiresIn <= 0 || busy}
                        />
                    </div>
                    <button className="button primary-button otp-submit" type="submit" disabled={otp.length !== 6 || expiresIn <= 0 || busy}>
                        {busy ? <><span className="button-spinner" aria-hidden="true" /> Verifying...</> : "Verify Code"}
                    </button>
                </form>

                <button
                    className="otp-resend"
                    type="button"
                    onClick={handleResend}
                    disabled={busy || resendIn > 0 || expiresIn <= 0}
                >
                    {resendIn > 0 ? `Resend Code in ${formatCountdown(resendIn)}` : "Resend Code"}
                </button>
                <button className="otp-cancel" type="button" onClick={handleCancel} disabled={busy}>
                    Cancel and use another Google account
                </button>
            </section>
        </main>
    )
}

export default GoogleOtp