import { Component, type ErrorInfo, type ReactNode } from 'react'

/** A page file that no longer exists on the server (the site was updated while this tab was open). */
const isStaleBuild = (e: unknown) => /dynamically imported module|importing a module script failed|loading chunk|failed to fetch|error loading dynamically/i.test(String((e as Error)?.message ?? e))

/** Reload once per minute at most, so a real outage can never cause a reload loop. */
export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem('mfc-reloaded') ?? 0)
    if (Date.now() - last < 60_000) return false
    sessionStorage.setItem('mfc-reloaded', String(Date.now()))
  } catch { /* storage blocked: still try once */ }
  location.reload()
  return true
}

/** Instead of a blank screen: reload automatically after an update, otherwise show a message and a Reload button. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean; stale: boolean }> {
  state = { failed: false, stale: false }
  static getDerivedStateFromError(e: unknown) { return { failed: true, stale: isStaleBuild(e) } }
  componentDidCatch(e: unknown, info: ErrorInfo) {
    console.error('Page error:', e, info.componentStack)
    if (isStaleBuild(e)) reloadForNewVersion()
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="grid min-h-screen place-items-center bg-ink px-6 text-center text-white" data-testid="error-screen">
        <div className="max-w-md">
          <h1 className="font-display text-3xl font-bold uppercase">{this.state.stale ? 'We just updated the site' : 'Something went wrong'}</h1>
          <p className="mt-3 text-mist">{this.state.stale ? 'Please reload to get the latest version.' : 'Please reload the page. If it keeps happening, call or WhatsApp us on +91 91761 27400.'}</p>
          <button type="button" className="btn-primary mt-6" onClick={() => location.reload()}>Reload</button>
        </div>
      </div>
    )
  }
}
