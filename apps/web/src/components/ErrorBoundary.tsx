import { Component, type ErrorInfo, type ReactNode } from 'react';

/** Last line of defence: an unexpected render error shows a message and a reload button, not a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unexpected error', error, info.componentStack);
    // tell the admin (Activity page): a short message and the screen address, nothing else
    void fetch('/api/auth/client-error', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: String(error?.message ?? error).slice(0, 500), where: window.location.pathname.slice(0, 200) }),
    }).catch(() => {});
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="page page-form" id="main">
        <h1 className="page-title">Something went wrong</h1>
        <div className="notice notice-error" role="alert">
          <p>The page hit an unexpected error. Your saved athletes and reports are safe.</p>
          <p className="small">{this.state.error.message}</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            Reload the page
          </button>
          <a className="btn btn-quiet" href="/">
            Go to the start
          </a>
        </div>
      </main>
    );
  }
}
