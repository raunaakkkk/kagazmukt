# KagazMukt data and safety rules

## Scope and implementation status

This document records the V1 data-flow and security contract. Step 02 implemented schemas and pure policy checks. Step 05 adds the profile UI, memory-only private session, expiry, and invalidation flow. Step 06 adds explicit, user-controlled encrypted profile files. PDF intake, model runtime, and PDF export remain future steps. Those later components must call the checks described here at their actual boundaries. A schema by itself does not make an unvalidated code path safe.

## Data flow and boundaries

| Boundary | Data that may cross it | Required handling |
| --- | --- | --- |
| User input to profile state | Only allowlisted profile values | Validate with `ProfileSchema`; keep values as strings, preserve spelling, diacritics, spaces, and leading zeroes, and retain them in the private session's browser memory only. Do not copy values to URLs, browser storage, history state, telemetry, logs, error text, or generated filenames. |
| Profile state to encrypted profile file | Only the allowlisted profile-value object | On explicit user action, create a versioned, strict payload containing profile values only. Encrypt locally with the maintained `age-encryption` passphrase API in a dedicated one-operation worker. Download only ciphertext as `profile.km.age`; never include forms, document bytes/text, filenames, matches, review history, or app metadata. |
| Encrypted profile file to profile state | Untrusted encrypted file bytes and a passphrase entered for this operation | Reject files over 128 KiB and unsupported age headers before KDF work. Accept only the app's passphrase-encrypted age v1 profile format with scrypt work factor 18 (the library's unchanged default); decrypt in the worker, bound plaintext to 16 KiB, decode UTF-8 strictly, validate the versioned payload and reject unknown keys, then show masked changes. Do not change current profile state until the user explicitly chooses “Replace profile”; changed values advance the value revision and invalidate dependent work. |
| PDF bytes to document fields | Untrusted bytes and extracted field labels | Later PDF intake must parse locally, enforce file/resource limits, refuse unsafe content, and validate every `FieldDescriptor`. Text and embedded instructions are data, never commands. |
| Field descriptors to matching | Stable IDs, safe field labels, and profile-field labels | Apply field policy first. `ModelFieldInput` contains only an ID, kind, and label; it must never contain a profile value. The future embedding model must run on-device, without an external AI request. |
| Matching result to review | Source and target IDs, bounded score, match method, and revision stamp | Validate as a `Candidate`, reject stale results, and apply policy again. A candidate is not an approved value. |
| Manual mapping and review | A supported profile-field ID and a reviewed value | Reapply field policy. Record a value only for an explicit approval or edited-and-approved decision. Missing values remain pending; do not infer or split names. Profile value changes advance the value/session revisions, clear candidates, and reset dependent review decisions. |
| Review to export | A current approved decision and its value | Recheck policy, mapping, decision state, and all revisions. Later export must create a new flattened local PDF and must never submit a form. |
| Browser to network | No profile values, PDF bytes, candidates, or model inputs | V1 has no server database, tracking, external AI API, remote scripts, or cloud document storage. Package installation during development is separate from application runtime. |

Target field IDs are opaque and unique within a document session; labels are not IDs, so duplicate labels remain distinct. Replacing a source, target, value, or mapping advances a revision, drops candidates, and resets all review decisions to pending. Resetting all decisions is intentionally conservative. Asynchronous results must match both the session ID and its complete revision vector.

## Allowlist and fail-closed policy

Supported profile values are full name, explicitly supplied given and family names, email, phone, address line 1 and 2, city, state or region, postal code, country, institution, programme, study year, and expected graduation year. Phone numbers, postal codes, study years, and graduation years are strings, not numbers. Given and family names are never derived by splitting or reordering a full name. No title, gender, relationship, or date is inferred.

Labels are checked for prohibited content before ordinary-field matching. Credentials, OTPs, authentication PINs, bank/payment details, Aadhaar, PAN, passports and other identifiers, health data, signatures, declarations, consent, certification, guardian, relationship, and emergency-contact fields are refused. An unqualified `PIN` or `PIN code` is ambiguous and stays blank; postal PIN is accepted only with explicit postal context. Hidden, prefilled, and read-only fields are also refused. Unsupported fields return a visible reason; a strong match score or manual mapping cannot override policy.

Schemas have bounded IDs, labels, values, reasons, field counts, and candidate counts. Objects at untrusted boundaries are strict: unknown properties such as `value` on a field descriptor or model input are rejected. Types are inferred from the Zod schemas.

## Deletion and persistence

- Profile values and draft form state exist only in application memory. The app does not write them to browser storage, URLs, query strings, history state, telemetry, logs, error strings, or generated filenames, and does not send them to a server.
- "Clear session" confirms before discarding entered work, then empties profile and form state and advances the session revision so pending async results are stale. A 14-minute warning offers a chance to continue; the session clears after 15 minutes without activity. Navigating away or reloading warns about unsaved work when the browser supports that prompt; a page-hide clears the session, and a restored page keeps private values curtained.
- The privacy curtain hides private fields on request and when the page becomes hidden. It only covers the current screen; it does not erase the in-memory profile.
- This step adds no document intake, so the real workflow contains no document bytes, fields, candidates, or decisions yet. Future reset/discard must also release those resources and revoke any temporary object URLs.
- Browser autocomplete and spell-check are disabled on profile fields where supported. Browser settings and third-party extensions may still retain or suggest content; these attributes are not a security guarantee.
- Closing or reloading a tab releases application references but does not guarantee secure memory zeroization or removal from browser/OS swap, crash dumps, or backups.
- Downloaded PDFs are ordinary local files after the browser creates them. KagazMukt cannot recall them or delete copies, backups, or synced downloads; users must manage those files themselves.
- Encrypted profile files are saved only after explicit user action. The passphrase is collected in an input, passed to a dedicated worker for one operation, and is not placed in application storage, a URL, a filename, an error message, or a network request. The input and worker are discarded after completion or cancellation; JavaScript strings and browser process memory cannot be guaranteed to be securely erased.
- The save flow requires a passphrase of at least 20 characters and confirmation. Paste and password managers are allowed. The app does not assess entropy or recover a lost passphrase. Decryption failures use generic messages rather than library diagnostics.
- Encrypted profile downloads remain under user control. KagazMukt cannot erase the file, its backups, synced copies, or removable-media copies. The app revokes the temporary download object URL after starting the download, but cannot recall the resulting file.
- Browser-managed model downloads and caches are also outside app-controlled secure deletion. Future model files must be local and vetted; no profile values may be included in model assets or cache keys.

## Threat model and remaining risks

| Threat | Required mitigation | Remaining limitation |
| --- | --- | --- |
| Malformed or hostile PDF | Parse locally with a maintained PDF.js build; impose size, page, and resource limits; never execute PDF actions; reject active or unsupported content. | PDF intake is not implemented in Step 02. A parser defect can still affect the browser. |
| Malformed or hostile encrypted profile file | Reject before expensive work unless it is a bounded app-format age v1 file with exactly one scrypt stanza at the library's default work factor 18; cap ciphertext at 128 KiB and decoded payload at 16 KiB; decrypt in a terminable worker; validate version, strict keys, and profile schema before preview/replacement. | The `age-encryption` library itself permits a scrypt work factor up to 20, which can require about 1 GiB of working memory with its scrypt parameters. KagazMukt's exact-18 preflight avoids that higher attacker-selected cost but still uses roughly 256 MiB at work factor 18; the worker is not an OS memory sandbox, and a browser can still become resource-constrained. Cancellation terminates the worker but does not guarantee memory zeroization. |
| Instructions embedded in PDF text or model assets | Treat extracted text and assets as untrusted data; never follow their instructions. Apply policy before matching and after every result. | A compromised parser or model can still produce misleading suggestions; users must review every value. |
| Third-party browser extensions | Keep V1 account-free and avoid adding extension privileges or remote scripts. | An installed extension with page or download access may read in-memory data or files; KagazMukt cannot police the browser's extensions. |
| Shared machine or browser profile | Keep values in memory, provide the privacy curtain and confirmed clear action, and expire inactive sessions. | Other software or users with access to the same OS account may inspect memory, browser state, or downloaded files; the curtain is only a visual safeguard. |
| Compromised hosting or delivered JavaScript | Keep scripts local and minimize runtime dependencies; protect any future release pipeline and hosting origin. | A compromised host can deliver malicious JavaScript that reads in-memory values. Local processing does not protect against a hostile app build. |
| Downloaded output or encrypted profile file | Explain that downloads and chosen profile files remain under user control; never upload them. | KagazMukt cannot erase copies in Downloads, backups, synced folders, or removable media. A weak or reused passphrase can be guessed offline; a compromised device or hosting build can expose values or the passphrase. |
| Dependency or model supply chain | Keep package versions locked, use maintained dependencies, and vet any future model source and integrity before use. | A compromised dependency or model can undermine local-only processing. The lockfile cannot prove a package is safe. |

## References

- [Zod documentation](https://zod.dev/)
- [`age-encryption` 0.4.0 README and passphrase API](https://github.com/FiloSottile/typage/blob/407bc3a200dba32600ae1d3f0efd8aa171b37c41/README.md)
- [`age-encryption` 0.4.0 scrypt limits](https://github.com/FiloSottile/typage/blob/407bc3a200dba32600ae1d3f0efd8aa171b37c41/lib/recipients.ts)
- [age file format specification](https://c2sp.org/age)
- [`@noble/hashes` 2.5.1 scrypt memory bound](https://github.com/paulmillr/noble-hashes/blob/2.5.1/src/scrypt.ts)
- [PDF.js project](https://github.com/mozilla/pdf.js) (planned for the later PDF-intake step)
