import React,{useState} from 'react'
import { useNavigate, Link } from 'react-router'
import { Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import ErrorNotice from "../../../components/ErrorNotice"
import "../auth.form.scss"

const Register = () => {

    const navigate = useNavigate()
    const [ username, setUsername ] = useState("")
    const [ email, setEmail ] = useState("")
    const [ password, setPassword ] = useState("")
    const [ showPassword, setShowPassword ] = useState(false)
    const [ errorMessage, setErrorMessage ] = useState("")

    const {loading,handleRegister} = useAuth()
    
    const handleSubmit = async (e) => {
        e.preventDefault()
        setErrorMessage("")

        const trimmedUsername = username.trim()
        const trimmedEmail = email.trim()
        const trimmedPassword = password.trim()

        if (!trimmedUsername || !trimmedEmail || !trimmedPassword) {
            setErrorMessage("Please fill in username, email, and password.")
            return
        }

        if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
            setErrorMessage("Please enter a valid email address.")
            return
        }

        const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/

        if (!strongPasswordRegex.test(trimmedPassword)) {
            setErrorMessage("Password must be at least 8 characters, include uppercase, lowercase, number, and special character.")
            return
        }

        try {
            const user = await handleRegister({ username: trimmedUsername, email: trimmedEmail, password: trimmedPassword })

            if (user) {
                navigate("/login", {
                    state: {
                        successMessage: "Registration successful! Please log in with your new account."
                    }
                })
            }
        } catch (err) {
            setErrorMessage(err.message || "Registration failed. Please try again.")
        }
    }

    if(loading){
        return (
            <main className='loading-screen' aria-busy='true'>
                <div className='loading-card'>
                    <div className='loading-spinner' />
                    <h1>Creating your account...</h1>
                    <p>Please wait while we set up your profile.</p>
                </div>
            </main>
        )
    }

    return (
        <main className="register-page">
            <div className="form-container register-card">
                <header className="auth-page-header">
                    <div className="auth-brand-mark" aria-hidden="true">IA</div>
                    <p className="auth-kicker">JOIN INTERVIEW AI</p>
                    <h1>Create your account</h1>
                   
                </header>

                <ErrorNotice message={errorMessage} title="Registration issue" onDismiss={() => setErrorMessage("")} />

                <form onSubmit={handleSubmit}>
                    <div className="input-group">
                        <label htmlFor="username">Username</label>
                        <div className="username-input-wrap">
                            <UserRound className="username-field-icon" size={18} aria-hidden="true" />
                            <input
                                value={username}
                                onChange={(e) => { setUsername(e.target.value) }}
                                type="text" id="username" name='username' placeholder='Enter username'
                                autoComplete="username" required />
                        </div>
                    </div>
                    <div className="input-group">
                        <label htmlFor="email">Email</label>
                        <div className="email-input-wrap">
                            <Mail className="email-field-icon" size={18} aria-hidden="true" />
                            <input
                                value={email}
                                onChange={(e) => { setEmail(e.target.value) }}
                                type="email" id="email" name='email' placeholder='Enter email address'
                                autoComplete="email" required />
                        </div>
                    </div>
                    <div className="input-group">
                        <label htmlFor="password">Password</label>
                        <div className="password-input-wrap">
                            <LockKeyhole className="password-lock-icon" size={18} aria-hidden="true" />
                            <input
                                value={password}
                                onChange={(e) => { setPassword(e.target.value) }}
                                type={showPassword ? "text" : "password"} id="password" name='password' placeholder='Create a strong password'
                                autoComplete="new-password" required />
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

                    <button className='button primary-button register-button' type="submit">Create account</button>
                </form>

                <p className="auth-login-copy">Already have an account? <Link to="/login">Log in</Link></p>
            </div>
        </main>
    )
}

export default Register