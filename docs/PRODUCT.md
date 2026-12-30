# KagazMukt V1 product scope

## Purpose

KagazMukt helps people reuse information they choose to keep in a private browser workspace when filling repetitive paperwork. It assists with preparation only: the person stays in control of every value and every document.

## V1 scope

- A single, account-free React and strict TypeScript website at the project root.
- Local browser processing and in-memory personal information by default.
- An optional user-controlled encrypted profile file for reuse.
- A fictional student-application demo with synthetic names and contact details.
- Local intake and preview of safe, blank PDFs, plus manual text placement on flat forms.
- Suggested field matches: deterministic matching first, with a real on-device embedding model for uncertain English labels.
- A review flow that lets the person inspect and correct every value before creating a fresh flattened PDF.
- Accessible HTML and original CSS for a calm workspace, accurate document preview, clear choices, and quick demo.
- Support for Indian names and addresses, alongside international users.

## Explicitly out of scope and safety rules

- No accounts, server database, external AI API, tracking, remote scripts, cloud document storage, or required API keys.
- No automatic form submission, including any form opened or filled by the app.
- Never invent missing details.
- Never autofill passwords, OTPs, identity numbers, financial data, medical data, signatures, attestations, or legal consent.
- Refuse unsafe files; accept only suitable blank PDFs for the local workflow.
- Do not export until the person has explicitly reviewed every value.
- A separate browser extension is optional later work, not part of V1.

## Acceptance journey

1. A visitor can quickly try the fictional student-application demo using only synthetic data.
2. They can create and edit a reusable profile; personal information stays in memory unless they choose to use an encrypted profile file.
3. They can open a safe blank PDF and see an accurate local preview.
4. The app suggests matches for supported fields, while keeping matching logic separate from the actual profile values.
5. The visitor can manually place text on a flat form and review or correct each suggested value.
6. Restricted or missing information is not filled or invented, and unsafe files are refused.
7. Only after explicit review, the visitor can download a new flattened PDF. The app never submits the form.

## Planned implementation order

00 preflight, 01 scaffold, 02 data policy, 03 design, 04 demo, 05 profile, 06 encrypted file, 07 PDF intake, 08 fields, 09 matching, 10 on-device AI, 11 review, 12 export, 13 source import, 14 polish, 15 security, 16 end-to-end tests, 17 release build, 18 staging, 19 production.

Optional 20–22 are separate extension work.
