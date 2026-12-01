import { Component, type ErrorInfo, type ReactNode } from 'react'

/** Catches unexpected render errors so the user never sees a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI error:', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="mx-auto mt-24 max-w-md rounded-xl border border-red-soft bg-red-soft/60 p-8 text-red-ink">
        <h1 className="text-3xl tracking-[-0.01em]">Something went wrong</h1>
        <p className="mt-2">{this.state.error.message}</p>
        <button className="btn mt-5" onClick={() => window.location.assign('/')}>
          Reload the app
        </button>
      </div>
    )
  }
}
