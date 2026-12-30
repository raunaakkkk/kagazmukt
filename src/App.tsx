import './App.css'

function App() {
  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            K
          </span>
          <span>KagazMukt</span>
        </div>
        <span className="topbar-note">A more considered way to prepare</span>
      </header>

      <main className="welcome" aria-labelledby="welcome-title">
        <section className="welcome-card">
          <p className="eyebrow">PAPERWORK, MADE LIGHTER</p>
          <h1 id="welcome-title">KagazMukt</h1>
          <p className="welcome-copy">
            Prepare repeat forms with care. Review every detail before anything
            is exported.
          </p>
          <p className="review-note">
            <span className="review-mark" aria-hidden="true">
              <span />
            </span>
            You stay in control of every form.
          </p>
        </section>
      </main>
    </div>
  )
}

export default App
