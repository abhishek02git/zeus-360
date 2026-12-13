// Keeps a crash inside one page from blanking the whole app (DS-112).
import { Component } from 'react';
import { TriangleAlert, RotateCcw } from 'lucide-react';

export class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('[Zeus 360] page error', error, info?.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto mt-16 max-w-md rounded-lg border border-line bg-surface p-8 text-center shadow-card" role="alert">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-danger-bg text-danger-fg"><TriangleAlert size={20} /></span>
        <h1 className="mt-4 text-section text-ink-900">Something went wrong on this page</h1>
        <p className="mt-1 text-body text-ink-500">The rest of the portal still works. Try again, or go back.</p>
        <button onClick={() => this.setState({ error: null })} className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-md border border-line bg-surface px-3.5 text-body font-medium text-ink-900 shadow-xs hover:bg-canvas"><RotateCcw size={15} />Try again</button>
      </div>
    );
  }
}
