# Build status

## Step 00 — Preflight

- [x] Verify the opened root is exactly `D:\KagazMukt`.
- [x] Check root and parent filenames, including hidden entries; the project root was empty.
- [x] Check for a parent Git repository; none existed.
- [x] Check Git, Node, and npm: Git `2.53.0.windows.2`, Node `v24.19.0`, npm `11.17.0`.
- [x] Initialize an independent local Git repository on `main`; no remote was added.
- [x] Create `AGENTS.md`, `docs/PRODUCT.md`, and this status file.
- [x] Verify all three documents exist and the normalized Git root is `D:\KagazMukt`.

### Choices

- Keep the installed Node 24 LTS line. It is supported and its installed version meets Vite's current Node requirement (`20.19+` or `22.12+`). Recheck the Vite guide when scaffolding.
- No app scaffold, dependencies, personal data, or external services were added in this step.
- References: [Node.js release schedule](https://nodejs.org/en/about/previous-releases) and [Vite getting started](https://vite.dev/guide/).

### Checks

- Commands run: `git --version`, `node --version`, `npm.cmd --version`, `git rev-parse --show-toplevel`, `git init --initial-branch=main`.
- Result: `PASS`. The final Git-root check normalizes Git's slash-formatted output and matches `D:\KagazMukt`; all three required files exist.

### Blockers

- None.

### Outcome

- Step 01 was started only after the user requested it.

## Step 01 — Scaffold the website

- [x] Generate React + TypeScript with Vite in an isolated temporary child; copy only selected files and remove that child afterward.
- [x] Preserve the Step 00 documents and the existing local Git repository.
- [x] Pin compatible dependencies and generate `package-lock.json`.
- [x] Enable strict TypeScript and `noUncheckedIndexedAccess`.
- [x] Configure ESLint, Vitest, jsdom, and Testing Library.
- [x] Add an accessible KagazMukt first screen and a passing render test.
- [x] Add the requested npm scripts, loopback-only dev/preview hosts, README, and ignore rules.
- [x] Run full verification and open the local page to confirm its URL and title.

### Files

- Added: `.gitignore`, `README.md`, `eslint.config.js`, `index.html`, `package.json`, `package-lock.json`, `tsconfig.app.json`, `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts`, `src/App.css`, `src/App.test.tsx`, `src/App.tsx`, `src/index.css`, and `src/main.tsx`.
- Updated: `docs/STATUS.md`.
- Preserved: `AGENTS.md` and `docs/PRODUCT.md`.

### Choices

- Used the installed Node.js LTS `v24.19.0` and npm `11.17.0`; declared minimum engines `>=24.19.0` and `>=11.17.0`.
- Pinned React `19.3.1`, Vite `8.4.6`, TypeScript `6.0.3`, ESLint `10.17.0`, Vitest `5.1.2`, jsdom `31.3.0`, and Testing Library `16.3.3`, with exact compatible versions for their supporting packages. TypeScript 6 is used because the selected typescript-eslint release supports TypeScript `<6.1.0`.
- Vite development and preview bind to `127.0.0.1`. No test-only route or starter logo remains.
- Private document extensions, encrypted profile exports, local environment files, generated output, browser test traces, and editor caches are ignored. Synthetic fixture generators remain trackable.
- Playwright remains planned for the end-to-end testing step.

### Checks

- `npm.cmd run verify` — `PASS`: ESLint, TypeScript check, 1 Vitest file / 1 test, and production build all passed.
- Started with `npm.cmd run dev -- --host 127.0.0.1 --port 5173`.
- Browser check — `PASS`: `http://127.0.0.1:5173/`, title `KagazMukt | Paperwork, made lighter`, and the KagazMukt heading rendered.
- The development server is running; stop it with `Ctrl+C` in its PowerShell window.
- The temporary `.step01-scaffold` child was removed after selective copying.

### Blockers

- None.

### Next

- Step 02 — Data policy.

## Step 02 — Data and safety rules

- [x] Define schema-backed `Profile`, `FieldDescriptor`, `Candidate`, `ReviewDecision`, and `DocumentSession` models with bounded strings and explicit revisions.
- [x] Keep profile values out of field descriptors and model inputs; preserve supplied text without numeric coercion or name splitting.
- [x] Add a central fail-closed allowlist and prohibited-field policy for pre-match, post-match, manual mapping, and export.
- [x] Refuse hidden, prefilled, read-only, ambiguous PIN, guardian, emergency-contact, and unsupported fields with visible reasons.
- [x] Define review states and invalidate approvals/candidates on source, target, value, or mapping revision changes.
- [x] Reject stale asynchronous results by session ID and revision.
- [x] Document data flow, deletion behavior, and threats in `docs/SECURITY.md`.
- [x] Test policy priority, ambiguous labels, duplicate labels, changed values, missing values, stale events, and approval/export gates.

### Files

- Added: `docs/SECURITY.md`, `src/domain/schema.ts`, `src/domain/schema.test.ts`, `src/policy/field-policy.ts`, `src/policy/field-policy.test.ts`, `src/policy/revision-policy.ts`, `src/policy/review-policy.ts`, `src/policy/review-policy.test.ts`, and `src/test-support/fixtures.ts`.
- Updated: `package.json`, `package-lock.json`, and this status file.
- Preserved: the existing Step 00 and Step 01 files and the local Git state.

### Choices

- Added Zod `4.6.7` for strict runtime validation and schema-derived TypeScript types.
- Profile values, including phone and postal values, stay strings. Full names are never split; given/family values must be supplied separately.
- Matching inputs contain only stable IDs, a field kind, and labels. Candidates contain field IDs, a bounded score, method, and revision stamp, never profile values.
- A source, target, value, or mapping change conservatively resets all decisions to pending and clears candidates.
- `docs/SECURITY.md` distinguishes the policy implemented now from future PDF parsing, model runtime, encrypted profile storage, and export controls that still need integration.

### Checks

- `npm.cmd run verify` — `PASS`: ESLint, TypeScript, 4 Vitest files / 40 tests, and production build all passed.
- Step 01 baseline was rerun before changes: `npm.cmd run verify` — `PASS`.
- Exact PowerShell verification commands:

  ```powershell
  Set-Location 'D:\KagazMukt'
  npm.cmd run verify
  ```

### Blockers

- None.

### Next

- Step 03 — Design.

## Step 03 — Design the first screen

- [x] Replace the placeholder with an original, responsive KagazMukt visual identity using warm paper, deep ink, teal actions, and restrained amber review status.
- [x] Add reusable color, spacing, radius, focus, and type tokens with a system-font stack and reduced-motion support.
- [x] Add the requested headline, one-line workflow, primary sample action, and quiet privacy link.
- [x] Show a fictional application preview with source, destination, suggested mapping, and an explicit "Needs your review" decision after opening the sample.
- [x] Add a concise accessible privacy panel that distinguishes current behavior from features not yet implemented.
- [x] Test both actions, status announcements, keyboard Escape, and focus return.
- [x] Inspect desktop and phone layouts in the browser and fix narrow-screen horizontal overflow.

### Files

- Updated: `src/App.tsx`, `src/App.css`, `src/index.css`, `src/App.test.tsx`, and this status file.
- No dependencies added.

### Choices

- Used local system font fallbacks, including Noto Sans and Noto Sans Devanagari; no remote font or script was added.
- Sample details remain fictional and are revealed only after "Try a sample". The preview marks the value as needing review and does not present an approval action or submission control.
- The privacy panel says only that the current screen needs no account and stores no personal information. It explicitly notes that PDF handling, reusable profiles, and on-device matching are not implemented yet.
- The privacy link expands a region, moves focus to its heading, closes with Escape or its Close button, and returns focus to the link.
- Removed the fixed 320px minimum width after browser inspection found horizontal overflow when the desktop browser reserved a scrollbar at a 320px viewport.

### Checks

- `npm.cmd run verify` — `PASS`: ESLint, TypeScript, 4 Vitest files / 42 tests, and production build all passed.
- Browser — `PASS`: title and sample flow inspected at 1440px desktop and 390px phone widths; the one-column phone layout and two-column desktop layout rendered without horizontal overflow.
- Browser — `PASS`: the 320px narrow viewport, including the open privacy panel, had no horizontal overflow.
- Keyboard — `PASS`: Tab moved from the sample button to the privacy link; Enter opened the panel and focused its heading; Escape closed it and returned focus to the link. Reduced-motion emulation reduced the primary action transition to `0.01ms`.
- Not tested: physical mobile devices, other browser engines, and assistive-technology screen-reader output.
- Exact PowerShell verification commands:

  ```powershell
  Set-Location 'D:\KagazMukt'
  npm.cmd run verify
  ```

### Blockers

- None.

### Next

- Step 04 — Demo.

## Step 04 — Build the first working demo

- [x] Add an isolated, typed fictional student workshop form and a general event registration example.
- [x] Show source facts, destination preview, explicit example mappings, proposed values, and explanations.
- [x] Add per-field Approve, Edit, Skip, and Undo controls; edits affect only the selected sample form.
- [x] Keep missing phone, ambiguous “Year,” and prohibited signature fields blank with visible reasons.
- [x] Add state-derived progress and a review summary with approved values and unfilled fields.
- [x] Add reset for both examples and tests for keyboard activation, editing, skip, reset, and session isolation.
- [x] Inspect desktop and phone layouts in the browser and verify no horizontal overflow.

### Files

- Updated: `package.json`, `package-lock.json`, `src/App.tsx`, `src/App.css`, `src/App.test.tsx`, `src/index.css`, and this status file.
- Added: `src/demo/demo-data.ts`, `src/demo/demo-state.ts`, `src/demo/DemoWorkspace.tsx`, and `src/demo/DemoWorkspace.css`.

### Choices

- Added `@testing-library/user-event` as a test-only dependency for realistic keyboard and interaction tests.
- Kept two synthetic sample profiles in separate in-memory session state. Editing or approving values never changes either source profile; reset restores both samples.
- All fixture mappings are labelled as examples, not AI-generated. Missing phone values are not invented. Ambiguous “Year” and signature fields stay blocked; they cannot be approved or edited into the preview.
- The review summary reflects current decisions and names each field still blank. The demo has no download or submit action.

### Checks

- `npm.cmd run verify` — `PASS`: ESLint, TypeScript, 4 Vitest files / 44 tests, and production build all passed.
- Browser — `PASS`: `http://127.0.0.1:5173/`, title `KagazMukt | Paperwork, made lighter`; the live sample was inspected at 320px, 390px, and 1440px with no horizontal overflow.
- Browser interaction — `PASS`: approving the fictional full name updated the preview and state announcement; the summary showed 1 approved and 5 still blank, including the missing phone and blocked fields.
- Exact PowerShell verification commands:

  ```powershell
  Set-Location 'D:\KagazMukt'
  npm.cmd run verify
  npm.cmd run dev
  ```

- The existing loopback development server is running at `http://127.0.0.1:5173/`; stop it with `Ctrl+C` in its PowerShell window.
- Not tested: Playwright end-to-end automation, physical mobile devices, other browser engines, and assistive-technology screen-reader output.

### Blockers

- None for Step 04. PDF intake, reusable profiles, actual matching/AI, and export are future steps and are not represented as implemented.

### Next

- Step 05 — Profile.

## Checklist

- [x] 00 preflight
- [x] 01 scaffold
- [x] 02 data policy
- [x] 03 design
- [x] 04 demo
- [ ] 05 profile
- [ ] 06 encrypted file
- [ ] 07 PDF intake
- [ ] 08 fields
- [ ] 09 matching
- [ ] 10 on-device AI
- [ ] 11 review
- [ ] 12 export
- [ ] 13 source import
- [ ] 14 polish
- [ ] 15 security
- [ ] 16 end-to-end tests
- [ ] 17 release build
- [ ] 18 staging
- [ ] 19 production

Optional 20–22 are separate extension work.
