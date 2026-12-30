import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import './App.css'
import DemoWorkspace from './demo/DemoWorkspace'

function App() {
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const privacyLinkRef = useRef<HTMLAnchorElement>(null)
  const privacyHeadingRef = useRef<HTMLHeadingElement>(null)
  const wasPrivacyOpen = useRef(false)

  useEffect(() => {
    if (privacyOpen) {
      privacyHeadingRef.current?.focus()
    } else if (wasPrivacyOpen.current) {
      privacyLinkRef.current?.focus()
    }

    wasPrivacyOpen.current = privacyOpen
  }, [privacyOpen])

  function handlePrivacyKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && privacyOpen) {
      setPrivacyOpen(false)
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <span className="wordmark">KagazMukt</span>
        <p className="topbar-note">A calmer way to handle paperwork</p>
      </header>

      <main
        className="main-content"
        id="main"
        onKeyDown={handlePrivacyKeyDown}
      >
        <section className="workspace" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="eyebrow">PAPERWORK, MADE LIGHTER</p>
            <h1 id="hero-title">Fill the form. Skip the retyping.</h1>
            <p className="hero-description">
              Reuse the details you choose, review every suggestion, then
              prepare a fresh copy.
            </p>

            <div className="hero-actions">
              <a className="primary-action" href="#sample-demo">
                Try a sample
              </a>
              <a
                aria-controls="privacy-panel"
                aria-expanded={privacyOpen}
                className="privacy-link"
                href="#privacy-panel"
                onClick={(event) => {
                  event.preventDefault()
                  setPrivacyOpen((open) => !open)
                }}
                ref={privacyLinkRef}
              >
                How privacy works
              </a>
            </div>

          </div>
          <DemoWorkspace />
        </section>

        <aside
          aria-labelledby="privacy-title"
          className="privacy-panel"
          hidden={!privacyOpen}
          id="privacy-panel"
          role="region"
        >
          <div>
            <p className="eyebrow">YOUR DATA</p>
            <h2 id="privacy-title" ref={privacyHeadingRef} tabIndex={-1}>
              Privacy, in plain language
            </h2>
            <p>
              This screen needs no account and stores no personal information.
              The example uses fictional details and stays in this browser. PDF
              handling, reusable profiles, and on-device matching are not
              implemented yet.
            </p>
          </div>
          <button
            className="close-panel"
            onClick={() => setPrivacyOpen(false)}
            type="button"
          >
            Close
          </button>
        </aside>
      </main>

      <footer className="page-footer">
        <span>KagazMukt</span>
        <span>Prepare with care. You stay in control.</span>
      </footer>
    </div>
  )
}

export default App
