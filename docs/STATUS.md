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

## Step 05 — Create the reusable profile

- [x] Add an accessible “My profile” screen with contact, address, and optional education groups using the approved profile schema.
- [x] Validate values after interaction and before saving; provide an error summary that focuses the invalid field.
- [x] Preserve international text, Unicode, long names, phone text, and postal-code leading zeroes; include a fictional India address example without a country-specific format requirement.
- [x] Keep the private profile separate from both fictional demo sessions and in application memory only.
- [x] Advance profile/session revisions on changed values, clear candidate work, and invalidate previous approvals.
- [x] Add a privacy curtain, confirmed session clearing, generic unload warning, page-hide clearing, and a 14-minute warning before the default 15-minute inactivity expiry.
- [x] Clear form state and reject stale async results on session reset or profile changes.
- [x] Test optional/missing values, maximum-length names, leading zeroes, Unicode, sample isolation, validation, invalidated approvals, inactivity, page restoration, and deletion.
- [x] Verify profile values are not written to browser storage or placed in URLs/history state.

### Files

- Added: `src/profile/ProfileWorkspace.tsx`, `src/profile/ProfileWorkspace.css`, `src/profile/ProfileWorkspace.test.tsx`, `src/profile/private-session-state.ts`, `src/profile/private-session-state.test.ts`, `src/profile/usePrivateSession.ts`, and `src/profile/usePrivateSession.test.tsx`.
- Updated: `src/App.tsx`, `src/App.css`, `src/App.test.tsx`, `eslint.config.js`, `docs/SECURITY.md`, and this status file.
- No dependencies added.

### Choices

- Kept a real private workspace separate from fictional demo sessions. This step does not pretend a PDF or form is open; local PDF intake and field suggestions remain future work.
- Profile values, draft fields, and private form state remain in React memory. No app storage, URL/query data, history state, telemetry, logs, value-bearing error text, or generated filenames were added.
- Any profile value change increments revisions, clears candidates, and resets review decisions to pending. Clear, page hide, and expiry increment the session revision and remove profile and form state.
- The inactivity warning appears at 14 minutes and offers “Continue session”; absent activity, clearing happens at 15 minutes. A privacy curtain covers the private screen on request and when the page is hidden.
- `autocomplete="off"` and disabled spell-check are best-effort browser hints, not a guarantee against browser settings or extensions. The UI states this limitation.
- Excluded only the workspace-generated `.github/modernize/.runtime/` subtree from ESLint discovery after it caused unrelated lint errors; it is not application source.

### Checks

- `npm.cmd run verify` — `PASS`: ESLint, TypeScript, 7 Vitest files / 57 tests, and production build all passed.
- Profile tests cover optional empty data; 500-character and rejected 501-character names; Unicode and leading-zero preservation; independent demo data; validation and error focus; revision invalidation; storage, URL, and history checks; confirmation, curtain, deletion, inactivity warning/expiry/continue, pagehide, and persisted-page restoration.
- Browser — `PASS`: profile screen rendered at 320px, 390px, and 1440px with no horizontal overflow. A synthetic profile was saved, curtained/revealed, confirmed cleared, and its visible fields became empty.
- Browser — `PASS`: navigating away and returning did not restore a saved synthetic profile; its fields were empty and the profile value was absent from the URL.
- Browser — `PASS`: page title remained `KagazMukt | Paperwork, made lighter`; the profile stayed on the same URL.
- Exact PowerShell verification commands:

  ```powershell
  Set-Location 'D:\KagazMukt'
  npm.cmd run verify
  npm.cmd run dev
  ```

- Not tested: a full automated Playwright E2E suite, physical devices, other browser engines, and screen-reader output. The browser-debug helper could not launch its separate Chromium binary; the existing integrated browser was used for the manual UI checks instead.

### Blockers

- None for Step 05. Profile values remain memory-only; user-controlled encrypted profile files are Step 06.

### Next

- Step 06 — Encrypted profile file.

## Step 06 — Save a private profile file

- [x] Add explicit encrypted-profile save and open actions, using only allowlisted profile values in a strict versioned payload.
- [x] Use the maintained `age-encryption` browser package in a dedicated one-operation worker; keep its default scrypt work factor and authenticated decryption.
- [x] Require a 20-character passphrase and confirmation for saving; allow paste/password managers and explain that lost passphrases cannot be recovered.
- [x] Bound encrypted input, header parsing, worker responses, and decoded plaintext; reject unsupported age headers, versions, and unknown payload keys.
- [x] Decrypt and validate before showing masked changes; replace the profile only after explicit confirmation.
- [x] Cancel pending work on user cancellation or profile revision changes; clear passphrase inputs and terminate the worker after completion or cancellation.
- [x] Test real-library encryption/decryption, wrong passphrases, size/header/schema rejection, worker cancellation, UI replacement, passphrase confirmation, and encrypted-only download bytes.
- [x] Document data flow, deletion behavior, downloaded-file handling, and remaining cryptographic/resource risks in `docs/SECURITY.md`.

### Files

- Added: `src/profile/profile-file.ts`, `src/profile/profile-file.test.ts`, `src/profile/profile-crypto-messages.ts`, `src/profile/profile-crypto.ts`, `src/profile/profile-crypto.worker.ts`, and `src/profile/profile-crypto.test.ts`.
- Updated: `package.json`, `package-lock.json`, `src/profile/ProfileWorkspace.tsx`, `src/profile/ProfileWorkspace.css`, `src/profile/ProfileWorkspace.test.tsx`, `src/App.tsx`, `src/App.test.tsx`, `README.md`, `docs/SECURITY.md`, and this status file.

### Choices

- Pinned `age-encryption@0.4.0`; its documented browser API supports passphrase-encrypted age files. The app uses the library's unchanged default scrypt work factor 18 and does not implement its own cryptography or a plaintext fallback.
- The app accepts only its bounded age v1 profile format with one scrypt stanza and work factor 18. Ciphertext is capped at 128 KiB and decoded plaintext at 16 KiB; the strict versioned schema rejects unknown keys. Invalid, oversized, unsupported, or undecryptable files do not change the current profile.
- The profile payload contains only the allowlisted profile values and format/version markers. It excludes forms, PDFs, source text, filenames, matches, review history, and app metadata. The neutral suggested name is `profile.km.age`.
- Save requires a passphrase of at least 20 characters plus confirmation. Passphrases are not persisted, transmitted, logged, or included in errors or filenames. The app does not score passphrase strength or recover lost passphrases.
- Decryption and encryption run in a dedicated terminable worker, one operation at a time. Cancellation and profile-revision changes terminate pending work. Worker termination does not guarantee memory erasure or provide an operating-system resource sandbox.
- Work factor 18 still needs roughly 256 MiB of scrypt memory. The library permits up to work factor 20 (roughly 1 GiB); strict header preflight prevents an untrusted file from selecting that larger cost. A browser can still become resource-constrained.

### Checks

- `npm.cmd run verify` — `PASS`: ESLint, TypeScript, 9 Vitest files / 69 tests, and the production build all passed.
- Real-library tests — `PASS`: synthetic profile round-trip through `age-encryption`, incorrect passphrase rejection, unsupported/oversized input rejection, strict schema/version validation, and worker cancellation.
- Browser — `PASS`: the real bundled worker/library encrypted and decrypted a synthetic profile; the UI displayed masked changes and replaced the profile only after confirmation. Dialog focus and Escape focus return worked. No horizontal overflow at 320px, 390px, or 1440px.
- Privacy tests — `PASS`: encrypted download bytes did not contain the synthetic profile value or passphrase; the test also verified no storage write or URL/history-state change.
- Browser download caveat: the integrated browser did not expose a Playwright download event, so the physical Downloads-folder result was not independently inspected. The browser flow produced an encrypted Blob, used the neutral filename, and revoked its object URL; the captured ciphertext was round-tripped through the real worker. The UI test independently verifies the download link and ciphertext bytes.
- Exact PowerShell verification commands:

  ```powershell
  Set-Location 'D:\KagazMukt'
  npm.cmd run verify
  ```

### Blockers

- None for Step 06. The documented scrypt memory demand, browser/process memory limitations, and inability to guarantee secure memory erasure remain risks, not mitigations.

### Next

- Step 07 — PDF intake.

## Step 07 — Secure PDF intake and preview

- [x] Add a polished PDF dropzone and accessible file picker with reading/checking progress, cancel, retry, replace, remove, and current/empty/error states.
- [x] Pin and bundle the maintained `pdfjs-dist@6.5.438` release with its local worker; process PDF bytes entirely in the browser.
- [x] Reject wrong file types, oversized files, invalid headers, malformed or unsupported PDFs, encrypted PDFs, excessive page/widget counts, attachments, signatures, JavaScript/open actions, and unsupported active annotations.
- [x] Disable XFA, PDF scripting/viewer behavior, annotation rendering, range/stream/autofetch, worker fetch, offscreen canvas, and WASM in PDF.js loading options.
- [x] Enforce 10 MiB, 15 pages, 250 widgets, 8 megapixels per page, one active operation, 30-second intake, and 15-second render limits.
- [x] Render the accepted PDF on a canvas with page navigation, zoom, fit-to-width, responsive layout, current-page status, and retry/page cleanup.
- [x] Count an open PDF as private work; cancel stale intake/render work, reject rejected replacements, clear document state on session clear/pagehide/inactivity, and release document tasks and canvas references.
- [x] Verify synthetic PDF fixtures through the real browser PDF.js worker and add focused Vitest coverage for intake, replacement, cancellation, private-work expiry, and canvas/page limits.
- [x] Update the threat model and data-flow documentation for local PDF processing, downloaded files, shared devices, compromised hosting, browser extensions, and resource limitations.

### Files

- Added: `src/pdf/pdf-intake.ts`, `src/pdf/pdf-intake.test.ts`, `src/pdf/PdfWorkspace.tsx`, `src/pdf/PdfWorkspace.css`, `src/pdf/PdfWorkspace.test.tsx`, and `src/test-support/pdf-fixtures.ts`.
- Updated: `package.json`, `package-lock.json`, `src/App.tsx`, `src/App.test.tsx`, `src/profile/ProfileWorkspace.tsx`, `src/profile/ProfileWorkspace.test.tsx`, `src/profile/usePrivateSession.ts`, `src/profile/usePrivateSession.test.tsx`, `docs/SECURITY.md`, and this status file.

### Choices

- Pinned `pdfjs-dist@6.5.438`, the current maintained release confirmed in npm metadata. The PDF.js worker URL is bundled by Vite, so document parsing and preview do not require a document network request.
- Rejected replacements preserve the previously accepted document and canvas. Accepted replacements invalidate the old document, cancel active render tasks, and destroy the old PDF.js task.
- PDF bytes and names remain in memory only. They are not copied to URL parameters, browser storage, telemetry, logs, or generated filenames. The app creates no PDF object URL.
- PDF.js limits implement file/page/widget/canvas/time checks, but they are application and parser limits, not an OS-level memory sandbox or a strict cumulative heap limit.
- Field extraction, field mapping, manual placement, matching, AI runtime, and PDF export are not implemented in this step.

### Checks

- `npm.cmd run verify` — `PASS`: ESLint, strict TypeScript, 11 Vitest files / 80 tests, and the production build all passed.
- Real-worker browser checks — `PASS`: synthetic valid one-page and multipage PDFs rendered locally. A 3-page fixture supported next-page navigation and canvas rendering.
- Safety browser checks — `PASS`: signatures, JavaScript, open actions, attachments, 16 pages, 251 widgets, malformed headers, wrong MIME/type, and a 10 MiB+ file were rejected. Rejected replacements preserved the existing valid 3-page document.
- Cancellation browser check — `PASS`: cancelling a 15-page/250-widget local intake terminated the PDF worker and did not replace or destroy the existing accepted document.
- Privacy browser checks — `PASS`: no external document requests were observed, URLs remained unchanged, and browser `localStorage` and `sessionStorage` had no new keys. An open PDF remained private work and participated in clear/session-expiry state.
- Browser layout — `PASS`: inspected at 1440px, 390px, and 320px. The document viewport remained inside the page; the document root had no horizontal overflow at 320px or larger widths. The PDF canvas is vertically/sideways scrollable inside the viewer.
- Browser interaction — `PASS`: the “Open blank PDF” action opened the workspace, valid PDF canvases rendered, and desktop/mobile controls remained reachable.
- Automated browser limitation: this run used the integrated browser automation session rather than a separate Playwright/E2E runner. Physical mobile devices, Safari/Firefox, and assistive-technology screen-reader output were not tested.
- Exact PowerShell verification commands:

  ```powershell
  Set-Location 'D:\KagazMukt'
  npm.cmd run verify
  npm.cmd run dev -- --host 127.0.0.1 --port 5173
  ```

### Manual verification checklist

1. Open `http://127.0.0.1:5173/`.
2. Choose **Open blank PDF**, then select or drag a harmless blank PDF under 10 MiB.
3. Confirm the canvas renders, next/previous page works, zoom/fit controls work, and no network document request is made.
4. Try a signed, attached, scripted, encrypted, or malformed PDF and confirm it is rejected while an existing valid PDF remains open.
5. Try **Remove PDF**, then confirm the workspace returns to the open-PDF dropzone.
6. Open a PDF, choose **Hide private values**, confirm the curtain covers it, reveal it, then use **Clear session** and confirm document state is removed.
7. Repeat at a 320px or 390px viewport and confirm no root-page horizontal scroll or control clipping.

### Blockers

- None for Step 07.
- Remaining limitation: PDF.js cannot provide a strict process-wide heap or decompression bomb limit. Complex documents can still consume browser resources; PDF.js parser defects remain a supply-chain/runtime risk. Cancellation and cleanup do not guarantee memory zeroization.
- Remaining limitation: digital signatures and file attachments are detected by PDF.js metadata/annotations but the PDF format is complex; unknown/unsupported active structures must be rechecked as PDF.js and browser APIs evolve.
- Remaining limitation: reviewed field extraction/manual placement is covered by Step 08 below; matching and PDF export remain future work.

### Next

- Step 08 — Extract and label PDF fields. Completed in the section below.

## Step 08 — Detect fields and place text

- [x] Read PDF.js widget annotations and page text content locally; keep stable page/widget identity, label source, nearby context, geometry, type, maximum length, and required state.
- [x] Show only blank, visible, unlocked, writable single-line text widgets as eligible; visibly mark unknown/conflicting labels and unsupported controls, and apply the shared policy to all detected and manual labels.
- [x] Group widgets only by shared PDF field identity; keep unrelated fields with identical labels distinct.
- [x] Add reviewed manual text areas for approved profile keys, with typed labels, required visual confirmation, pointer placement/movement, keyboard nudging/resizing, removal, and undo.
- [x] Use the shared PDF.js viewport transform for crop offsets, rotation, zoom, device-pixel rendering, page switching, and page-bound rectangle clipping.
- [x] Show a local canvas close-up beside the typed label; it displays page pixels only and does not use OCR or infer fields from blank lines.
- [x] Add synthetic rotated/multipage and repeated-widget fixtures and focused field/placement tests; replacing a PDF clears the prior targets and placements.
- [x] Update the data-flow and security notes for bounded field metadata, visual confirmation, and local close-up rendering.

### Files

- Added: `src/pdf/pdf-fields.ts` and `src/pdf/pdf-fields.test.ts`.
- Updated: `src/pdf/pdf-intake.ts`, `src/pdf/PdfWorkspace.tsx`, `src/pdf/PdfWorkspace.css`, `src/pdf/PdfWorkspace.test.tsx`, `src/test-support/pdf-fixtures.ts`, `src/App.tsx`, `src/App.test.tsx`, `src/profile/ProfileWorkspace.tsx`, `docs/SECURITY.md`, and this status file.

### Choices

- PDF.js annotations and text items are untrusted metadata. Label evidence prefers accessible titles, then meaningful field names, then bounded nearby text; generated generic names remain unknown. Unknown or conflicting evidence requires review and cannot enable a target.
- Repeated widgets group by a nonempty PDF field name; empty names remain separate by widget identity. The same visible label is not sufficient to merge fields.
- Manual areas remain geometry plus a typed label and allowlisted profile-field ID. Every manual area requires explicit visual confirmation and passes the existing field policy; it does not fill or approve a value.
- Scanned PDFs are visual templates only. The close-up is cropped from the existing local preview canvas; no OCR or blank-line inference is performed.
- The PDF point/viewport affine transform is used for preview geometry and pointer/keyboard placement. Export must reuse this transform in Step 12.

### Checks

- Focused tests — `PASS`: `npm.cmd test -- src/pdf/pdf-fields.test.ts src/pdf/PdfWorkspace.test.tsx --reporter=dot`; 2 files / 13 tests passed.
- TypeScript — `PASS`: `npm.cmd run typecheck`.
- Full verification — `PASS`: `npm.cmd run verify`; ESLint, TypeScript, 12 Vitest files / 88 tests, and the production build passed.
- Real PDF.js browser check — `PASS`: a synthetic no-widget PDF showed zero detected fields. A two-page PDF with 90° and 270° rotations and three widgets parsed through the bundled worker; the two same-identity email widgets appeared as two shared placements, while an identifier field remained unsupported by policy.
- Browser placement check — `PASS`: a manual email area was added on the rotated second page, shown in the local pixel close-up, moved by arrow key, resized with Shift+arrow, and remained within the page. Zoom and page navigation updated the preview and field overlay.
- Responsive browser check — `PASS`: inspected at 1440px, 390px, and 320px. The page had no horizontal overflow and PDF controls remained within the viewport.
- Automated browser limitation: validation used the integrated browser rather than a separate Playwright/E2E runner. Physical mobile devices, Safari/Firefox, and assistive-technology screen-reader output were not tested.
- Exact PowerShell verification commands:

  ```powershell
  Set-Location 'D:\KagazMukt'
  npm.cmd run verify
  npm.cmd run dev -- --host 127.0.0.1 --port 5173
  ```

### Manual verification checklist

1. Open a blank PDF and select a harmless, synthetic or blank PDF containing empty text widgets.
2. Confirm field titles, page numbers, required/length metadata, shared widgets, and unsupported fields.
3. Use a rotated or scanned page; inspect the local close-up, type the visible label, select an allowed profile key, and confirm the printed label and empty region.
4. Place a text area; move with arrows, resize with Shift+arrow, remove it, and undo.
5. Replace the PDF and confirm all prior detected fields and manual areas are gone.
6. Repeat at 320px or 390px and confirm the document can be inspected without page-level horizontal overflow.

### Blockers

- None identified. PDF metadata and nearby text can still be misleading; users must visually confirm every manual label and region. No OCR, matching, or export is included in this step.
- The production build reports Vite's existing large JavaScript chunk advisory (>500 kB after minification); the build completed successfully and this step did not add a dependency.

### Next

- Step 09 — Deterministic field matching. Completed below.

## Step 09 — Match fields before using AI

- [x] Add one strict, pure deterministic matcher for sample forms and private PDFs. The matcher receives only normalized field metadata, section context, admissible field types, and available profile key names; unknown properties such as profile values are rejected.
- [x] Apply exact labels, conservative aliases, and contextual policy rules before any machine learning. PIN code requires postal/address context; completion year requires education context.
- [x] Return typed possible-match, missing-value, blocked-field, or unmatched-label results with a rule source and plain-language reason, never a confidence score.
- [x] Abstain or block ambiguous, repeated ambiguous, invisible, conflicting, unsupported, instruction-like, protected, and type-conflicting fields.
- [x] Resolve a profile value only after the user selects its candidate key, through the shared policy resolver. Selection does not approve the value.
- [x] Replace sample-only fixture mappings with results from the shared matcher; connect real PDF fields to the same rules using profile key names only.
- [x] Add 72 labeled synthetic cases spanning student applications, event sign-ups, and business forms, with separate 36-case tuning and held-out sets and at least 20 difficult cases.
- [x] Require zero protected suggestions and report correct matches, wrong suggestions, abstentions, and blocked fields separately for both evaluation splits.
- [x] Extend focused tests for aliases, context, protected/instruction-like labels, key selection, value-resolution boundaries, session isolation, contextual review/export, and real-PDF candidate display.

### Files

- Added: `src/matching/field-matcher.ts`, `src/matching/field-matcher.evaluation.ts`, and `src/matching/field-matcher.test.ts`.
- Updated: `src/domain/schema.ts`, `src/policy/field-policy.ts`, `src/policy/field-policy.test.ts`, `src/policy/review-policy.test.ts`, `src/demo/demo-data.ts`, `src/demo/demo-state.ts`, `src/demo/DemoWorkspace.tsx`, `src/demo/DemoWorkspace.css`, `src/pdf/PdfWorkspace.tsx`, `src/pdf/PdfWorkspace.css`, `src/pdf/PdfWorkspace.test.tsx`, `src/profile/ProfileWorkspace.tsx`, `src/App.tsx`, `src/App.test.tsx`, `docs/SECURITY.md`, and this status file.

### Choices

- Added no dependencies. The matcher reuses the existing policy and profile schemas; matching state carries only key names and candidate metadata, never profile values.
- Both sample forms and inspected PDF fields call the same matcher. Candidate values remain hidden until the user selects a proposed key; value resolution rechecks the field policy. An unresolved label stays blank, and a selected candidate is still not an approval.
- Generic “Year” and “Name,” protected categories, conflicting/invisible evidence, and instruction-like text do not receive a candidate. Unsupported meanings require manual review. There is no AI or embedding model in this step.
- Added optional section context to field descriptors so contextual policy decisions continue to be enforced during value resolution, review, and export.
- Evaluation remains synthetic and deterministic: tuning and held-out fixtures are separate source sets, not live-form accuracy claims.

### Checks

- `npm.cmd run verify` — `PASS`: ESLint, strict TypeScript, 13 Vitest files / 106 tests, and the production build passed.
- Evaluation — `PASS`: tuning: 20 correct matches, 0 wrong suggestions, 6 abstentions, 9 blocked fields, 0 protected suggestions, and 1 correctly identified missing value (9 protected fixtures). Held-out: 14 correct matches, 0 wrong suggestions, 3 abstentions, 19 blocked fields, 0 protected suggestions (19 protected fixtures).
- Focused Step 09 tests — `PASS`: matcher, field policy, review policy, sample UI, and PDF UI; 5 files / 62 tests.
- Browser inspection — `NOT RUN`: the browser tool could not launch because its local Playwright Chromium executable is not installed. No browser package or browser binary was installed as part of this step.
- The production build still reports the existing large-chunk advisory (>500 kB after minification); the build completed successfully.
- Exact PowerShell commands:

  ```powershell
  Set-Location 'D:\KagazMukt'
  npm.cmd run verify
  npm.cmd run dev -- --host 127.0.0.1 --port 5173
  ```

### Manual verification checklist

1. In **Try a sample**, confirm the candidate rows for “Full name” and “Email address” ask you to select a key before showing the proposed field value. The fictional source-facts panel remains visible as part of the sample.
2. Select a key, review its displayed value, then approve it and confirm only that reviewed value appears in the sample preview.
3. Confirm the missing sample phone value stays blank, “Year” requires manual review, and “Signature” is blocked.
4. Switch to the event sample and verify its choices are independent; reset both examples.
5. In **My profile**, enter only synthetic data and open a blank PDF with an empty “Email address” widget. Confirm its candidate is visible but its profile value appears only after selecting the key.
6. Try an ambiguous, unsupported, conflicting, or protected PDF label and confirm no candidate key appears.

### Blockers and limitations

- No implementation or verification blocker. Interactive browser inspection remains unverified because the local Playwright browser executable is missing; the full automated verification passed.
- The matcher is conservative and English-label focused. It may abstain on valid but unfamiliar or multilingual labels; it does not use embeddings, establish correctness, approve values, or export PDFs.
- Synthetic evaluation counts describe only the authored tuning and held-out cases; they are not a correctness guarantee for arbitrary forms.

### Next

- Step 10 — Add a real on-device embedding model only for uncertain English labels; preserve the value-free matching boundary.

## Step 10 — Run real AI on the device

- [x] Add an explicit opt-in CPU/WASM sentence-embedding path for eligible unresolved English labels; deterministic rules still run first.
- [x] Pin Transformers.js, ONNX Runtime, the Apache-2.0 MiniLM model revision, approved asset paths, sizes, sources, and SHA-256 digests.
- [x] Add a reproducible asset preparation command with bounded downloads, HTTPS-only approved redirects, package-version checks, digest verification, and a final ready marker.
- [x] Run inference in a dedicated worker with local-only loading, fixed key descriptions, mean pooling, normalized vectors, explicit local WASM paths, cancellation, timeout, retry, and rules-only fallback.
- [x] Keep profile values, PDF bytes, nearby PDF context, and arbitrary free-form content out of the embedding request; reapply hard policy before suggesting a key and during review/value resolution.
- [x] Require explicit user key selection and review. AI never approves or fills a value.
- [x] Tune thresholds using the separate synthetic development fixtures; evaluate a distinct held-out AI challenge set and the unchanged Step 09 held-out matcher set separately.
- [x] Verify actual browser inference against the production build and observe every request, including worker/model/WASM requests.
- [x] Add policy, request-shape, protected-fixture, cancellation, malformed-worker-result, retry, and review/export regression tests.

### Files

- Added: `models/embedding-assets.json`, `scripts/prepare-local-model.mjs`, `src/matching/local-embedding.ts`, `src/matching/local-embedding.worker.ts`, `src/matching/local-embedding.evaluation.ts`, `src/matching/local-embedding.test.ts`, and `src/matching/useLocalEmbedding.test.ts`.
- Updated: `.gitignore`, `eslint.config.js`, `package.json`, `package-lock.json`, `tsconfig.app.json`, `vite.config.ts`, `src/domain/schema.ts`, `src/matching/field-matcher.ts`, `src/matching/field-matcher.evaluation.ts`, `src/matching/field-matcher.test.ts`, `src/matching/useLocalEmbedding.ts`, `src/policy/field-policy.ts`, `src/policy/field-policy.test.ts`, `src/policy/review-policy.ts`, `src/policy/review-policy.test.ts`, `src/demo/demo-data.ts`, `src/demo/DemoWorkspace.tsx`, `src/pdf/PdfWorkspace.tsx`, `src/profile/usePrivateSession.ts`, `src/index.css`, `src/App.test.tsx`, `docs/SECURITY.md`, and this status file.
- Generated local-only assets: ignored `public/models/` model, tokenizer, WASM runtime files, and ready marker. No model binaries or temporary downloaded source files are tracked.

### Choices

- Added exact `@huggingface/transformers@4.4.0` (Apache-2.0) for in-browser feature-extraction pipelines and `onnxruntime-web@1.31.1` (MIT, locked transitively) for CPU/WASM inference.
- Pinned `Xenova/all-MiniLM-L6-v2` revision `751bff37182d3f1213fa05d7196b954e230abad9` (Apache-2.0). The approved model, tokenizer, and WASM assets total about 39 MB (37 MiB). No remote model code is executed.
- Configured the documented ONNX Runtime `onnxruntime-web-use-extern-wasm` export condition so the build does not emit an unnecessary unapproved 28.7 MB WASM variant. The worker loads only the digest-verified local runtime files from the manifest.
- Similarity thresholds are `0.49` minimum and `0.08` top-two margin, selected from the 10 tuning examples: they admit four expected matches with no incorrect tuning suggestions; five remaining eligible cases abstain and one organization label is ineligible. A similarity score is not a probability.
- The original 36-case Step 09 held-out set remains separately labeled; its “Date of birth” expected state was updated from unmatched to blocked to match the Step 10 hard policy. One baseline held-out label, “Attendee email address” (`h-11`), conflicts with a separate embedding evaluation label for the same text; the duplicate AI fixture was removed rather than counting it as correct. The original held-out result is reported against its existing expected label.
- npm install reported no known vulnerabilities. Install scripts for optional `onnxruntime-node` and `protobufjs` were withheld by npm's install-script policy and were not approved or run; the browser path uses the web runtime.

### Checks and evaluation

- `npm.cmd run model:prepare` — `PASS`: all 8 approved model/tokenizer/runtime files matched their exact expected byte sizes and SHA-256 digests; the ready marker was written last.
- `npm.cmd run verify` — `PASS`: ESLint, strict TypeScript, 15 Vitest files / 121 tests, and production build. The build completes with a non-failing advisory for JavaScript chunks above 500 kB; no extra 28.7 MB WASM variant is emitted.
- AI tuning set (10 cases, model inference with mean pooling and normalized q8 vectors): 4 correct suggestions, 0 wrong, 5 abstentions, 1 ineligible; precision 100% (4/4 suggestions), coverage 4/9 eligible cases. The full 36-case rules tuning set is unchanged: 20 correct matches plus 1 correctly classified missing value, 0 wrong, 6 abstentions, 9 blocked, 0 protected suggestions.
- Separate held-out AI challenge set (3 cases): rules-only 0 suggestions and 3 abstentions; rules plus AI 1 correct additional suggestion, 0 wrong, 2 abstentions; precision 100% (1/1 suggestions), coverage 1/3. The correct additional held-out case is “Which course are you taking” → programme.
- Original 36-case Step 09 held-out set: rules-only 14 correct, 0 wrong, 2 abstentions, 20 blocked. With AI enabled: 14 correct, 1 wrong suggestion, 1 abstention, 20 blocked; precision 93.3% (14/15 suggestions), coverage 93.8% (15/16 non-blocked fields). The false suggestion is `h-11` (“Attendee email address”) → email, which disagrees with that fixture's expected unmatched state. It was not counted as a correct additional match. The model's error and the distinct AI challenge-set result are reported separately.
- Protected fixtures: 29 protected cases are blocked before worker inference; 0 protected suggestions. Hard policy still runs after scoring and during user key selection/review.
- Browser verification — `PASS`: actual q8 model inference ran from the production preview at `http://127.0.0.1:4173/`. The sample completed and the local model reported ready; this particular sample's uncertain phrase received no confident suggestion and correctly remained rules-only. Observed requests were limited to `127.0.0.1:4173` worker and manifest-approved model/tokenizer/WASM files plus a same-origin `blob:` worker. No third-party host or failed request was observed.
- Cancellation, malformed worker result, retry, strict value-free worker request, protected-field prefilter, explicit local-AI review, and export policy are covered by automated tests; no profile values or PDF bytes are present in AI requests.

### Manual verification

```powershell
Set-Location 'D:\KagazMukt'
npm.cmd run model:prepare
npm.cmd run verify
npm.cmd run dev -- --host 127.0.0.1 --port 5173
```

1. Open `http://127.0.0.1:5173/`; confirm model files do not load until **Use on-device AI** is explicitly selected.
2. Select **Use on-device AI** and confirm the loading progress, approximate 39 MB (37 MiB) notice, and final status; cancel during loading to verify rules-only review remains available.
3. Use a safe unresolved English label and confirm any result is labeled **Suggested by local AI**, requires selecting a key and explicit review, and never approves automatically.
4. Open browser developer tools' Network panel before opting in; confirm worker, model, tokenizer, and WASM requests use only the app's origin. No request should target a third-party host.
5. In PDF mode, confirm profile values, PDF content, and nearby printed context are not sent to the embedding worker; protected and ambiguous fields remain blank.

### Blockers and limitations

- No implementation or verification blocker. Model inference and request-origin inspection were completed in the browser against the production build.
- One ordinary held-out fixture produces a wrong email suggestion, documented above. Every suggestion remains a candidate only; the user must inspect and approve values. The test corpus is synthetic and small, so this is not an accuracy guarantee.
- The separate AI challenge set yields one additional correct held-out match; it is not merged into the original 36-case matcher benchmark. Its 3 examples are too small to establish general accuracy.
- Browser caches, memory reclamation, CPU/RAM use, and secure deletion remain controlled by the browser/operating system. The model can produce misleading candidate keys; it cannot approve values or override the policy.
- The embedding runtime adds a non-failing large JavaScript chunk advisory. No separate mobile-device or broad browser-matrix test was run.

### Next

- Step 11 — Review and approve every selected value before export.

## Checklist

- [x] 00 preflight
- [x] 01 scaffold
- [x] 02 data policy
- [x] 03 design
- [x] 04 demo
- [x] 05 profile
- [x] 06 encrypted file
- [x] 07 PDF intake
- [x] 08 fields
- [x] 09 matching
- [x] 10 on-device AI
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
