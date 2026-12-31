import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import './App.css'
import DemoWorkspace from './demo/DemoWorkspace'
import ProfileWorkspace from './profile/ProfileWorkspace'
import { usePrivateSession } from './profile/usePrivateSession'

function App() {
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [profileViewOpen, setProfileViewOpen] = useState(false)
  const [pdfOpenRequest, setPdfOpenRequest] = useState(0)
  const [clearConfirmationOpen, setClearConfirmationOpen] = useState(false)
  const [clearAnnouncement, setClearAnnouncement] = useState('')
  const privateSession = usePrivateSession()
  const privacyLinkRef = useRef<HTMLAnchorElement>(null)
  const privacyHeadingRef = useRef<HTMLHeadingElement>(null)
  const clearCancelRef = useRef<HTMLButtonElement>(null)
  const clearConfirmRef = useRef<HTMLButtonElement>(null)
  const clearTriggerRef = useRef<HTMLElement | null>(null)
  const wasPrivacyOpen = useRef(false)
  const wasClearConfirmationOpen = useRef(false)

  useEffect(() => {
    if (privacyOpen) {
      privacyHeadingRef.current?.focus()
    } else if (wasPrivacyOpen.current) {
      privacyLinkRef.current?.focus()
    }

    wasPrivacyOpen.current = privacyOpen
  }, [privacyOpen])

  useEffect(() => {
    if (clearConfirmationOpen) {
      clearCancelRef.current?.focus()
    } else if (wasClearConfirmationOpen.current) {
      clearTriggerRef.current?.focus()
    }

    wasClearConfirmationOpen.current = clearConfirmationOpen
  }, [clearConfirmationOpen])

  function handlePrivacyKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && privacyOpen) {
      setPrivacyOpen(false)
    }
    if (event.key === 'Escape' && clearConfirmationOpen) {
      setClearConfirmationOpen(false)
    }
    if (event.key === 'Tab' && clearConfirmationOpen) {
      const cancelButton = clearCancelRef.current
      const confirmButton = clearConfirmRef.current
      if (
        cancelButton !== null &&
        confirmButton !== null &&
        ((event.shiftKey && document.activeElement === cancelButton) ||
          (!event.shiftKey && document.activeElement === confirmButton))
      ) {
        event.preventDefault()
        const targetButton = event.shiftKey ? confirmButton : cancelButton
        targetButton.focus()
      }
    }
  }

  function requestClearSession() {
    setClearAnnouncement('')
    if (privateSession.hasPrivateWork) {
      clearTriggerRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null
      setClearConfirmationOpen(true)
      return
    }

    privateSession.clearSession()
    setClearAnnouncement('The empty private session was reset.')
  }

  function confirmClearSession() {
    privateSession.clearSession()
    privateSession.revealPrivateValues()
    setClearConfirmationOpen(false)
    setClearAnnouncement(
      'Private profile, document, and form state cleared. A new empty session is ready.',
    )
  }

  function leavePrivateWorkspace() {
    privateSession.hidePrivateValues()
    setProfileViewOpen(false)
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <span className="wordmark">KagazMukt</span>
        <div className="topbar-tools">
          <p className="topbar-note">A calmer way to handle paperwork</p>
          <nav aria-label="Main navigation" className="app-navigation">
            <button
              aria-current={!profileViewOpen ? 'page' : undefined}
              className="navigation-button"
              onClick={leavePrivateWorkspace}
              type="button"
            >
              Try a sample
            </button>
            <button
              aria-current={profileViewOpen ? 'page' : undefined}
              className="navigation-button"
              onClick={() => {
                privateSession.revealPrivateValues()
                setPrivacyOpen(false)
                setProfileViewOpen(true)
              }}
              type="button"
            >
              My profile
            </button>
          </nav>
        </div>
      </header>

      <main
        className="main-content"
        id="main"
        onKeyDown={handlePrivacyKeyDown}
      >
        <section
          aria-labelledby="hero-title"
          className="workspace"
          hidden={profileViewOpen}
        >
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
              <button
                className="profile-link"
                onClick={() => {
                  privateSession.revealPrivateValues()
                  setPrivacyOpen(false)
                  setProfileViewOpen(true)
                }}
                type="button"
              >
                Create a private profile
              </button>
              <button
                className="profile-link"
                onClick={() => {
                  privateSession.revealPrivateValues()
                  setPrivacyOpen(false)
                  setProfileViewOpen(true)
                  setPdfOpenRequest((request) => request + 1)
                }}
                type="button"
              >
                Open blank PDF
              </button>
            </div>
          </div>
          <DemoWorkspace />
        </section>

        <div className="private-workspace-shell">
          <div
            aria-hidden={privateSession.isCurtained || undefined}
            className="private-workspace-content"
            hidden={!profileViewOpen}
            inert={privateSession.isCurtained}
          >
            <ProfileWorkspace
              onDraftHasChanges={privateSession.setDraftHasChanges}
              onDocumentWorkChange={privateSession.setDocumentWork}
              onHidePrivateValues={privateSession.hidePrivateValues}
              onOpenPdfRequest={pdfOpenRequest}
              onRequestClear={requestClearSession}
              onSave={privateSession.saveProfile}
              onReplaceProfile={privateSession.saveProfile}
              profile={privateSession.profile}
              sessionResetRevision={privateSession.sessionResetRevision}
            />
          </div>
          {profileViewOpen && privateSession.isCurtained && (
            <section
              aria-label="Privacy curtain"
              className="privacy-curtain"
              role="region"
            >
              <strong>Private workspace hidden</strong>
              <p>
                Private profile and PDF preview are covered. Reveal them only
                when you are ready to continue on this device.
              </p>
              <button
                className="curtain-button"
                onClick={privateSession.revealPrivateValues}
                type="button"
              >
                Show private workspace
              </button>
            </section>
          )}
        </div>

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
              The fictional sample and your private profile use separate
              in-memory state. Profile details are not written to browser
              storage or added to URLs by this app. Browser behaviour and
              extensions can still expose information. You can explicitly save
              or open a locally encrypted profile file; KagazMukt does not
              recover a lost passphrase. PDFs are parsed and previewed locally;
              a deterministic matcher suggests candidate profile keys, and a
              field's proposed profile value is shown only after you select
              that key. These rules are not AI and do not confirm correctness;
              review is still required.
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

        {clearAnnouncement && (
          <p aria-live="polite" className="sr-only" role="status">
            {clearAnnouncement}
          </p>
        )}

        {privateSession.sessionExpired && (
          <p aria-live="polite" className="session-expired-notice" role="status">
            Your private session expired after 15 minutes without activity.
            Profile, open document, and unsaved form work were cleared.
          </p>
        )}

        {privateSession.inactivityWarning && privateSession.hasPrivateWork && (
          <section
            aria-labelledby="inactivity-warning-title"
            className="session-warning"
            role="alert"
          >
            <h2 id="inactivity-warning-title">This private session is inactive</h2>
            <p>
              The profile, open PDF, and unsaved work will be cleared in one
              minute.
              Continue now to keep working in this tab.
            </p>
            <button onClick={privateSession.continueSession} type="button">
              Continue session
            </button>
          </section>
        )}

        {clearConfirmationOpen && (
          <div className="clear-confirmation-backdrop">
            <section
              aria-labelledby="clear-confirmation-title"
              aria-modal="true"
              className="clear-confirmation"
              role="alertdialog"
            >
              <h2 id="clear-confirmation-title" tabIndex={-1}>
                Clear this private session?
              </h2>
              <p>
                This removes the profile, open PDF, and unsaved work from the
                current app state. This cannot be undone. Nothing is saved for
                recovery.
              </p>
              <div className="clear-confirmation-actions">
                <button
                  onClick={() => setClearConfirmationOpen(false)}
                  ref={clearCancelRef}
                  type="button"
                >
                  Keep working
                </button>
                <button
                  className="confirm-clear"
                  onClick={confirmClearSession}
                  ref={clearConfirmRef}
                  type="button"
                >
                  Clear session
                </button>
              </div>
            </section>
          </div>
        )}
      </main>

      <footer className="page-footer">
        <span>KagazMukt</span>
        <span>Prepare with care. You stay in control.</span>
      </footer>
    </div>
  )
}

export default App
