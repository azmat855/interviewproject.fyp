import { Inbox } from "lucide-react"
import "./empty-state.scss"

const EmptyState = ({ icon = <Inbox size={21} strokeWidth={1.8} />, eyebrow, title, description, className = "" }) => (
    <div className={`empty-state ${className}`.trim()} role="status">
        <span className="empty-state__icon" aria-hidden="true">
            {icon}
        </span>
        <div className="empty-state__content">
            {eyebrow && <p className="empty-state__eyebrow">{eyebrow}</p>}
            <h3>{title}</h3>
            {description && <p className="empty-state__description">{description}</p>}
        </div>
    </div>
)

export default EmptyState