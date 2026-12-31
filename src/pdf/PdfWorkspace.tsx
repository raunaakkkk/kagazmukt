import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react'
import {
  MAX_PDF_PAGE_PIXELS,
  PDF_RENDER_TIMEOUT_MS,
  createPdfIntakeOperation,
  PdfIntakeError,
  type OpenPdfDocument,
  type PdfIntakeOperation,
  type PdfIntakeProgress,
  type PdfRenderTask,
} from './pdf-intake'
import './PdfWorkspace.css'

interface PdfWorkspaceProps {
  isVisible: boolean
  sessionResetRevision: number
  onDocumentWorkChange: (hasWork: boolean) => void
  onClose: () => void
}

const MIN_ZOOM = 0.5
const MAX_ZOOM = 2
const ZOOM_INCREMENT = 0.25

function getErrorMessage(error: unknown): string {
  if (!(error instanceof PdfIntakeError)) {
    return 'This PDF could not be opened. Your current document was kept.'
  }

  switch (error.code) {
    case 'invalid-type':
      return 'Choose a .pdf file with PDF or generic binary MIME information.'
    case 'file-too-large':
      return 'This PDF is larger than 10 MiB. Choose a smaller file.'
    case 'invalid-header':
      return 'This file does not have a supported PDF structure.'
    case 'encrypted':
      return 'Encrypted PDFs are not supported. Choose an unencrypted copy.'
    case 'unsafe-content':
      return 'This PDF contains a signature, attachment, or active action and cannot be previewed.'
    case 'too-many-pages':
      return 'This PDF has more than 15 pages. Choose a shorter document.'
    case 'too-many-widgets':
      return 'This PDF has more than 250 form fields and cannot be previewed.'
    case 'timeout':
      return 'PDF processing took too long and was stopped. You can try again.'
    case 'cancelled':
      return 'PDF processing was cancelled.'
    case 'render-failed':
      return 'This page could not be rendered within the preview limits.'
    case 'processing-failed':
      return 'This PDF is malformed or unsupported. Your current document was kept.'
    case 'cleanup-failed':
      return 'The PDF worker could not be fully released. Remove the document or reload this tab.'
  }
}

interface RenderSettings {
  cssWidth: number
  cssHeight: number
  renderScale: number
}

export function calculateRenderSettings(
  pageWidth: number,
  pageHeight: number,
  containerWidth: number,
  zoom: number,
  devicePixelRatio: number,
): RenderSettings {
  if (
    !Number.isFinite(pageWidth) ||
    !Number.isFinite(pageHeight) ||
    pageWidth <= 0 ||
    pageHeight <= 0
  ) {
    throw new PdfIntakeError('render-failed')
  }
  const fitScale =
    containerWidth > 0 ? Math.min(containerWidth / pageWidth, 4) : 1
  const cssScale = Math.min(fitScale * zoom, 4)
  const pageArea = pageWidth * pageHeight
  const maximumPixelScale = Math.sqrt((MAX_PDF_PAGE_PIXELS * 0.998) / pageArea)
  const requestedPixelScale = Math.max(1, devicePixelRatio)
  const renderScale = Math.min(cssScale * requestedPixelScale, maximumPixelScale)
  if (!Number.isFinite(renderScale) || renderScale <= 0) {
    throw new PdfIntakeError('render-failed')
  }

  return {
    cssWidth: Math.round(pageWidth * cssScale),
    cssHeight: Math.round(pageHeight * cssScale),
    renderScale,
  }
}

export default function PdfWorkspace({
  isVisible,
  sessionResetRevision,
  onDocumentWorkChange,
  onClose,
}: PdfWorkspaceProps) {
  const [document, setDocument] = useState<OpenPdfDocument | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [progress, setProgress] = useState<PdfIntakeProgress>({
    phase: 'reading',
    percent: 0,
  })
  const [errorMessage, setErrorMessage] = useState('')
  const [previewErrorMessage, setPreviewErrorMessage] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [viewerWidth, setViewerWidth] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [renderRevision, setRenderRevision] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const viewerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const documentRef = useRef<OpenPdfDocument | null>(null)
  const operationRef = useRef<PdfIntakeOperation | null>(null)
  const renderTaskRef = useRef<PdfRenderTask | null>(null)
  const renderSettledRef = useRef(Promise.resolve())
  const generationRef = useRef(0)
  const resetRevisionRef = useRef(sessionResetRevision)

  function releaseDocument(target: OpenPdfDocument | null) {
    if (target === null) return Promise.resolve()
    return target.destroy()
  }

  function cancelRender() {
    renderTaskRef.current?.cancel()
    renderTaskRef.current = null
    const canvas = canvasRef.current
    if (canvas !== null) {
      canvas.width = 0
      canvas.height = 0
    }
  }

  function cancelIntake() {
    const operation = operationRef.current
    if (operation === null) return
    generationRef.current += 1
    operation.cancel()
    setIsCancelling(true)
    setErrorMessage('')
    onDocumentWorkChange(true)
  }

  async function removeDocument() {
    cancelIntake()
    cancelRender()
    const current = documentRef.current
    documentRef.current = null
    setDocument(null)
    setPageNumber(1)
    setZoom(1)
    setErrorMessage('')
    setPreviewErrorMessage('')
    onDocumentWorkChange(operationRef.current !== null)
    try {
      await releaseDocument(current)
    } catch {
      setErrorMessage(getErrorMessage(new PdfIntakeError('cleanup-failed')))
    }
  }

  function resetForSession() {
    generationRef.current += 1
    const operation = operationRef.current
    operation?.cancel()
    setIsCancelling(operation !== null)
    cancelRender()
    setIsProcessing(operation !== null)
    setProgress({ phase: 'reading', percent: 0 })
    setErrorMessage('')
    setPreviewErrorMessage('')
    setPageNumber(1)
    setZoom(1)
    const current = documentRef.current
    documentRef.current = null
    setDocument(null)
    onDocumentWorkChange(operation !== null)
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (current !== null) {
      void current.destroy().catch(() => {
        setErrorMessage(getErrorMessage(new PdfIntakeError('cleanup-failed')))
      })
    }
  }

  function startIntake(file: File | undefined) {
    if (file === undefined || operationRef.current !== null) return
    setErrorMessage('')
    setProgress({ phase: 'reading', percent: 0 })
    setIsProcessing(true)
    setPreviewErrorMessage('')
    onDocumentWorkChange(true)

    let operation: PdfIntakeOperation
    try {
      operation = createPdfIntakeOperation(file, setProgress)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
      setIsProcessing(false)
      onDocumentWorkChange(documentRef.current !== null)
      return
    }
    const generation = ++generationRef.current
    operationRef.current = operation

    void operation.promise
      .then(async (nextDocument) => {
        if (
          generation !== generationRef.current ||
          operationRef.current !== operation
        ) {
          await nextDocument.destroy()
          return
        }
        const previousDocument = documentRef.current
        cancelRender()
        documentRef.current = nextDocument
        setDocument(nextDocument)
        setPageNumber(1)
        setZoom(1)
        setErrorMessage('')
        if (previousDocument !== null) {
          void previousDocument.destroy().catch(() => {
            setErrorMessage(getErrorMessage(new PdfIntakeError('cleanup-failed')))
          })
        }
      })
      .catch((error: unknown) => {
        if (
          (generation === generationRef.current &&
            operationRef.current === operation) ||
          (error instanceof PdfIntakeError && error.code === 'cleanup-failed')
        ) {
          if (error instanceof PdfIntakeError && error.code === 'cancelled') {
            return
          }
          setErrorMessage(getErrorMessage(error))
        }
      })
      .finally(() => {
        if (operationRef.current !== operation) return
        operationRef.current = null
        setIsProcessing(false)
        setIsCancelling(false)
        setProgress(
          generation === generationRef.current
            ? { phase: 'ready', percent: 100 }
            : { phase: 'reading', percent: 0 },
        )
        onDocumentWorkChange(documentRef.current !== null)
      })
  }

  useEffect(() => {
    if (resetRevisionRef.current === sessionResetRevision) return
    resetRevisionRef.current = sessionResetRevision
    resetForSession()
  }, [sessionResetRevision])

  useEffect(() => {
    if (!isVisible) return
    const updateWidth = () => {
      const viewer = viewerRef.current
      if (viewer === null) {
        setViewerWidth(0)
        return
      }
      const styles = window.getComputedStyle(viewer)
      const horizontalPadding =
        Number.parseFloat(styles.paddingLeft) +
        Number.parseFloat(styles.paddingRight)
      const availableWidth =
        viewer.clientWidth -
        (Number.isFinite(horizontalPadding) ? horizontalPadding : 0)
      setViewerWidth(Math.max(0, availableWidth))
    }
    updateWidth()
    window.addEventListener('resize', updateWidth)
    return () => window.removeEventListener('resize', updateWidth)
  }, [isVisible, document])

  useEffect(() => {
    if (!isVisible || document === null) return
    const activeDocument = document
    let cancelled = false
    let renderTimer = 0
    const previousRender = renderSettledRef.current
    const previousTask = renderTaskRef.current
    previousTask?.cancel()
    renderTaskRef.current = null

    async function renderCurrentPage() {
      await previousRender
      if (cancelled) return

      const currentPage = await activeDocument.getPage(pageNumber)
      try {
        if (cancelled) return
        const baseViewport = currentPage.getViewport(1)
        const settings = calculateRenderSettings(
          baseViewport.width,
          baseViewport.height,
          viewerWidth,
          zoom,
          window.devicePixelRatio || 1,
        )
        const viewport = currentPage.getViewport(settings.renderScale)
        const canvas = canvasRef.current
        if (canvas === null) return
        const width = Math.ceil(viewport.width)
        const height = Math.ceil(viewport.height)
        if (width * height > MAX_PDF_PAGE_PIXELS) {
          throw new PdfIntakeError('render-failed')
        }
        canvas.width = width
        canvas.height = height
        canvas.style.width = `${settings.cssWidth}px`
        canvas.style.height = `${settings.cssHeight}px`
        const task = viewport.render(canvas)
        renderTaskRef.current = task
        renderSettledRef.current = task.promise.then(
          () => undefined,
          () => undefined,
        )
        let timedOut = false
        renderTimer = window.setTimeout(() => {
          timedOut = true
          task.cancel()
        }, PDF_RENDER_TIMEOUT_MS)
        try {
          await task.promise
        } catch {
          if (!cancelled) {
            setPreviewErrorMessage(
              timedOut
                ? 'Rendering this page took too long and was stopped. Try another page or remove the PDF.'
                : getErrorMessage(new PdfIntakeError('render-failed')),
            )
          }
        } finally {
          window.clearTimeout(renderTimer)
          if (renderTaskRef.current === task) renderTaskRef.current = null
        }
      } finally {
        currentPage.cleanup()
      }
    }

    setPreviewErrorMessage('')
    void renderCurrentPage().catch((error: unknown) => {
      if (!cancelled) setPreviewErrorMessage(getErrorMessage(error))
    })
    return () => {
      cancelled = true
      window.clearTimeout(renderTimer)
      renderTaskRef.current?.cancel()
      renderTaskRef.current = null
    }
  }, [document, isVisible, pageNumber, renderRevision, viewerWidth, zoom])

  useEffect(() => {
    let isMounted = true
    const dispose = () => {
      generationRef.current += 1
      operationRef.current?.cancel()
      operationRef.current = null
      renderTaskRef.current?.cancel()
      renderTaskRef.current = null
      const current = documentRef.current
      documentRef.current = null
      if (current !== null) {
        void current.destroy().catch(() => {
          if (isMounted) {
            setErrorMessage(
              getErrorMessage(new PdfIntakeError('cleanup-failed')),
            )
          }
        })
      }
    }
    window.addEventListener('pagehide', dispose)
    return () => {
      isMounted = false
      window.removeEventListener('pagehide', dispose)
      dispose()
    }
  }, [])

  function chooseFile() {
    fileInputRef.current?.click()
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    setIsDragging(false)
    startIntake(event.dataTransfer.files[0])
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    startIntake(file)
  }

  const phaseLabel =
    progress.phase === 'reading'
      ? 'Reading the file locally'
      : progress.phase === 'checking'
        ? 'Checking PDF safety and pages'
        : 'PDF ready'

  return (
    <section aria-labelledby="pdf-workspace-title" className="pdf-workspace">
      <header className="pdf-workspace-header">
        <div>
          <p className="eyebrow">PRIVATE WORKFLOW · LOCAL PDF</p>
          <h2 id="pdf-workspace-title">Your document</h2>
          <p>
            This blank PDF stays in this tab. The app does not upload documents
            or submit forms.
          </p>
        </div>
        <button className="pdf-secondary-button" onClick={onClose} type="button">
          Back to profile
        </button>
      </header>

      <input
        accept=".pdf,application/pdf"
        aria-label="Choose a PDF file"
        className="pdf-file-input"
        disabled={isProcessing}
        onChange={handleFileChange}
        ref={fileInputRef}
        tabIndex={-1}
        type="file"
      />

      {document === null && !isProcessing && (
        <div
          className={`pdf-dropzone${isDragging ? ' is-dragging' : ''}`}
          onDragEnter={(event) => {
            event.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={(event) => {
            const relatedTarget = event.relatedTarget
            if (
              !(relatedTarget instanceof Node) ||
              !event.currentTarget.contains(relatedTarget)
            ) {
              setIsDragging(false)
            }
          }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={handleDrop}
          role="region"
          aria-label="Open a blank PDF"
        >
          <span aria-hidden="true" className="pdf-dropzone-icon">
            PDF
          </span>
          <h3>Open a blank PDF</h3>
          <p>Drop a file here, or choose one from this device.</p>
          <p className="pdf-limit-note">
            PDF only · up to 10 MiB · no more than 15 pages
          </p>
          <button
            className="pdf-primary-button"
            disabled={isProcessing}
            onClick={chooseFile}
            type="button"
          >
            Choose a PDF
          </button>
        </div>
      )}

      {isProcessing && (
        <div className="pdf-processing" role="status" aria-live="polite">
          <span className="pdf-spinner" aria-hidden="true" />
          <div>
            <strong>{isCancelling ? 'Cancelling local processing' : phaseLabel}</strong>
            <progress
              aria-label="PDF intake progress"
              max={100}
              value={isCancelling ? undefined : progress.percent}
            />
            <span>{isCancelling ? 'Stopping worker…' : `${progress.percent}%`}</span>
          </div>
          <button
            className="pdf-secondary-button"
            onClick={cancelIntake}
              disabled={isCancelling}
            type="button"
          >
              {isCancelling ? 'Cancelling…' : 'Cancel processing'}
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="pdf-error" role="alert">
          <p>{errorMessage}</p>
          <button
            className="pdf-secondary-button"
            disabled={isProcessing}
            onClick={chooseFile}
            type="button"
          >
            Try another PDF
          </button>
        </div>
      )}

      {document !== null && (
        <>
          <div className="pdf-controls">
            <div className="pdf-document-meta">
              <strong>PDF open in this tab</strong>
              <span>
                {document.pageCount} {document.pageCount === 1 ? 'page' : 'pages'}
                {document.widgetCount > 0
                  ? ` · ${document.widgetCount} blank form fields`
                  : ''}
              </span>
            </div>
            <div aria-label="PDF preview controls" className="pdf-control-group">
              <button
                aria-label="Previous page"
                className="pdf-icon-button"
                disabled={pageNumber <= 1}
                onClick={() => setPageNumber((current) => current - 1)}
                type="button"
              >
                <span aria-hidden="true">−</span>
              </button>
              <output aria-label="Current page">
                Page {pageNumber} of {document.pageCount}
              </output>
              <button
                aria-label="Next page"
                className="pdf-icon-button"
                disabled={pageNumber >= document.pageCount}
                onClick={() => setPageNumber((current) => current + 1)}
                type="button"
              >
                <span aria-hidden="true">+</span>
              </button>
              <span aria-hidden="true" className="pdf-control-divider" />
              <button
                aria-label="Zoom out"
                className="pdf-icon-button"
                disabled={zoom <= MIN_ZOOM}
                onClick={() =>
                  setZoom((current) =>
                    Math.max(MIN_ZOOM, current - ZOOM_INCREMENT),
                  )
                }
                type="button"
              >
                <span aria-hidden="true">−</span>
              </button>
              <span className="pdf-zoom-label">{Math.round(zoom * 100)}%</span>
              <button
                aria-label="Zoom in"
                className="pdf-icon-button"
                disabled={zoom >= MAX_ZOOM}
                onClick={() =>
                  setZoom((current) => Math.min(MAX_ZOOM, current + ZOOM_INCREMENT))
                }
                type="button"
              >
                <span aria-hidden="true">+</span>
              </button>
              <button
                className="pdf-fit-button"
                onClick={() => setZoom(1)}
                type="button"
              >
                Fit to width
              </button>
            </div>
            <div className="pdf-document-actions">
              <button
                className="pdf-secondary-button"
                disabled={isProcessing}
                onClick={chooseFile}
                type="button"
              >
                Replace PDF
              </button>
              <button
                className="pdf-secondary-button"
                onClick={() => void removeDocument()}
                type="button"
              >
                Remove PDF
              </button>
            </div>
          </div>
          <div className="pdf-viewer" ref={viewerRef}>
            {previewErrorMessage ? (
              <div className="pdf-page-error" role="status">
                {previewErrorMessage}
                <button
                  className="pdf-secondary-button"
                  onClick={() => setRenderRevision((revision) => revision + 1)}
                  type="button"
                >
                  Retry page
                </button>
              </div>
            ) : (
              <canvas
                aria-label={`Rendered page ${pageNumber} of ${document.pageCount}`}
                className="pdf-canvas"
                ref={canvasRef}
                role="img"
              />
            )}
          </div>
        </>
      )}
    </section>
  )
}
