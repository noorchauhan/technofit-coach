import { Component, type ErrorInfo, type ReactNode } from 'react';

/** Last line of defence: an unexpected render error shows a message and a reload button, not a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode; inline?: boolean; resetKey?: string }, { error: Error | null }> {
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
  override componentDidUpdate(prev: { resetKey?: string }) {
    // moving to another tab clears an error caught in the last one
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }
  override render() {
    if (!this.state.error) return this.props.children;
    if (this.props.inline)
      // one run tab failed: the header and the other tabs keep working
      return (
        <div className="notice notice-error" role="alert">
          <p>This section hit an unexpected error. The rest of the report still works.</p>
          <p className="small">{this.state.error.message}</p>
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            Reload the page
          </button>
        </div>
      );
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
