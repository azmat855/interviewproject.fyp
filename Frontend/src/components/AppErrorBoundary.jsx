import { Component } from "react"
import ErrorNotice from "./ErrorNotice"

class AppErrorBoundary extends Component {
    state = { hasError: false }

    static getDerivedStateFromError() {
        return { hasError: true }
    }

    componentDidCatch(error) {
        console.error("Unhandled application render error:", error)
    }

    render() {
        if (!this.state.hasError) return this.props.children

        return (
            <main className="app-error-screen">
                <section className="app-error-screen__panel">
                    <p className="app-error-screen__eyebrow">APPLICATION ERROR</p>
                    <h1>We hit an unexpected problem</h1>
                    <ErrorNotice
                        title="Your work is still safe"
                        message="This page could not be displayed. Reload the app to continue."
                    />
                    <button className="button primary-button" type="button" onClick={() => window.location.reload()}>
                        Reload app
                    </button>
                </section>
            </main>
        )
    }
}

export default AppErrorBoundary