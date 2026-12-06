import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react"
import "./error-notice.scss"

const noticeVariants = {
    error: { Icon: CircleAlert, role: "alert", live: "assertive" },
    warning: { Icon: TriangleAlert, role: "alert", live: "assertive" },
    info: { Icon: Info, role: "status", live: "polite" },
    success: { Icon: CircleCheck, role: "status", live: "polite" }
}

const ErrorNotice = ({ message, title = "Something went wrong", onDismiss, className = "", variant = "error" }) => {
    if (!message) return null

    const notice = noticeVariants[variant] || noticeVariants.error
    const Icon = notice.Icon

    return (
        <div
            className={`error-notice error-notice--${noticeVariants[variant] ? variant : "error"} ${className}`.trim()}
            role={notice.role}
            aria-live={notice.live}
            aria-atomic="true"
        >
            <span className="error-notice__icon" aria-hidden="true">
                <Icon size={19} strokeWidth={2} />
            </span>
            <div className="error-notice__content">
                <p className="error-notice__title">{title}</p>
                <p className="error-notice__message">{message}</p>
            </div>
            {onDismiss && (
                <button className="error-notice__dismiss" type="button" onClick={onDismiss} aria-label="Dismiss error message">
                    <X size={16} strokeWidth={2} aria-hidden="true" />
                </button>
            )}
        </div>
    )
}

export default ErrorNotice