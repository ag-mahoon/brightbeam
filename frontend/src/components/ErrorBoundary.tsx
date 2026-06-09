import { Component } from 'react';
import type { ReactNode, ErrorInfo } from 'react';

interface Props { children: ReactNode }
interface State { error: Error | null }

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(_error: Error, info: ErrorInfo) {
    console.error('Unhandled render error:', info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: '2rem', textAlign: 'center' }}>
          <h2>Something went wrong.</h2>
          <p style={{ color: '#666', marginBottom: '1rem' }}>
            {this.state.error.message}
          </p>
          <button onClick={() => window.location.assign('/')}>
            Go to home
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
