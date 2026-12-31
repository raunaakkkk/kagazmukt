import {
  AnnotationMode,
  AnnotationType,
  GlobalWorkerOptions,
  getDocument,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
  type PDFPageProxy,
  type RenderTask,
} from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import {
  buildPdfTargetFields,
  normalizePdfRectangle,
  type PdfMatrix,
  type PdfTargetField,
  type RawPdfWidget,
  type PdfRectangle,
  type PdfTextSpan,
} from './pdf-fields'

GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export const MAX_PDF_FILE_BYTES = 10 * 1024 * 1024
export const MAX_PDF_PAGES = 15
export const MAX_PDF_WIDGETS = 250
export const MAX_PDF_PAGE_PIXELS = 8_000_000
export const PDF_INTAKE_TIMEOUT_MS = 30_000
export const PDF_RENDER_TIMEOUT_MS = 15_000

export type PdfIntakeErrorCode =
  | 'invalid-type'
  | 'file-too-large'
  | 'invalid-header'
  | 'encrypted'
  | 'unsafe-content'
  | 'too-many-pages'
  | 'too-many-widgets'
  | 'timeout'
  | 'cancelled'
  | 'render-failed'
  | 'processing-failed'
  | 'cleanup-failed'

export class PdfIntakeError extends Error {
  constructor(readonly code: PdfIntakeErrorCode) {
    super(code)
    this.name = 'PdfIntakeError'
  }
}

export interface PdfIntakeProgress {
  phase: 'reading' | 'checking' | 'ready'
  percent: number
}

export interface PdfRenderTask {
  promise: Promise<void>
  cancel: () => void
}

export interface PdfPageViewport {
  width: number
  height: number
  transform: PdfMatrix
  render: (canvas: HTMLCanvasElement) => PdfRenderTask
}

export interface PdfPageHandle {
  getViewport: (scale: number) => PdfPageViewport
  cleanup: () => void
  visiblePage: PdfRectangle
  rotation: number
}

export interface OpenPdfDocument {
  pageCount: number
  widgetCount: number
  getPage: (pageNumber: number) => Promise<PdfPageHandle>
  getFieldTargets: (pageNumber: number) => Promise<PdfTargetField[]>
  destroy: () => Promise<void>
}

export interface PdfIntakeOperation {
  promise: Promise<OpenPdfDocument>
  cancel: () => void
}

export interface PdfInspectionReport {
  pageCount: number
  widgetCount: number
  hasAttachments: boolean
  hasJavaScript: boolean
  hasOpenAction: boolean
  hasSignature: boolean
  hasUnsupportedAction: boolean
}

export function validatePdfFileMetadata(file: {
  name: string
  type: string
  size: number
}): void {
  if (file.size > MAX_PDF_FILE_BYTES) {
    throw new PdfIntakeError('file-too-large')
  }
  if (
    file.size < 5 ||
    !file.name.toLowerCase().endsWith('.pdf') ||
    !['', 'application/pdf', 'application/octet-stream'].includes(
      file.type.toLowerCase(),
    )
  ) {
    throw new PdfIntakeError('invalid-type')
  }
}

export function validatePdfHeader(bytes: Uint8Array): void {
  const signature = [0x25, 0x50, 0x44, 0x46, 0x2d]
  const searchLength = Math.min(bytes.byteLength, 1024)
  for (let offset = 0; offset <= searchLength - signature.length; offset += 1) {
    if (signature.every((byte, index) => bytes[offset + index] === byte)) {
      return
    }
  }
  throw new PdfIntakeError('invalid-header')
}

export function assertSafePdfReport(report: PdfInspectionReport): void {
  if (report.pageCount < 1 || !Number.isSafeInteger(report.pageCount)) {
    throw new PdfIntakeError('processing-failed')
  }
  if (report.pageCount > MAX_PDF_PAGES) {
    throw new PdfIntakeError('too-many-pages')
  }
  if (report.widgetCount > MAX_PDF_WIDGETS) {
    throw new PdfIntakeError('too-many-widgets')
  }
  if (
    report.hasAttachments ||
    report.hasJavaScript ||
    report.hasOpenAction ||
    report.hasSignature ||
    report.hasUnsupportedAction
  ) {
    throw new PdfIntakeError('unsafe-content')
  }
}

function isNonEmptyMap(value: ReadonlyMap<unknown, unknown> | null): boolean {
  return value !== null && value.size > 0
}

function hasValue(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return false
  if (value instanceof Map || value instanceof Set) return value.size > 0
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'object') return Object.keys(value).length > 0
  return true
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : null
}

function hasExecutableAction(annotation: Record<string, unknown>): boolean {
  return (
    hasValue(annotation['action']) ||
    hasValue(annotation['actions']) ||
    hasValue(annotation['url']) ||
    hasValue(annotation['unsafeUrl'])
  )
}

const UNSUPPORTED_ACTIVE_ANNOTATIONS = new Set([
  AnnotationType.FILEATTACHMENT,
  AnnotationType.SOUND,
  AnnotationType.MOVIE,
  AnnotationType.SCREEN,
  AnnotationType.THREED,
  AnnotationType.RICHMEDIA,
])

async function inspectPdfDocument(
  pdf: PDFDocumentProxy,
  signal: AbortSignal,
  onProgress: (progress: PdfIntakeProgress) => void,
): Promise<number> {
  if (pdf.isPureXfa) {
    throw new PdfIntakeError('unsafe-content')
  }

  const attachments = await pdf.getAttachments()
  const javascriptActions = await pdf.getJSActions()
  const openAction = await pdf.getOpenAction()
  const signatures = await pdf.getSignatures()
  const hasFormJavascript = await pdf.hasJSActions()
  const calculationActions = await pdf.getCalculationOrderIds()

  if (
    isNonEmptyMap(attachments) ||
    isNonEmptyMap(javascriptActions) ||
    openAction !== null ||
    (signatures?.length ?? 0) > 0 ||
    hasFormJavascript ||
    (calculationActions?.length ?? 0) > 0
  ) {
    throw new PdfIntakeError('unsafe-content')
  }

  const report: PdfInspectionReport = {
    pageCount: pdf.numPages,
    widgetCount: 0,
    hasAttachments: false,
    hasJavaScript: false,
    hasOpenAction: false,
    hasSignature: false,
    hasUnsupportedAction: false,
  }
  assertSafePdfReport(report)

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    if (signal.aborted) throw new PdfIntakeError('cancelled')
    const page = await pdf.getPage(pageNumber)
    try {
      const pageActions = await page.getJSActions()
      if (isNonEmptyMap(pageActions)) {
        throw new PdfIntakeError('unsafe-content')
      }

      const annotations = await page.getAnnotations({ intent: 'any' })
      for (const rawAnnotation of annotations) {
        const annotation = asRecord(rawAnnotation)
        if (annotation === null) {
          throw new PdfIntakeError('processing-failed')
        }
        const annotationType = annotation['annotationType']
        const isWidget =
          annotationType === AnnotationType.WIDGET ||
          annotation['subtype'] === 'Widget'
        if (isWidget) {
          report.widgetCount += 1
          if (annotation['fieldType'] === 'Sig') {
            throw new PdfIntakeError('unsafe-content')
          }
          if (report.widgetCount > MAX_PDF_WIDGETS) {
            throw new PdfIntakeError('too-many-widgets')
          }
        }
        if (
          (typeof annotationType === 'number' &&
            UNSUPPORTED_ACTIVE_ANNOTATIONS.has(annotationType)) ||
          hasExecutableAction(annotation)
        ) {
          throw new PdfIntakeError('unsafe-content')
        }
      }

      onProgress({
        phase: 'checking',
        percent: Math.min(
          95,
          65 + Math.floor((pageNumber / pdf.numPages) * 30),
        ),
      })
    } finally {
      page.cleanup()
    }
  }

  return report.widgetCount
}

function createPageHandle(page: PDFPageProxy): PdfPageHandle {
  const [xMin, yMin, xMax, yMax] = page.view
  if (
    xMin === undefined ||
    yMin === undefined ||
    xMax === undefined ||
    yMax === undefined
  ) {
    throw new PdfIntakeError('processing-failed')
  }
  const visiblePage = normalizePdfRectangle([xMin, yMin, xMax, yMax])
  return {
    cleanup: () => {
      page.cleanup()
    },
    visiblePage,
    rotation: page.rotate,
    getViewport(scale: number): PdfPageViewport {
      const viewport = page.getViewport({ scale })
      const transform = viewport.transform
      if (transform.length !== 6 || transform.some((value) => !Number.isFinite(value))) {
        throw new PdfIntakeError('render-failed')
      }
      return {
        width: viewport.width,
        height: viewport.height,
        transform: [
          transform[0] ?? 0,
          transform[1] ?? 0,
          transform[2] ?? 0,
          transform[3] ?? 0,
          transform[4] ?? 0,
          transform[5] ?? 0,
        ],
        render(canvas: HTMLCanvasElement): PdfRenderTask {
          const context = canvas.getContext('2d', { alpha: false })
          if (context === null) {
            throw new PdfIntakeError('render-failed')
          }
          const task: RenderTask = page.render({
            annotationMode: AnnotationMode.DISABLE,
            canvas,
            canvasContext: context,
            viewport,
          })
          return {
            promise: task.promise,
            cancel: () => task.cancel(),
          }
        },
      }
    },
  }
}

function getStringField(record: Record<string, unknown>, key: string): string {
  const value = record[key]
  return typeof value === 'string' ? value.slice(0, 240) : ''
}

function getNumberArray(record: Record<string, unknown>, key: string): number[] {
  const value = record[key]
  if (
    !Array.isArray(value) ||
    value.length !== 4 ||
    value.some(
      (coordinate) =>
        typeof coordinate !== 'number' || !Number.isFinite(coordinate),
    )
  ) {
    return []
  }
  return value.filter(
    (coordinate): coordinate is number =>
      typeof coordinate === 'number' && Number.isFinite(coordinate),
  )
}

function getPdfWidgets(
  annotations: readonly unknown[],
): RawPdfWidget[] {
  const widgets: RawPdfWidget[] = []
  annotations.forEach((rawAnnotation, index) => {
    const annotation = asRecord(rawAnnotation)
    if (
      annotation === null ||
      annotation['annotationType'] !== AnnotationType.WIDGET
    ) {
      return
    }
    const flagsValue = annotation['annotationFlags']
    const fieldFlagsValue = annotation['fieldFlags']
    const flags = typeof flagsValue === 'number' ? flagsValue : 0
    const fieldFlags =
      typeof fieldFlagsValue === 'number' ? fieldFlagsValue : 0
    const identity = getStringField(annotation, 'id') || `widget-${index + 1}`
    widgets.push({
      identity: identity.slice(0, 120),
      fieldName: getStringField(annotation, 'fieldName'),
      title: getStringField(annotation, 'title'),
      alternativeText: getStringField(annotation, 'alternativeText'),
      fieldType: getStringField(annotation, 'fieldType'),
      fieldValue: annotation['fieldValue'],
      rectangle: getNumberArray(annotation, 'rect'),
      flags,
      fieldFlags,
      required:
        annotation['required'] === true || (fieldFlags & 2) !== 0,
      maxLength:
        typeof annotation['maxLen'] === 'number' &&
        Number.isSafeInteger(annotation['maxLen'])
          ? annotation['maxLen']
          : null,
      multiLine: annotation['multiLine'] === true || (fieldFlags & 4096) !== 0,
    })
  })
  return widgets
}

function getPdfTextSpans(items: readonly unknown[]): PdfTextSpan[] {
  return items.slice(0, 1000).flatMap((item) => {
    const record = asRecord(item)
    if (
      record === null ||
      typeof record['str'] !== 'string' ||
      !Array.isArray(record['transform']) ||
      record['transform'].length !== 6
    ) {
      return []
    }
    const transform = record['transform'] as unknown[]
    const x = transform[4]
    const y = transform[5]
    const width = record['width']
    const height = record['height']
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      typeof width !== 'number' ||
      typeof height !== 'number' ||
      ![x, y, width, height].every(Number.isFinite)
    ) {
      return []
    }
    return [
      {
        text: record['str'].slice(0, 120),
        x,
        y,
        width,
        height,
      },
    ]
  })
}

function awaitWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new PdfIntakeError('cancelled'))
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new PdfIntakeError('cancelled'))
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

function readPdfFile(
  file: File,
  signal: AbortSignal,
  onProgress: (progress: PdfIntakeProgress) => void,
  setReader: (reader: FileReader | null) => void,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    setReader(reader)
    reader.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) return
      onProgress({
        phase: 'reading',
        percent: Math.min(45, Math.floor((event.loaded / event.total) * 45)),
      })
    }
    reader.onerror = () => reject(new PdfIntakeError('processing-failed'))
    reader.onabort = () => reject(new PdfIntakeError('cancelled'))
    reader.onload = () => {
      if (!(reader.result instanceof ArrayBuffer)) {
        reject(new PdfIntakeError('processing-failed'))
        return
      }
      if (reader.result.byteLength !== file.size) {
        reject(new PdfIntakeError('processing-failed'))
        return
      }
      resolve(new Uint8Array(reader.result))
    }
    reader.onloadend = () => setReader(null)
    if (signal.aborted) {
      reject(new PdfIntakeError('cancelled'))
      return
    }
    reader.readAsArrayBuffer(file)
  })
}

async function loadAndInspectPdf(
  file: File,
  signal: AbortSignal,
  onProgress: (progress: PdfIntakeProgress) => void,
): Promise<OpenPdfDocument> {
  validatePdfFileMetadata(file)
  let reader: FileReader | null = null
  let loadingTask: PDFDocumentLoadingTask | null = null
  let destroyPromise: Promise<void> | null = null
  let cleanupFailed = false
  const destroyTask = () => {
    if (loadingTask === null) return Promise.resolve()
    destroyPromise ??= loadingTask.destroy()
    return destroyPromise
  }
  const abortLoading = () => {
    if (reader?.readyState === FileReader.LOADING) reader.abort()
    void destroyTask().catch(() => {
      cleanupFailed = true
    })
  }
  signal.addEventListener('abort', abortLoading, { once: true })

  try {
    const bytes = await readPdfFile(file, signal, onProgress, (nextReader) => {
      reader = nextReader
    })
    if (signal.aborted) throw new PdfIntakeError('cancelled')
    validatePdfHeader(bytes)
    onProgress({ phase: 'checking', percent: 45 })

    loadingTask = getDocument({
      data: bytes,
      disableAutoFetch: true,
      disableRange: true,
      disableStream: true,
      enableXfa: false,
      isOffscreenCanvasSupported: false,
      maxImageSize: MAX_PDF_PAGE_PIXELS,
      stopAtErrors: true,
      useWasm: false,
      useWorkerFetch: false,
    })
    loadingTask.onProgress = ({
      loaded,
      total,
    }: {
      loaded: number
      total: number
    }) => {
      const fraction = total > 0 ? Math.min(loaded / total, 1) : 0.5
      onProgress({
        phase: 'checking',
        percent: Math.min(64, 45 + Math.floor(fraction * 19)),
      })
    }

    let rejectPassword: ((error: PdfIntakeError) => void) | null = null
    const passwordRequested = new Promise<never>((_resolve, reject) => {
      rejectPassword = (error) => reject(error)
    })
    loadingTask.onPassword = () => {
      rejectPassword?.(new PdfIntakeError('encrypted'))
      void destroyTask().catch(() => {
        cleanupFailed = true
      })
    }
    const pdf = await awaitWithAbort(
      Promise.race([loadingTask.promise, passwordRequested]),
      signal,
    )
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new PdfIntakeError('too-many-pages')
    }

    const widgetCount = await inspectPdfDocument(pdf, signal, onProgress)
    if (signal.aborted) throw new PdfIntakeError('cancelled')
    let destroyed = false
    onProgress({ phase: 'ready', percent: 100 })
    return {
      pageCount: pdf.numPages,
      widgetCount,
      async getPage(pageNumber) {
        if (destroyed) throw new PdfIntakeError('processing-failed')
        return createPageHandle(await pdf.getPage(pageNumber))
      },
      async getFieldTargets(pageNumber) {
        if (destroyed) throw new PdfIntakeError('processing-failed')
        const page = await pdf.getPage(pageNumber)
        try {
          const [annotations, textContent] = await Promise.all([
            page.getAnnotations({ intent: 'any' }),
            page.getTextContent({ includeMarkedContent: false }),
          ])
          return buildPdfTargetFields(
            pageNumber,
            getPdfWidgets(annotations),
            getPdfTextSpans(textContent.items),
          )
        } finally {
          page.cleanup()
        }
      },
      async destroy() {
        if (destroyed) return
        destroyed = true
        await destroyTask()
      },
    }
  } catch (error) {
    const releaseResult = await destroyTask().then(
      () => true,
      () => false,
    )
    if (!releaseResult || cleanupFailed) {
      throw new PdfIntakeError('cleanup-failed')
    }
    if (error instanceof PdfIntakeError) throw error
    if (signal.aborted) throw new PdfIntakeError('cancelled')
    throw new PdfIntakeError('processing-failed')
  } finally {
    signal.removeEventListener('abort', abortLoading)
  }
}

export function createPdfIntakeOperation(
  file: File,
  onProgress: (progress: PdfIntakeProgress) => void,
): PdfIntakeOperation {
  const controller = new AbortController()
  let timedOut = false
  const timeoutId = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, PDF_INTAKE_TIMEOUT_MS)

  const promise = loadAndInspectPdf(file, controller.signal, onProgress)
    .catch((error: unknown) => {
      if (timedOut) throw new PdfIntakeError('timeout')
      throw error
    })
    .finally(() => window.clearTimeout(timeoutId))

  return {
    promise,
    cancel: () => controller.abort(),
  }
}
