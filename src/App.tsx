import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import './App.css'

const sampleName = 'Saanvi Iyer'

function App() {
  const [sampleOpened, setSampleOpened] = useState(false)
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
              <button
                className="primary-action"
                type="button"
                onClick={() => setSampleOpened(true)}
              >
                Try a sample
              </button>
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

            <p
              aria-atomic="true"
              aria-live="polite"
              className="action-status"
              role="status"
            >
              {sampleOpened
                ? 'Fictional sample opened locally. The suggested value still needs your review.'
                : ''}
            </p>
          </div>

          <section
            aria-labelledby="preview-title"
            className="document-preview"
          >
            <div className="preview-heading">
              <div>
                <p className="eyebrow">A FICTIONAL EXAMPLE</p>
                <h2 id="preview-title">Student application</h2>
              </div>
              <span className="document-type">Application form</span>
            </div>

            <div className="source-card">
              <div className="card-heading">
                <h3>From your details</h3>
                <span className="source-label">Sample profile</span>
              </div>
              <dl className="detail-row">
                <dt>Full name</dt>
                <dd>{sampleOpened ? sampleName : 'Try the sample to view'}</dd>
              </dl>
            </div>

            <div className="suggestion" aria-label="Suggested field match">
              <span className="suggestion-rule" aria-hidden="true" />
              <span className="suggestion-label">Suggested match</span>
              <span className="suggestion-mapping">
                Full name <span aria-hidden="true">→</span> Applicant name
              </span>
            </div>

            <div className="form-preview">
              <div className="card-heading">
                <h3>Application form</h3>
                <span className="page-label">Page 1</span>
              </div>
              <dl className="document-field">
                <dt>Applicant name</dt>
                <dd>
                  {sampleOpened
                    ? sampleName
                    : 'Suggested value will appear here'}
                </dd>
              </dl>
              <div className="review-decision">
                <span className="review-dot" aria-hidden="true" />
                <div>
                  <span className="decision-label">Review decision</span>
                  <strong>
                    {sampleOpened ? 'Needs your review' : 'Not reviewed'}
                  </strong>
                </div>
              </div>
            </div>

            <p className="preview-caption">
              Nothing is submitted. Every suggested value needs your review.
            </p>
          </section>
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
