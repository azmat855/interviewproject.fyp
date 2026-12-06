import "../style/loading-spinner.scss"

const LoadingSpinner = ({ label = "Loading", size = "medium", className = "" }) => (
    <span
        className={`app-spinner app-spinner--${size} ${className}`.trim()}
        role={label ? "status" : undefined}
        aria-label={label || undefined}
        aria-hidden={label ? undefined : true}
    />
)

export default LoadingSpinner