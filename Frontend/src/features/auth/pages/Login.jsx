import React,{useRef,useState} from 'react'
import { useNavigate, Link, useLocation } from 'react-router'
import { Eye, EyeOff, LockKeyhole, Mail, LogIn } from 'lucide-react'
import { GoogleAuthProvider, signInWithPopup, signOut } from "firebase/auth"
import { firebaseAuth } from "../../../firebase"
import ErrorNotice from "../../../components/ErrorNotice"
import "../auth.form.scss"
import { useAuth } from '../hooks/useAuth'

const Login = () => {

    const { loading, handleLogin, handleGoogleOtpStart } = useAuth()
    const navigate = useNavigate()
    const location = useLocation()

    const [ email, setEmail ] = useState("")
    const [ password, setPassword ] = useState("")
    const [ showPassword, setShowPassword ] = useState(false)
    const [ errorMessage, setErrorMessage ] = useState(location.state?.authMessage || "")
    const [ successMessage, setSuccessMessage ] = useState(location.state?.successMessage || "")
    const [ googleLoading, setGoogleLoading ] = useState(false)
    const passwordInputRef = useRef(null)

    const handleSubmit = async (e) => {
        e.preventDefault()
        setErrorMessage("")
        setSuccessMessage("")

        const trimmedEmail = email.trim()
        const trimmedPassword = password.trim()

        if (!trimmedEmail || !trimmedPassword) {
            setErrorMessage("Please enter both email and password.")
            return
        }

        if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
            setErrorMessage("Please enter a valid email address.")
            return
        }

        try {
            const user = await handleLogin({ email: trimmedEmail, password: trimmedPassword })

            if (user) {
                navigate('/')
            }
        } catch (err) {
            setErrorMessage(err.message || "Login failed. Please try again.")
        }
    }

    const handleGoogleLogin = async () => {
    setErrorMessage("")
    setGoogleLoading(true)
    let googleEmail = ""
    try {
        const provider = new GoogleAuthProvider()
        provider.setCustomParameters({ prompt: "select_account" })   // yeh add kiya

        const result = await signInWithPopup(firebaseAuth, provider)
        googleEmail = result.user.email || ""
        const idToken = await result.user.getIdToken()
        const challenge = await handleGoogleOtpStart(idToken)
        await signOut(firebaseAuth)
        navigate("/verify-email", { state: challenge })
    } catch (err) {
            if (err.code !== "auth/popup-closed-by-user") {
                setErrorMessage(err.message || "Google sign-in could not be started. Please try again.")
                if (googleEmail && err.message?.includes("different Google account")) {
                    setEmail(googleEmail)
                    setPassword("")
                    passwordInputRef.current?.focus()
                }
            }
            await signOut(firebaseAuth).catch(() => {})
        } finally {
            setGoogleLoading(false)
        }
    }

    if(loading){
        return (
            <main className='loading-screen' aria-busy='true'>
                <span className='loading-spinner' role='status' aria-label='Signing in' />
            </main>
        )
    }


    return (
        <main className="login-page">
            <div className="form-container login-card">
                <header className="login-page-header">
                    <div className="login-title-block">
                        <h1>Login</h1>
                        <div className="login-icon" aria-label="Login">
                            <LogIn size={20} strokeWidth={2.2} aria-hidden="true" />
                        </div>
                    </div>
                </header>
                <ErrorNotice variant="success" title="Account created" message={successMessage} />
                <ErrorNotice message={errorMessage} title="Sign-in issue" onDismiss={() => setErrorMessage("")} />
                <form onSubmit={handleSubmit}>
                    <div className="input-group">
                        <label htmlFor="email">Email</label>
                        <div className="email-input-wrap">
                            <Mail className="email-field-icon" size={18} aria-hidden="true" />
                            <input
                                value={email}
                                onChange={(e) => { setEmail(e.target.value) }}
                                type="email" id="email" name='email' autoComplete="username" placeholder='Enter email address' />
                        </div>
                    </div>
                    <div className="input-group">
                        <label htmlFor="password">Password</label>
                        <div className="password-input-wrap">
                            <LockKeyhole className="password-lock-icon" size={18} aria-hidden="true" />
                            <input
                                ref={passwordInputRef}
                                value={password}
                                onChange={(e) => { setPassword(e.target.value) }}
                                type={showPassword ? "text" : "password"} id="password" name='password' autoComplete="new-password" placeholder='Enter password' />
                            <button
                                className="password-visibility-toggle"
                                type="button"
                                aria-label={showPassword ? "Hide password" : "Show password"}
                                aria-pressed={showPassword}
                                onClick={() => setShowPassword((visible) => !visible)}
                            >
                                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                            </button>
                        </div>
                    </div>
                    <button className='button primary-button' >Login</button>
                </form>
                <button
                    className="button google-auth-button"
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={googleLoading}
                >
                    {googleLoading ? <><span className="button-spinner" aria-hidden="true" /> Connecting to Google...</> : <>
                        <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
                            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.74 7.18l7.73 6c4.52-4.18 7.05-10.34 7.05-17.65z" />
                            <path fill="#FBBC05" d="M10.53 28.59A14.43 14.43 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.97 23.97 0 0 0 0 24c0 3.87.93 7.53 2.56 10.78l7.97-6.19z" />
                            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.14 1.43-4.87 2.27-8.18 2.27-6.27 0-11.58-4.22-13.47-9.91l-7.97 6.19C6.51 42.62 14.62 48 24 48z" />
                        </svg>
                        Continue with Google
                    </>}
                </button>
                <p>Don't have an account? <Link to={"/register"} >Register</Link> </p>
            </div>
        </main>
    )
}

export default Login