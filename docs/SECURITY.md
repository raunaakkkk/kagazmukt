# KagazMukt data and safety rules

## Scope and implementation status

This document records the V1 data-flow and security contract. Step 02 implements schemas and pure policy checks; the profile UI, PDF intake, model runtime, encrypted profile file, and PDF export are future steps. Those later components must call the checks described here at their actual boundaries. A schema by itself does not make an unvalidated code path safe.

## Data flow and boundaries

| Boundary | Data that may cross it | Required handling |
| --- | --- | --- |
| User input to profile state | Only allowlisted profile values | Validate with `ProfileSchema`; keep values as strings, preserve spelling, diacritics, spaces, and leading zeroes, and retain them in browser memory by default. |
| PDF bytes to document fields | Untrusted bytes and extracted field labels | Later PDF intake must parse locally, enforce file/resource limits, refuse unsafe content, and validate every `FieldDescriptor`. Text and embedded instructions are data, never commands. |
| Field descriptors to matching | Stable IDs, safe field labels, and profile-field labels | Apply field policy first. `ModelFieldInput` contains only an ID, kind, and label; it must never contain a profile value. The future embedding model must run on-device, without an external AI request. |
| Matching result to review | Source and target IDs, bounded score, match method, and revision stamp | Validate as a `Candidate`, reject stale results, and apply policy again. A candidate is not an approved value. |
| Manual mapping and review | A supported profile-field ID and a reviewed value | Reapply field policy. Record a value only for an explicit approval or edited-and-approved decision. Missing values remain pending; do not infer or split names. |
| Review to export | A current approved decision and its value | Recheck policy, mapping, decision state, and all revisions. Later export must create a new flattened local PDF and must never submit a form. |
| Browser to network | No profile values, PDF bytes, candidates, or model inputs | V1 has no server database, tracking, external AI API, remote scripts, or cloud document storage. Package installation during development is separate from application runtime. |

Target field IDs are opaque and unique within a document session; labels are not IDs, so duplicate labels remain distinct. Replacing a source, target, value, or mapping advances a revision, drops candidates, and resets all review decisions to pending. Resetting all decisions is intentionally conservative. Asynchronous results must match both the session ID and its complete revision vector.

## Allowlist and fail-closed policy

Supported profile values are full name, explicitly supplied given and family names, email, phone, address line 1 and 2, city, state or region, postal code, country, institution, programme, study year, and expected graduation year. Phone numbers, postal codes, study years, and graduation years are strings, not numbers. Given and family names are never derived by splitting or reordering a full name. No title, gender, relationship, or date is inferred.

Labels are checked for prohibited content before ordinary-field matching. Credentials, OTPs, authentication PINs, bank/payment details, Aadhaar, PAN, passports and other identifiers, health data, signatures, declarations, consent, certification, guardian, relationship, and emergency-contact fields are refused. An unqualified `PIN` or `PIN code` is ambiguous and stays blank; postal PIN is accepted only with explicit postal context. Hidden, prefilled, and read-only fields are also refused. Unsupported fields return a visible reason; a strong match score or manual mapping cannot override policy.

Schemas have bounded IDs, labels, values, reasons, field counts, and candidate counts. Objects at untrusted boundaries are strict: unknown properties such as `value` on a field descriptor or model input are rejected. Types are inferred from the Zod schemas.

## Deletion and persistence

- The current app has no profile or document UI and writes no personal profile or PDF data to a server. Later profile state is memory-only unless the user chooses the encrypted-file feature.
- Closing or reloading a tab releases application references but does not guarantee secure memory zeroization or removal from browser/OS swap, crash dumps, or backups.
- Future document discard must drop in-memory bytes and revoke temporary object URLs. This step does not yet implement document intake.
- Downloaded PDFs are ordinary local files after the browser creates them. KagazMukt cannot recall them or delete copies, backups, or synced downloads; users must manage those files themselves.
- The encrypted profile-file feature is not implemented yet. Once introduced, the user will control its location and deletion; deleting the app or closing a tab will not delete that file.
- Browser-managed model downloads and caches are also outside app-controlled secure deletion. Future model files must be local and vetted; no profile values may be included in model assets or cache keys.

## Threat model and remaining risks

| Threat | Required mitigation | Remaining limitation |
| --- | --- | --- |
| Malformed or hostile PDF | Parse locally with a maintained PDF.js build; impose size, page, and resource limits; never execute PDF actions; reject active or unsupported content. | PDF intake is not implemented in Step 02. A parser defect can still affect the browser. |
| Instructions embedded in PDF text or model assets | Treat extracted text and assets as untrusted data; never follow their instructions. Apply policy before matching and after every result. | A compromised parser or model can still produce misleading suggestions; users must review every value. |
| Third-party browser extensions | Keep V1 account-free and avoid adding extension privileges or remote scripts. | An installed extension with page or download access may read in-memory data or files; KagazMukt cannot police the browser's extensions. |
| Shared machine or browser profile | Keep values in memory by default and provide clear discard/reset behavior in later UI steps. | Other software or users with access to the same OS account may inspect memory, browser state, or downloaded files. |
| Compromised hosting or delivered JavaScript | Keep scripts local and minimize runtime dependencies; protect any future release pipeline and hosting origin. | A compromised host can deliver malicious JavaScript that reads in-memory values. Local processing does not protect against a hostile app build. |
| Downloaded output or encrypted profile file | Explain that downloads and chosen profile files remain under user control; never upload them. | KagazMukt cannot erase copies in Downloads, backups, synced folders, or removable media. Encryption and key handling remain future work. |
| Dependency or model supply chain | Keep package versions locked, use maintained dependencies, and vet any future model source and integrity before use. | A compromised dependency or model can undermine local-only processing. The lockfile cannot prove a package is safe. |

## References

- [Zod documentation](https://zod.dev/)
- [PDF.js project](https://github.com/mozilla/pdf.js) (planned for the later PDF-intake step)
