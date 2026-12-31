import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  FieldDescriptorSchema,
  ProfileFieldIdSchema,
  PROFILE_FIELD_IDS,
  PROFILE_FIELD_LABELS,
  type Profile,
  type ProfileFieldId,
} from '../domain/schema'
import {
  resolveProfileValue,
  validateManualMapping,
} from '../policy/field-policy'
import {
  createMatchFieldMetadata,
  matchFormFields,
  isLocalAiEligibleField,
  type FieldMatchCandidate,
} from '../matching/field-matcher'
import { getLocalAiCandidate } from '../matching/local-embedding'
import { useLocalEmbedding } from '../matching/useLocalEmbedding'
import {
  ManualTextPlacementSchema,
  mergePdfTargetFields,
  nudgePdfRectangle,
  pdfRectangleToViewport,
  resizePdfRectangleFromViewportCorner,
  viewportDragToPdfRectangle,
  type ManualTextPlacement,
  type PdfMatrix,
  type PdfRectangle,
  type PdfTargetField,
} from './pdf-fields'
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
  profile: Profile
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
  cssScale: number
  renderScale: number
}

interface PageView {
  pageNumber: number
  width: number
  height: number
  matrix: PdfMatrix
  visiblePage: PdfRectangle
}

interface PointerGesture {
  kind: 'place' | 'move' | 'resize'
  pointerId: number
  start: { x: number; y: number }
  placementId?: string
  initialRectangle?: PdfRectangle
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
    cssScale,
    renderScale,
  }
}

export default function PdfWorkspace({
  profile,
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
  const [targetFields, setTargetFields] = useState<PdfTargetField[]>([])
  const [localAiCandidates, setLocalAiCandidates] = useState<
    readonly FieldMatchCandidate[]
  >([])
  const localAi = useLocalEmbedding()
  const [selectedMatchKeys, setSelectedMatchKeys] = useState<
    Readonly<Partial<Record<string, ProfileFieldId>>>
  >({})
  const [manualPlacements, setManualPlacements] = useState<
    ManualTextPlacement[]
  >([])
  const [pageView, setPageView] = useState<PageView | null>(null)
  const [lensRevision, setLensRevision] = useState(0)
  const [manualLabel, setManualLabel] = useState('')
  const [manualProfileField, setManualProfileField] =
    useState<ProfileFieldId>('fullName')
  const [visualConfirmation, setVisualConfirmation] = useState(false)
  const [isAddingTextArea, setIsAddingTextArea] = useState(false)
  const [selectedPlacementId, setSelectedPlacementId] = useState('')
  const [selectedTargetId, setSelectedTargetId] = useState('')
  const [placementError, setPlacementError] = useState('')
  const [draftPlacementRect, setDraftPlacementRect] =
    useState<PdfRectangle | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const viewerRef = useRef<HTMLDivElement>(null)
  const pageSurfaceRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const contextCanvasRef = useRef<HTMLCanvasElement>(null)
  const documentRef = useRef<OpenPdfDocument | null>(null)
  const operationRef = useRef<PdfIntakeOperation | null>(null)
  const renderTaskRef = useRef<PdfRenderTask | null>(null)
  const renderSettledRef = useRef(Promise.resolve())
  const generationRef = useRef(0)
  const resetRevisionRef = useRef(sessionResetRevision)
  const profileRevisionRef = useRef(profile.revision)
  const pointerGestureRef = useRef<PointerGesture | null>(null)
  const undoHistoryRef = useRef<ManualTextPlacement[][]>([])
  const placementSequenceRef = useRef(0)

  const manualPolicy =
    manualLabel.trim().length > 0
      ? validateManualMapping(
          {
            id: 'manual-pdf-target',
            label: manualLabel.trim(),
            isHidden: false,
            isPrefilled: false,
            isReadOnly: false,
          },
          manualProfileField,
        )
      : null
  const selectedTarget = targetFields.find(
    (field) => field.id === selectedTargetId,
  )
  const selectedPlacement = manualPlacements.find(
    (placement) => placement.id === selectedPlacementId,
  )
  const profileKeyNames = PROFILE_FIELD_IDS.filter(
    (fieldId) => profile.values[fieldId] !== undefined,
  )
  const pdfFieldDescriptors = targetFields.map((field) => {
    const metadata = createMatchFieldMetadata({
      id: field.id,
      label: field.label,
      sectionContext: field.nearbyContext,
      fieldType: field.fieldType,
      isVisible: !field.isHidden,
      isPrefilled: field.isPrefilled,
      isReadOnly: field.isReadOnly || field.isLocked,
      hasContradictoryLabels: field.labelSource === 'conflict',
    })
    return {
      field,
      metadata,
      descriptor: FieldDescriptorSchema.parse({
        id: field.id,
        label: field.label,
        sectionContext: metadata.sectionContext,
        isHidden: field.isHidden,
        isPrefilled: field.isPrefilled,
        isReadOnly: field.isReadOnly || field.isLocked,
      }),
    }
  })
  const pdfMatches = matchFormFields({
    fields: pdfFieldDescriptors.map(({ metadata }) => metadata),
    availableKeyNames: profileKeyNames,
    admissibleFieldTypes: ['single-line-text'],
  })
  const eligibleAiFieldCount = pdfFieldDescriptors.filter(({ metadata }) => {
    const ruleCandidate = pdfMatches.find(
      (candidate) => candidate.targetFieldId === metadata.id,
    )
    return (
      ruleCandidate !== undefined &&
      isLocalAiEligibleField(metadata, ruleCandidate)
    )
  }).length

  function getPdfMatch(targetFieldId: string): FieldMatchCandidate {
    const aiCandidate = localAiCandidates.find(
      (candidate) => candidate.targetFieldId === targetFieldId,
    )
    if (aiCandidate !== undefined) return aiCandidate
    const match = pdfMatches.find(
      (candidate) => candidate.targetFieldId === targetFieldId,
    )
    if (match === undefined) {
      throw new Error(`Missing PDF matcher result for ${targetFieldId}.`)
    }
    return match
  }

  function getPdfResolvedValue(
    targetFieldId: string,
  ): string | undefined {
    const selectedKey = selectedMatchKeys[targetFieldId]
    if (selectedKey === undefined) return undefined
    const target = pdfFieldDescriptors.find(
      (item) => item.field.id === targetFieldId,
    )
    if (target === undefined) {
      throw new Error(`Missing PDF field descriptor for ${targetFieldId}.`)
    }
    const resolution = resolveProfileValue(
      profile,
      target.descriptor,
      selectedKey,
      target.metadata.sectionContext,
      getPdfMatch(targetFieldId).source === 'local-ai'
        ? 'local-ai'
        : 'deterministic',
    )
    return resolution.state === 'available' ? resolution.value : undefined
  }

  function selectPdfCandidate(targetFieldId: string) {
    const match = getPdfMatch(targetFieldId)
    if (
      (match.state !== 'possible-match' &&
        match.state !== 'missing-value') ||
      match.candidateKey === undefined
    ) {
      return
    }
    setSelectedMatchKeys((current) => ({
      ...current,
      [targetFieldId]: match.candidateKey,
    }))
  }

  async function runLocalAi() {
    const embeddings = await localAi.run(
      pdfFieldDescriptors.map(({ metadata }) => metadata),
      pdfMatches,
    )
    if (embeddings === null) return

    const candidates = pdfFieldDescriptors.flatMap(({ metadata }) => {
      const candidate = getLocalAiCandidate({
        fields: pdfFieldDescriptors.map((item) => item.metadata),
        ruleCandidates: pdfMatches,
        availableKeyNames: profileKeyNames,
        embeddings,
      }, metadata.id)
      return candidate === undefined ? [] : [candidate]
    })
    setLocalAiCandidates(candidates)
  }

  useEffect(() => {
    if (profileRevisionRef.current !== profile.revision) {
      profileRevisionRef.current = profile.revision
      setSelectedMatchKeys({})
      setLocalAiCandidates([])
      localAi.reset()
    }
  }, [localAi.reset, profile.revision])

  useEffect(() => {
    const source = canvasRef.current
    const contextCanvas = contextCanvasRef.current
    if (
      !isVisible ||
      source === null ||
      contextCanvas === null ||
      pageView === null ||
      pageView.pageNumber !== pageNumber ||
      source.width === 0 ||
      source.height === 0
    ) {
      return
    }

    const context = contextCanvas.getContext('2d')
    if (context === null) return
    const targetWidget = selectedTarget?.widgets.find(
      (widget) => widget.pageNumber === pageNumber,
    )
    const selectedRegion =
      selectedPlacement?.pageNumber === pageNumber
        ? selectedPlacement.rectangle
        : targetWidget?.rectangle
    const pageWidth = pageView.visiblePage.xMax - pageView.visiblePage.xMin
    const pageHeight = pageView.visiblePage.yMax - pageView.visiblePage.yMin
    const region =
      selectedRegion ??
      {
        xMin: pageView.visiblePage.xMin + pageWidth / 2 - Math.min(90, pageWidth / 4),
        xMax: pageView.visiblePage.xMin + pageWidth / 2 + Math.min(90, pageWidth / 4),
        yMin: pageView.visiblePage.yMin + pageHeight / 2 - Math.min(45, pageHeight / 8),
        yMax: pageView.visiblePage.yMin + pageHeight / 2 + Math.min(45, pageHeight / 8),
      }
    const viewportRect = pdfRectangleToViewport(region, pageView.matrix)
    const pixelScaleX = source.width / pageView.width
    const pixelScaleY = source.height / pageView.height
    const marginX = Math.max(24, viewportRect.width * 0.8) * pixelScaleX
    const marginY = Math.max(18, viewportRect.height * 1.2) * pixelScaleY
    const left = Math.max(0, viewportRect.left * pixelScaleX - marginX)
    const top = Math.max(0, viewportRect.top * pixelScaleY - marginY)
    const right = Math.min(
      source.width,
      (viewportRect.left + viewportRect.width) * pixelScaleX + marginX,
    )
    const bottom = Math.min(
      source.height,
      (viewportRect.top + viewportRect.height) * pixelScaleY + marginY,
    )
    const sourceWidth = right - left
    const sourceHeight = bottom - top
    if (sourceWidth <= 0 || sourceHeight <= 0) return

    context.clearRect(0, 0, contextCanvas.width, contextCanvas.height)
    context.fillStyle = '#fffdf8'
    context.fillRect(0, 0, contextCanvas.width, contextCanvas.height)
    const scale = Math.min(
      contextCanvas.width / sourceWidth,
      contextCanvas.height / sourceHeight,
    )
    const destinationWidth = sourceWidth * scale
    const destinationHeight = sourceHeight * scale
    context.drawImage(
      source,
      left,
      top,
      sourceWidth,
      sourceHeight,
      (contextCanvas.width - destinationWidth) / 2,
      (contextCanvas.height - destinationHeight) / 2,
      destinationWidth,
      destinationHeight,
    )
  }, [
    isVisible,
    lensRevision,
    manualPlacements,
    pageNumber,
    pageView,
    selectedPlacement,
    selectedTarget,
  ])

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
    localAi.reset()
    cancelIntake()
    cancelRender()
    const current = documentRef.current
    documentRef.current = null
    setDocument(null)
    setPageNumber(1)
    setZoom(1)
    setErrorMessage('')
    setPreviewErrorMessage('')
    setPageView(null)
    setTargetFields([])
    setLocalAiCandidates([])
    setSelectedMatchKeys({})
    setManualPlacements([])
    setSelectedPlacementId('')
    setSelectedTargetId('')
    setIsAddingTextArea(false)
    undoHistoryRef.current = []
    onDocumentWorkChange(operationRef.current !== null)
    try {
      await releaseDocument(current)
    } catch {
      setErrorMessage(getErrorMessage(new PdfIntakeError('cleanup-failed')))
    }
  }

  function resetForSession() {
    localAi.reset()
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
    setPageView(null)
    setTargetFields([])
    setLocalAiCandidates([])
    setSelectedMatchKeys({})
    setManualPlacements([])
    setSelectedPlacementId('')
    setSelectedTargetId('')
    setIsAddingTextArea(false)
    setDraftPlacementRect(null)
    pointerGestureRef.current = null
    undoHistoryRef.current = []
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
    localAi.reset()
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
        const foundFields: PdfTargetField[] = []
        try {
          for (
            let targetPage = 1;
            targetPage <= nextDocument.pageCount;
            targetPage += 1
          ) {
            foundFields.push(
              ...(await nextDocument.getFieldTargets(targetPage)),
            )
            if (
              generation !== generationRef.current ||
              operationRef.current !== operation
            ) {
              await nextDocument.destroy()
              return
            }
          }
        } catch {
          await nextDocument.destroy()
          throw new PdfIntakeError('processing-failed')
        }
        const detectedFields = mergePdfTargetFields(foundFields)
        const previousDocument = documentRef.current
        cancelRender()
        documentRef.current = nextDocument
        setDocument(nextDocument)
        setTargetFields(detectedFields)
        setLocalAiCandidates([])
        setSelectedMatchKeys({})
        setManualPlacements([])
        setPageView(null)
        setSelectedPlacementId('')
        setSelectedTargetId('')
        setIsAddingTextArea(false)
        setDraftPlacementRect(null)
        pointerGestureRef.current = null
        undoHistoryRef.current = []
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
  }, [localAi.reset, sessionResetRevision])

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
    setPageView(null)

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
        const cssViewport = currentPage.getViewport(settings.cssScale)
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
        setPageView({
          pageNumber,
          width: settings.cssWidth,
          height: settings.cssHeight,
          matrix: cssViewport.transform,
          visiblePage: currentPage.visiblePage,
        })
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
          if (!cancelled) setLensRevision((revision) => revision + 1)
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
      setPageView(null)
      setTargetFields([])
      setSelectedMatchKeys({})
      setManualPlacements([])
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

  function getPagePoint(event: { clientX: number; clientY: number }) {
    const surface = pageSurfaceRef.current
    if (surface === null) return null
    const bounds = surface.getBoundingClientRect()
    return {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    }
  }

  function savePlacementUndoState() {
    undoHistoryRef.current.push([...manualPlacements])
    if (undoHistoryRef.current.length > 50) {
      undoHistoryRef.current.shift()
    }
  }

  function startPointerGesture(
    event: ReactPointerEvent<HTMLElement>,
    kind: PointerGesture['kind'],
    placementId?: string,
  ) {
    if (event.button !== 0 || pageView?.pageNumber !== pageNumber) return
    const start = getPagePoint(event)
    if (start === null) return
    event.preventDefault()
    event.stopPropagation()
    const placement = manualPlacements.find(
      (candidate) => candidate.id === placementId,
    )
    if (kind !== 'place' && placement === undefined) return
    if (kind !== 'place') {
      savePlacementUndoState()
      if (placementId !== undefined) setSelectedPlacementId(placementId)
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    pointerGestureRef.current = {
      kind,
      pointerId: event.pointerId,
      start,
      ...(placementId === undefined ? {} : { placementId }),
      ...(placement === undefined
        ? {}
        : { initialRectangle: placement.rectangle }),
    }
    setDraftPlacementRect(null)
    setPlacementError('')
  }

  function handleSurfacePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!isAddingTextArea) return
    if (!visualConfirmation) {
      setPlacementError('Confirm the printed label and empty area before placing text.')
      return
    }
    if (manualPolicy === null || !manualPolicy.allowed) {
      setPlacementError(
        manualPolicy?.reason ?? 'Enter a supported label and profile field.',
      )
      return
    }
    startPointerGesture(event, 'place')
  }

  function handleSurfacePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const gesture = pointerGestureRef.current
    if (
      gesture === null ||
      gesture.pointerId !== event.pointerId ||
      pageView === null
    ) {
      return
    }
    const currentPoint = getPagePoint(event)
    if (currentPoint === null) return
    try {
      if (gesture.kind === 'place') {
        setDraftPlacementRect(
          viewportDragToPdfRectangle(
            pageView.matrix,
            gesture.start,
            currentPoint,
            pageView.visiblePage,
          ),
        )
        return
      }
      if (
        gesture.placementId === undefined ||
        gesture.initialRectangle === undefined
      ) {
        return
      }
      const nextRectangle =
        gesture.kind === 'move'
          ? nudgePdfRectangle(
              gesture.initialRectangle,
              pageView.matrix,
              currentPoint.x - gesture.start.x,
              currentPoint.y - gesture.start.y,
              pageView.visiblePage,
            )
          : resizePdfRectangleFromViewportCorner(
              gesture.initialRectangle,
              pageView.matrix,
              currentPoint,
              pageView.visiblePage,
            )
      setManualPlacements((current) =>
        current.map((placement) =>
          placement.id === gesture.placementId
            ? { ...placement, rectangle: nextRectangle }
            : placement,
        ),
      )
    } catch (error) {
      setDraftPlacementRect(null)
      setPlacementError(
        error instanceof Error
          ? error.message
          : 'This placement is outside the visible page.',
      )
    }
  }

  function handleSurfacePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const gesture = pointerGestureRef.current
    if (gesture === null || gesture.pointerId !== event.pointerId) return
    if (gesture.kind === 'place' && draftPlacementRect !== null) {
      try {
        const id = `manual-p${pageNumber}-${++placementSequenceRef.current}`
        const placement = ManualTextPlacementSchema.parse({
          id,
          pageNumber,
          label: manualLabel.trim(),
          profileFieldId: manualProfileField,
          rectangle: draftPlacementRect,
          visuallyConfirmed: true,
        })
        savePlacementUndoState()
        setManualPlacements((current) => [...current, placement])
        setSelectedPlacementId(placement.id)
        setPlacementError('')
        setIsAddingTextArea(false)
      } catch {
        setPlacementError('Drag a larger text area inside the visible page.')
      }
    }
    pointerGestureRef.current = null
    setDraftPlacementRect(null)
  }

  function undoPlacement() {
    const previous = undoHistoryRef.current.pop()
    if (previous === undefined) return
    setManualPlacements(previous)
    setSelectedPlacementId(previous.at(-1)?.id ?? '')
    setPlacementError('')
  }

  function removePlacement(placementId: string) {
    savePlacementUndoState()
    setManualPlacements((current) =>
      current.filter((placement) => placement.id !== placementId),
    )
    setSelectedPlacementId('')
  }

  function handlePlacementKeyDown(
    event: ReactKeyboardEvent<HTMLDivElement>,
    placement: ManualTextPlacement,
  ) {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      removePlacement(placement.id)
      return
    }
    const directions: Record<string, readonly [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }
    const direction = directions[event.key]
    if (direction === undefined || pageView?.pageNumber !== pageNumber) return
    event.preventDefault()
    savePlacementUndoState()
    try {
      const currentBox = pdfRectangleToViewport(
        placement.rectangle,
        pageView.matrix,
      )
      const rectangle = event.shiftKey
        ? resizePdfRectangleFromViewportCorner(
            placement.rectangle,
            pageView.matrix,
            {
              x: currentBox.left + currentBox.width + direction[0],
              y: currentBox.top + currentBox.height + direction[1],
            },
            pageView.visiblePage,
          )
        : nudgePdfRectangle(
            placement.rectangle,
            pageView.matrix,
            direction[0],
            direction[1],
            pageView.visiblePage,
          )
      setManualPlacements((current) =>
        current.map((candidate) =>
          candidate.id === placement.id
            ? { ...candidate, rectangle }
            : candidate,
        ),
      )
    } catch {
      setPlacementError('This placement cannot move farther outside the page.')
    }
  }

  function beginManualPlacement() {
    if (!visualConfirmation) {
      setPlacementError('Confirm the printed label and empty area before placing text.')
      return
    }
    if (manualPolicy === null || !manualPolicy.allowed) {
      setPlacementError(
        manualPolicy?.reason ?? 'Enter a supported label and profile field.',
      )
      return
    }
    setPlacementError('')
    setIsAddingTextArea(true)
  }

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
              <div
                className={`pdf-page-surface${isAddingTextArea ? ' is-placement-mode' : ''}`}
                onPointerCancel={handleSurfacePointerUp}
                onPointerDown={handleSurfacePointerDown}
                onPointerMove={handleSurfacePointerMove}
                onPointerUp={handleSurfacePointerUp}
                ref={pageSurfaceRef}
                style={
                  pageView?.pageNumber === pageNumber
                    ? { width: pageView.width, height: pageView.height }
                    : undefined
                }
              >
                <canvas
                  aria-label={`Rendered page ${pageNumber} of ${document.pageCount}`}
                  className="pdf-canvas"
                  ref={canvasRef}
                  role="img"
                />
                {pageView?.pageNumber === pageNumber && (
                  <>
                    {targetFields.flatMap((field) =>
                      field.supported
                        ? field.widgets
                            .filter((widget) => widget.pageNumber === pageNumber)
                            .map((widget) => {
                              const box = pdfRectangleToViewport(
                                widget.rectangle,
                                pageView.matrix,
                              )
                              return (
                                <button
                                  aria-label={`Detected field ${field.label}, page ${pageNumber}`}
                                  className={`pdf-detected-field${selectedTargetId === field.id ? ' is-selected' : ''}`}
                                  key={`${field.id}-${widget.identity}`}
                                  onClick={() => setSelectedTargetId(field.id)}
                                  style={{
                                    left: box.left,
                                    top: box.top,
                                    width: box.width,
                                    height: box.height,
                                  }}
                                  title={`${field.label}${field.required ? ', required' : ''}`}
                                  type="button"
                                />
                              )
                            })
                        : [],
                    )}
                    {manualPlacements
                      .filter((placement) => placement.pageNumber === pageNumber)
                      .map((placement) => {
                        const box = pdfRectangleToViewport(
                          placement.rectangle,
                          pageView.matrix,
                        )
                        return (
                          <div
                            aria-label={`Text area ${placement.label}, profile field ${PROFILE_FIELD_LABELS[placement.profileFieldId]}. Use arrow keys to move, Shift and arrow keys to resize, or Delete to remove.`}
                            aria-pressed={selectedPlacementId === placement.id}
                            className={`pdf-manual-placement${selectedPlacementId === placement.id ? ' is-selected' : ''}`}
                            key={placement.id}
                            onClick={() => setSelectedPlacementId(placement.id)}
                            onKeyDown={(event) =>
                              handlePlacementKeyDown(event, placement)
                            }
                            onPointerDown={(event) =>
                              startPointerGesture(event, 'move', placement.id)
                            }
                            role="button"
                            style={{
                              left: box.left,
                              top: box.top,
                              width: box.width,
                              height: box.height,
                            }}
                            tabIndex={0}
                          >
                            <span>{placement.label}</span>
                            <span
                              aria-hidden="true"
                              className="pdf-placement-resize-handle"
                              onPointerDown={(event) =>
                                startPointerGesture(event, 'resize', placement.id)
                              }
                            />
                          </div>
                        )
                      })}
                    {draftPlacementRect !== null && (
                      <div
                        aria-hidden="true"
                        className="pdf-manual-placement is-draft"
                        style={pdfRectangleToViewport(
                          draftPlacementRect,
                          pageView.matrix,
                        )}
                      >
                        <span>{manualLabel}</span>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
          <section aria-label="PDF fields and manual text areas" className="pdf-fields-panel">
            <div className="pdf-fields-heading">
              <div>
                <p className="eyebrow">FIELD REVIEW</p>
                <h3>Detected fields</h3>
              </div>
              <span>{targetFields.length} {targetFields.length === 1 ? 'field' : 'fields'}</span>
            </div>
            <p className="pdf-fields-intro">
              Only empty, visible, unlocked single-line text fields are eligible.
              Checkboxes, selections and other controls stay outside text placement.
              Scanned pages can be used as visual templates; KagazMukt cannot verify
              their printed labels or detect blank lines.
            </p>
            {eligibleAiFieldCount > 0 && (
              <div className="local-ai-controls">
                <div>
                  <p className="local-ai-note" id="pdf-ai-note">
                    Optional CPU matching for safe, unresolved English labels.
                    The first use loads about 39 MB (37 MiB) of same-origin
                    model and runtime files. Only normalized field labels and fixed key
                    descriptions enter the worker; profile values, PDF bytes,
                    and nearby text stay out of AI.
                  </p>
                  {localAi.state.message && (
                    <p
                      aria-live="polite"
                      className="local-ai-status"
                      role="status"
                    >
                      {localAi.state.message}
                    </p>
                  )}
                </div>
                <div className="local-ai-actions">
                  <button
                    aria-describedby="pdf-ai-note"
                    className="pdf-secondary-button"
                    disabled={
                      localAi.state.phase === 'loading' ||
                      localAi.state.phase === 'unavailable'
                    }
                    onClick={() => void runLocalAi()}
                    type="button"
                  >
                    {localAi.state.phase === 'error'
                      ? 'Retry on-device AI'
                      : 'Use on-device AI'}
                  </button>
                  {localAi.state.phase === 'loading' && (
                    <button
                      className="pdf-secondary-button"
                      onClick={localAi.cancel}
                      type="button"
                    >
                      Cancel AI matching
                    </button>
                  )}
                </div>
              </div>
            )}
            {targetFields.length === 0 ? (
              <p className="pdf-no-fields">
                No fillable text widgets were found. You can still add a text area
                after visually confirming its printed label and empty region.
              </p>
            ) : (
              <ul className="pdf-target-list">
                {targetFields.map((field) => {
                  const match = getPdfMatch(field.id)
                  const selectedKey = selectedMatchKeys[field.id]
                  const resolvedValue = getPdfResolvedValue(field.id)
                  return (
                    <li key={field.id}>
                      <button
                        aria-pressed={selectedTargetId === field.id}
                        className="pdf-target-row"
                        onClick={() => {
                          setSelectedTargetId(field.id)
                          const firstWidget = field.widgets[0]
                          if (firstWidget !== undefined) {
                            setPageNumber(firstWidget.pageNumber)
                          }
                        }}
                        type="button"
                      >
                        <span>
                          <strong>{field.label}</strong>
                          <small>
                            Page {field.widgets[0]?.pageNumber ?? '—'} ·{' '}
                            {field.labelSource.replaceAll('-', ' ')}
                            {field.required ? ' · required' : ''}
                          </small>
                          <small>
                            {field.fieldType === 'single-line-text'
                              ? 'Single-line text'
                              : 'Unsupported control'}
                            {field.maxLength !== undefined
                              ? ` · up to ${field.maxLength} characters`
                              : ''}
                            {field.widgets.length > 1
                              ? ` · ${field.widgets.length} shared placements`
                              : ''}
                          </small>
                          {field.nearbyContext && (
                            <small>
                              Nearby printed text: {field.nearbyContext}
                            </small>
                          )}
                          {field.reason && (
                            <small className="pdf-target-reason">
                              {field.reason}
                            </small>
                          )}
                        </span>
                        <span
                          className={
                            field.supported
                              ? 'pdf-field-supported'
                              : 'pdf-field-unsupported'
                          }
                        >
                          {field.supported ? 'Text field' : 'Not supported'}
                        </span>
                      </button>
                      <div className="pdf-match-result">
                        <p>
                          <strong>
                            {match.state === 'possible-match'
                              ? 'Possible match'
                              : match.state === 'missing-value'
                                ? 'Missing profile value'
                                : match.state === 'blocked-field'
                                  ? 'Blocked field'
                                  : 'No match · manual review'}
                          </strong>
                          {' · '}
                          {match.source.replaceAll('-', ' ')}
                          {match.source === 'local-ai'
                            ? ' · a suggestion only; not approval'
                            : ' · deterministic rule, not a probability'}
                        </p>
                        <p>{match.reason}</p>
                        {(match.state === 'possible-match' ||
                          match.state === 'missing-value') &&
                          match.candidateKey !== undefined && (
                            <button
                              aria-label={`Select ${PROFILE_FIELD_LABELS[match.candidateKey]} key for ${field.label}`}
                              className="pdf-secondary-button"
                              disabled={selectedKey === match.candidateKey}
                              onClick={() => selectPdfCandidate(field.id)}
                              type="button"
                            >
                              {selectedKey === match.candidateKey
                                ? `${PROFILE_FIELD_LABELS[match.candidateKey]} selected`
                                : `Select ${PROFILE_FIELD_LABELS[match.candidateKey]}`}
                            </button>
                          )}
                        <p className="pdf-matched-value">
                          {selectedKey === undefined
                            ? 'No profile value shown until you select the candidate key.'
                            : resolvedValue ??
                              'No value is available for the selected profile key.'}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="pdf-manual-editor">
              <div>
                <h4>Add a text area</h4>
                <p>
                  Type the label and choose an approved profile field. A manual
                  placement never fills a value by itself.
                </p>
              </div>
              <div className="pdf-label-review">
                <figure className="pdf-context-lens">
                  <figcaption>
                    Printed-page close-up · local pixels, not OCR
                  </figcaption>
                  <canvas
                    aria-label="Magnified printed page region"
                    className="pdf-context-canvas"
                    height={150}
                    ref={contextCanvasRef}
                    role="img"
                    width={360}
                  />
                  <strong>
                    {selectedTarget?.nearbyContext ||
                      'Inspect the printed page visually; no label was detected.'}
                  </strong>
                </figure>
              <label>
                Type the label you can see
                <input
                  maxLength={120}
                  onChange={(event) => {
                    setManualLabel(event.currentTarget.value)
                    setPlacementError('')
                  }}
                  type="text"
                  value={manualLabel}
                />
              </label>
              </div>
              <label>
                Profile field
                <select
                  onChange={(event) =>
                    {
                      const parsedField = ProfileFieldIdSchema.safeParse(
                        event.currentTarget.value,
                      )
                      if (parsedField.success) {
                        setManualProfileField(parsedField.data)
                      }
                    }
                  }
                  value={manualProfileField}
                >
                  {PROFILE_FIELD_IDS.map((fieldId) => (
                    <option key={fieldId} value={fieldId}>
                      {PROFILE_FIELD_LABELS[fieldId]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="pdf-visual-confirmation">
                <input
                  checked={visualConfirmation}
                  onChange={(event) =>
                    setVisualConfirmation(event.currentTarget.checked)
                  }
                  type="checkbox"
                />
                I confirmed the printed label and empty region on the page.
              </label>
              {manualPolicy !== null && !manualPolicy.allowed && (
                <p className="pdf-target-reason" role="status">
                  {manualPolicy.reason}
                </p>
              )}
              {placementError && (
                <p className="pdf-target-reason" role="alert">
                  {placementError}
                </p>
              )}
              {isAddingTextArea && (
                <p aria-live="polite" className="pdf-placement-instruction" role="status">
                  Drag across the blank area on page {pageNumber}. Move the region
                  with pointer or arrow keys; resize from its corner.
                </p>
              )}
              <div className="pdf-placement-actions">
                <button
                  className="pdf-primary-button"
                  disabled={
                    manualLabel.trim().length === 0 ||
                    manualPolicy === null ||
                    !manualPolicy.allowed ||
                    !visualConfirmation ||
                    isAddingTextArea
                  }
                  onClick={beginManualPlacement}
                  type="button"
                >
                  {isAddingTextArea ? 'Drag on the page' : 'Add text area'}
                </button>
                <button
                  className="pdf-secondary-button"
                  disabled={undoHistoryRef.current.length === 0}
                  onClick={undoPlacement}
                  type="button"
                >
                  Undo placement
                </button>
                {selectedPlacementId && (
                  <button
                    className="pdf-secondary-button"
                    onClick={() => removePlacement(selectedPlacementId)}
                    type="button"
                  >
                    Remove selected area
                  </button>
                )}
              </div>
              {manualPlacements.length > 0 && (
                <ul aria-label="Manual text areas" className="pdf-placement-list">
                  {manualPlacements.map((placement) => (
                    <li key={placement.id}>
                      <span>
                        {placement.label} → {PROFILE_FIELD_LABELS[placement.profileFieldId]}
                        {' · '}page {placement.pageNumber}
                      </span>
                      <button
                        aria-label={`Remove ${placement.label} text area`}
                        className="pdf-text-button"
                        onClick={() => removePlacement(placement.id)}
                        type="button"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </section>
  )
}
