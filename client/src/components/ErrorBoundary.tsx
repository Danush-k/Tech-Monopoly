import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  hasError: boolean;
  message: string;
}

/** Catches unexpected render or WebGL errors and offers a clean recovery screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected display error occurred.' };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Tech Monopoly UI error:', error, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="loading-screen" role="alert">
        <div className="modal bankrupt-modal" style={{ maxWidth: 420 }}>
          <h3>Something went wrong</h3>
          <p className="muted">{this.state.message}</p>
          <div className="bankrupt-actions" style={{ marginTop: 16 }}>
            <button
              type="button"
              className="primary"
              onClick={() => window.location.reload()}
            >
              Reload game
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem('tm.session');
                } catch {
                  // ignore
                }
                window.location.reload();
              }}
            >
              Reset session
            </button>
          </div>
        </div>
      </div>
    );
  }
}
