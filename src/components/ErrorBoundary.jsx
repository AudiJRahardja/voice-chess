import { Component } from 'react';

/**
 * If rendering ever fails, say so — out loud to screen readers too — instead
 * of leaving a blank page that a player who can't see the screen would never
 * notice.
 */
export class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="app" role="alert">
        <h1>Something went wrong</h1>
        <p>Voice Chess hit an unexpected error. Reloading the page will start a fresh game.</p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
