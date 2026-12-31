import { expect, it } from 'vitest'
import {
  assertSafePdfReport,
  MAX_PDF_FILE_BYTES,
  MAX_PDF_PAGES,
  MAX_PDF_WIDGETS,
  PdfIntakeError,
  validatePdfFileMetadata,
  validatePdfHeader,
  type PdfInspectionReport,
} from './pdf-intake'
import {
  createSyntheticPdfBytes,
  createSyntheticPdfFile,
} from '../test-support/pdf-fixtures'

function safeReport(
  changes: Partial<PdfInspectionReport> = {},
): PdfInspectionReport {
  return {
    pageCount: 1,
    widgetCount: 0,
    hasAttachments: false,
    hasJavaScript: false,
    hasOpenAction: false,
    hasSignature: false,
    hasUnsupportedAction: false,
    ...changes,
  }
}

it('accepts synthetic single- and multipage PDF fixtures with valid file metadata', () => {
  for (const pageCount of [1, 3]) {
    const file = createSyntheticPdfFile({ pageCount })
    validatePdfFileMetadata(file)
    validatePdfHeader(createSyntheticPdfBytes({ pageCount }))
  }
})

it('rejects an incorrect extension, MIME type, and oversized file', () => {
  expect(() =>
    validatePdfFileMetadata({
      name: 'synthetic.txt',
      type: 'application/pdf',
      size: 64,
    }),
  ).toThrowError(PdfIntakeError)
  expect(() =>
    validatePdfFileMetadata({
      name: 'synthetic.pdf',
      type: 'text/plain',
      size: 64,
    }),
  ).toThrowError(PdfIntakeError)
  expect(() =>
    validatePdfFileMetadata({
      name: 'synthetic.pdf',
      type: 'application/pdf',
      size: MAX_PDF_FILE_BYTES + 1,
    }),
  ).toThrowError(PdfIntakeError)
})

it('requires a PDF signature near the beginning of the file', () => {
  expect(() =>
    validatePdfHeader(new TextEncoder().encode('not a PDF')),
  ).toThrowError(PdfIntakeError)
  expect(() =>
    validatePdfHeader(
      new Uint8Array([
        ...new Array<number>(1021).fill(0),
        0x25,
        0x50,
        0x44,
        0x46,
        0x2d,
      ]),
    ),
  ).toThrowError(PdfIntakeError)
  expect(() =>
    validatePdfHeader(
      new Uint8Array([
        0x25,
        0x50,
        0x44,
        0x46,
        0x2d,
        0x31,
        0x2e,
        0x37,
      ]),
    ),
  ).not.toThrow()
})

it('enforces page and widget limits while allowing the exact limits', () => {
  expect(() =>
    assertSafePdfReport(
      safeReport({ pageCount: MAX_PDF_PAGES, widgetCount: MAX_PDF_WIDGETS }),
    ),
  ).not.toThrow()
  expect(() =>
    assertSafePdfReport(safeReport({ pageCount: MAX_PDF_PAGES + 1 })),
  ).toThrowError(PdfIntakeError)
  expect(() =>
    assertSafePdfReport(safeReport({ widgetCount: MAX_PDF_WIDGETS + 1 })),
  ).toThrowError(PdfIntakeError)
})

it('fails closed for attachments, JavaScript, open actions, signatures, and other active actions', () => {
  const activeContentReports = [
    { hasAttachments: true },
    { hasJavaScript: true },
    { hasOpenAction: true },
    { hasSignature: true },
    { hasUnsupportedAction: true },
  ]

  activeContentReports.forEach((changes) => {
    expect(() => assertSafePdfReport(safeReport(changes))).toThrowError(
      PdfIntakeError,
    )
  })
})
