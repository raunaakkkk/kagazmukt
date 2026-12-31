import { z } from 'zod'
import {
  StableIdSchema,
  MAX_FIELD_LABEL_LENGTH,
  ProfileFieldIdSchema,
  type FieldDescriptor,
} from '../domain/schema'
import {
  evaluateFieldPolicy,
  type FieldPolicyResult,
} from '../policy/field-policy'

export const PdfRectangleSchema = z
  .object({
    xMin: z.number().finite(),
    yMin: z.number().finite(),
    xMax: z.number().finite(),
    yMax: z.number().finite(),
  })
  .strict()
  .refine((rect) => rect.xMax > rect.xMin && rect.yMax > rect.yMin)
export type PdfRectangle = z.infer<typeof PdfRectangleSchema>

export const PdfFieldWidgetSchema = z
  .object({
    identity: z.string().min(1).max(120),
    pageNumber: z.number().int().min(1).max(15),
    rectangle: PdfRectangleSchema,
  })
  .strict()
export type PdfFieldWidget = z.infer<typeof PdfFieldWidgetSchema>

export const PdfTargetFieldSchema = z
  .object({
    id: StableIdSchema,
    fieldIdentity: z.string().min(1).max(120),
    label: z.string().min(1).max(MAX_FIELD_LABEL_LENGTH),
    labelSource: z.enum(['accessible-title', 'field-name', 'nearby-text', 'missing', 'conflict']),
    nearbyContext: z.string().max(240),
    fieldType: z.enum(['single-line-text', 'unsupported']),
    widgets: z.array(PdfFieldWidgetSchema).min(1).max(250),
    maxLength: z.number().int().min(1).max(500).optional(),
    required: z.boolean(),
    isHidden: z.boolean(),
    isPrefilled: z.boolean(),
    isReadOnly: z.boolean(),
    isLocked: z.boolean(),
    supported: z.boolean(),
    needsReview: z.boolean(),
    reason: z.string().max(160).optional(),
  })
  .strict()
export type PdfTargetField = z.infer<typeof PdfTargetFieldSchema>

export const ManualTextPlacementSchema = z
  .object({
    id: StableIdSchema,
    pageNumber: z.number().int().min(1).max(15),
    label: z.string().min(1).max(MAX_FIELD_LABEL_LENGTH),
    profileFieldId: ProfileFieldIdSchema,
    rectangle: PdfRectangleSchema,
    visuallyConfirmed: z.literal(true),
  })
  .strict()
export type ManualTextPlacement = z.infer<typeof ManualTextPlacementSchema>

export type PdfMatrix = readonly [number, number, number, number, number, number]
export type ViewportRectangle = {
  left: number
  top: number
  width: number
  height: number
}
export interface PdfTextSpan {
  text: string
  x: number
  y: number
  width: number
  height: number
}

export interface RawPdfWidget {
  identity: string
  fieldName: string
  title: string
  alternativeText: string
  fieldType: string
  fieldValue: unknown
  rectangle: number[]
  flags: number
  fieldFlags: number
  required: boolean
  maxLength: number | null
  multiLine: boolean
}

const HIDDEN_FLAGS = 2 | 32
const FIELD_READ_ONLY_FLAG = 1
const ANNOTATION_READ_ONLY_FLAG = 64
const LOCKED_FLAGS = 128 | 512
const GENERIC_FIELD_NAME =
  /^(?:field|text(?:\s*field)?|input|widget|textbox|form\s*field|formfield)(?:[\s_:#.()0-9]*)$/i

function isMeaningfulFieldName(fieldName: string): boolean {
  return fieldName.trim() !== '' && !GENERIC_FIELD_NAME.test(fieldName.trim())
}

function textNearWidget(
  rectangle: PdfRectangle,
  spans: readonly PdfTextSpan[],
): PdfTextSpan[] {
  return spans
    .map((span) => {
      const verticalDistance =
        span.y < rectangle.yMin
          ? rectangle.yMin - span.y
          : span.y > rectangle.yMax
            ? span.y - rectangle.yMax
            : 0
      const horizontalDistance =
        span.x > rectangle.xMax
          ? span.x - rectangle.xMax
          : span.x + span.width < rectangle.xMin
            ? rectangle.xMin - (span.x + span.width)
            : 0
      return { span, distance: Math.hypot(verticalDistance, horizontalDistance) }
    })
    .filter(({ span, distance }) => span.text.trim() !== '' && distance <= 48)
    .sort((left, right) => left.distance - right.distance)
    .slice(0, 3)
    .map(({ span }) => span)
}

function normalizeText(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
}

export function buildPdfTargetFields(
  pageNumber: number,
  rawWidgets: readonly RawPdfWidget[],
  textSpans: readonly PdfTextSpan[],
): PdfTargetField[] {
  const grouped = new Map<string, RawPdfWidget[]>()
  rawWidgets.forEach((widget, index) => {
    const identity = widget.fieldName.trim()
      ? `field:${widget.fieldName}`
      : `widget:${widget.identity || index + 1}`
    const group = grouped.get(identity) ?? []
    group.push(widget)
    grouped.set(identity, group)
  })

  return Array.from(grouped.entries()).map(([fieldIdentity, widgets], index) => {
    const first = widgets[0]
    if (first === undefined) throw new Error('PDF widget group is empty.')
    const titles = Array.from(
      new Set(
        widgets
          .flatMap((widget) => [
            normalizeText(widget.alternativeText),
            normalizeText(widget.title),
          ])
          .filter(Boolean),
      ),
    )
    const meaningfulNames = Array.from(
      new Set(
        widgets
          .map((widget) => normalizeText(widget.fieldName))
          .filter(isMeaningfulFieldName),
      ),
    )
    const representativeRect = normalizePdfRectangle(first.rectangle)
    const nearbySpans = textNearWidget(representativeRect, textSpans)
    const nearbyContext = normalizeText(
      nearbySpans.map((span) => span.text).join(' · '),
    ).slice(0, 240)
    const labelsConflict =
      titles.length > 1 ||
      meaningfulNames.length > 1 ||
      (titles.length > 0 &&
        meaningfulNames.length > 0 &&
        normalizeText(titles[0] ?? '').toLocaleLowerCase() !==
          normalizeText(meaningfulNames[0] ?? '').toLocaleLowerCase())
    const nearbyConflict =
      nearbySpans.length > 1 &&
      nearbySpans[0] !== undefined &&
      nearbySpans[1] !== undefined &&
      normalizeText(nearbySpans[0].text).toLocaleLowerCase() !==
        normalizeText(nearbySpans[1].text).toLocaleLowerCase()

    let labelSource: PdfTargetField['labelSource']
    let label: string
    if (labelsConflict || nearbyConflict && titles.length === 0 && meaningfulNames.length === 0) {
      labelSource = 'conflict'
      label = titles[0] ?? meaningfulNames[0] ?? nearbySpans[0]?.text ?? ''
    } else if (titles[0] !== undefined) {
      labelSource = 'accessible-title'
      label = titles[0]
    } else if (meaningfulNames[0] !== undefined) {
      labelSource = 'field-name'
      label = meaningfulNames[0]
    } else if (nearbySpans.length === 1 && nearbySpans[0] !== undefined) {
      labelSource = 'nearby-text'
      label = nearbySpans[0].text
    } else {
      labelSource = 'missing'
      label = `Unlabelled field on page ${pageNumber}`
    }

    label = normalizeText(label).slice(0, MAX_FIELD_LABEL_LENGTH)
    const anyHidden = widgets.some((widget) => (widget.flags & HIDDEN_FLAGS) !== 0)
    const anyLocked = widgets.some((widget) => (widget.flags & LOCKED_FLAGS) !== 0)
    const anyReadOnly = widgets.some(
      (widget) =>
        (widget.fieldFlags & FIELD_READ_ONLY_FLAG) !== 0 ||
        (widget.flags & ANNOTATION_READ_ONLY_FLAG) !== 0,
    )
    const anyPrefilled = widgets.some(
      (widget) =>
        widget.fieldValue !== null &&
        widget.fieldValue !== undefined &&
        widget.fieldValue !== '',
    )
    const isSingleLineText = widgets.every(
      (widget) =>
        widget.fieldType === 'Tx' &&
        !widget.multiLine &&
        widget.rectangle.length === 4,
    )
    const lengthLimits = widgets
      .map((widget) => widget.maxLength)
      .filter(
        (length): length is number =>
          length !== null && Number.isSafeInteger(length) && length > 0,
      )
    const maxLength =
      lengthLimits.length > 0 ? Math.min(...lengthLimits) : undefined
    const descriptor: FieldDescriptor = {
      id: `pdf-p${pageNumber}-f${index + 1}`,
      label,
      isHidden: anyHidden,
      isPrefilled: anyPrefilled,
      isReadOnly: anyReadOnly || anyLocked,
    }
    const policy: FieldPolicyResult = evaluateFieldPolicy(descriptor)
    let reason: string | undefined
    if (anyHidden) reason = 'Hidden fields are not shown as autofill targets.'
    else if (anyPrefilled) reason = 'Prefilled fields stay outside autofill.'
    else if (anyLocked) reason = 'Locked fields are not editable.'
    else if (anyReadOnly) reason = 'Read-only fields are not editable.'
    else if (!isSingleLineText) reason = 'Only single-line text fields are supported.'
    else if (labelSource === 'conflict') reason = 'Field labels conflict; verify the printed label.'
    else if (labelSource === 'missing') reason = 'No reliable field label was found.'
    else if (!policy.allowed) reason = policy.reason

    const parsed = PdfTargetFieldSchema.parse({
      id: descriptor.id,
      fieldIdentity: fieldIdentity.slice(0, 120),
      label,
      labelSource,
      nearbyContext,
      fieldType: isSingleLineText ? 'single-line-text' : 'unsupported',
      widgets: widgets.map((widget) => ({
        identity: widget.identity,
        pageNumber,
        rectangle: normalizePdfRectangle(widget.rectangle),
      })),
      ...(maxLength === undefined
        ? {}
        : { maxLength: Math.min(maxLength, 500) }),
      required: widgets.some((widget) => widget.required),
      isHidden: anyHidden,
      isPrefilled: anyPrefilled,
      isReadOnly: anyReadOnly,
      isLocked: anyLocked,
      supported:
        isSingleLineText &&
        !anyHidden &&
        !anyPrefilled &&
        !anyReadOnly &&
        !anyLocked &&
        !labelsConflict &&
        !(nearbyConflict && titles.length === 0 && meaningfulNames.length === 0) &&
        policy.allowed,
      needsReview:
        labelSource === 'nearby-text' ||
        labelSource === 'missing' ||
        labelSource === 'conflict',
      ...(reason === undefined ? {} : { reason }),
    })
    return parsed
  })
}

export function mergePdfTargetFields(
  fields: readonly PdfTargetField[],
): PdfTargetField[] {
  const merged = new Map<string, PdfTargetField>()
  fields.forEach((field) => {
    const current = merged.get(field.fieldIdentity)
    if (current === undefined) {
      merged.set(field.fieldIdentity, field)
      return
    }

    const labelsConflict =
      current.label.normalize('NFKC').toLowerCase() !==
      field.label.normalize('NFKC').toLowerCase()
    const reasons = [current.reason, field.reason].filter(
      (reason): reason is string => reason !== undefined,
    )
    merged.set(
      field.fieldIdentity,
      PdfTargetFieldSchema.parse({
        ...current,
        labelSource: labelsConflict ? 'conflict' : current.labelSource,
        nearbyContext: Array.from(
          new Set([current.nearbyContext, field.nearbyContext].filter(Boolean)),
        )
          .join(' · ')
          .slice(0, 240),
        fieldType:
          current.fieldType === 'single-line-text' &&
          field.fieldType === 'single-line-text'
            ? 'single-line-text'
            : 'unsupported',
        widgets: [...current.widgets, ...field.widgets].slice(0, 250),
        maxLength:
          current.maxLength === undefined
            ? field.maxLength
            : field.maxLength === undefined
              ? current.maxLength
              : Math.min(current.maxLength, field.maxLength),
        required: current.required || field.required,
        isHidden: current.isHidden || field.isHidden,
        isPrefilled: current.isPrefilled || field.isPrefilled,
        isReadOnly: current.isReadOnly || field.isReadOnly,
        isLocked: current.isLocked || field.isLocked,
        supported:
          current.supported &&
          field.supported &&
          !labelsConflict &&
          current.fieldType === 'single-line-text' &&
          field.fieldType === 'single-line-text',
        needsReview:
          current.needsReview || field.needsReview || labelsConflict,
        ...(labelsConflict
          ? { reason: 'Repeated widgets have conflicting labels; verify the field.' }
          : reasons.length > 0
            ? { reason: reasons[0] }
            : {}),
      }),
    )
  })
  return Array.from(merged.values())
}

export function normalizePdfRectangle(rectangle: readonly number[]): PdfRectangle {
  if (
    rectangle.length !== 4 ||
    rectangle.some((coordinate) => !Number.isFinite(coordinate))
  ) {
    throw new Error('PDF field geometry is invalid.')
  }
  const [x1, y1, x2, y2] = rectangle
  if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) {
    throw new Error('PDF field geometry is invalid.')
  }
  const normalized = PdfRectangleSchema.safeParse({
    xMin: Math.min(x1, x2),
    yMin: Math.min(y1, y2),
    xMax: Math.max(x1, x2),
    yMax: Math.max(y1, y2),
  })
  if (!normalized.success) throw new Error('PDF field geometry is invalid.')
  return normalized.data
}

export function transformPdfPoint(
  matrix: PdfMatrix,
  x: number,
  y: number,
): { x: number; y: number } {
  const [a, b, c, d, e, f] = matrix
  return { x: a * x + c * y + e, y: b * x + d * y + f }
}

export function inverseTransformPoint(
  matrix: PdfMatrix,
  x: number,
  y: number,
): { x: number; y: number } {
  const [a, b, c, d, e, f] = matrix
  const determinant = a * d - b * c
  if (!Number.isFinite(determinant) || determinant === 0) {
    throw new Error('The PDF page coordinate transform is invalid.')
  }
  const translatedX = x - e
  const translatedY = y - f
  return {
    x: (d * translatedX - c * translatedY) / determinant,
    y: (-b * translatedX + a * translatedY) / determinant,
  }
}

export function pdfRectangleToViewport(
  rectangle: PdfRectangle,
  matrix: PdfMatrix,
): ViewportRectangle {
  const points = [
    transformPdfPoint(matrix, rectangle.xMin, rectangle.yMin),
    transformPdfPoint(matrix, rectangle.xMin, rectangle.yMax),
    transformPdfPoint(matrix, rectangle.xMax, rectangle.yMin),
    transformPdfPoint(matrix, rectangle.xMax, rectangle.yMax),
  ]
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  return {
    left,
    top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
  }
}

export function viewportDragToPdfRectangle(
  matrix: PdfMatrix,
  start: { x: number; y: number },
  end: { x: number; y: number },
  visiblePage: PdfRectangle,
): PdfRectangle {
  const startPdf = inverseTransformPoint(matrix, start.x, start.y)
  const endPdf = inverseTransformPoint(matrix, end.x, end.y)
  const xMin = Math.max(visiblePage.xMin, Math.min(startPdf.x, endPdf.x))
  const yMin = Math.max(visiblePage.yMin, Math.min(startPdf.y, endPdf.y))
  const xMax = Math.min(visiblePage.xMax, Math.max(startPdf.x, endPdf.x))
  const yMax = Math.min(visiblePage.yMax, Math.max(startPdf.y, endPdf.y))
  const result = PdfRectangleSchema.safeParse({ xMin, yMin, xMax, yMax })
  if (!result.success) throw new Error('Choose a larger visible text area.')
  return result.data
}

export function nudgePdfRectangle(
  rectangle: PdfRectangle,
  matrix: PdfMatrix,
  deltaX: number,
  deltaY: number,
  visiblePage: PdfRectangle,
): PdfRectangle {
  const origin = inverseTransformPoint(matrix, 0, 0)
  const nudged = inverseTransformPoint(matrix, deltaX, deltaY)
  const shiftX = nudged.x - origin.x
  const shiftY = nudged.y - origin.y
  const width = rectangle.xMax - rectangle.xMin
  const height = rectangle.yMax - rectangle.yMin
  const xMin = Math.max(
    visiblePage.xMin,
    Math.min(rectangle.xMin + shiftX, visiblePage.xMax - width),
  )
  const yMin = Math.max(
    visiblePage.yMin,
    Math.min(rectangle.yMin + shiftY, visiblePage.yMax - height),
  )
  return PdfRectangleSchema.parse({
    xMin,
    yMin,
    xMax: xMin + width,
    yMax: yMin + height,
  })
}

export function resizePdfRectangleFromViewportCorner(
  rectangle: PdfRectangle,
  matrix: PdfMatrix,
  end: { x: number; y: number },
  visiblePage: PdfRectangle,
): PdfRectangle {
  const corners = [
    { x: rectangle.xMin, y: rectangle.yMin },
    { x: rectangle.xMin, y: rectangle.yMax },
    { x: rectangle.xMax, y: rectangle.yMin },
    { x: rectangle.xMax, y: rectangle.yMax },
  ]
  const screenCorner = corners
    .map((point) => ({
      point,
      viewport: transformPdfPoint(matrix, point.x, point.y),
    }))
    .sort(
      (left, right) =>
        right.viewport.x + right.viewport.y -
        (left.viewport.x + left.viewport.y),
    )[0]
  if (screenCorner === undefined) {
    throw new Error('The PDF field rectangle could not be resized.')
  }
  const oppositeCorner = corners.find(
    (point) =>
      point.x !== screenCorner.point.x && point.y !== screenCorner.point.y,
  )
  if (oppositeCorner === undefined) {
    throw new Error('The PDF field rectangle could not be resized.')
  }
  const endPdf = inverseTransformPoint(matrix, end.x, end.y)
  const anchor = oppositeCorner
  const xStart = anchor.x
  const yStart = anchor.y
  const xEnd = endPdf.x
  const yEnd = endPdf.y
  const minimumWidth = Math.min(12, visiblePage.xMax - visiblePage.xMin)
  const minimumHeight = Math.min(8, visiblePage.yMax - visiblePage.yMin)
  const constrainedX = Math.max(
    visiblePage.xMin,
    Math.min(xEnd, visiblePage.xMax),
  )
  const constrainedY = Math.max(
    visiblePage.yMin,
    Math.min(yEnd, visiblePage.yMax),
  )
  const xMin = Math.min(xStart, constrainedX)
  const yMin = Math.min(yStart, constrainedY)
  const xMax = Math.max(xStart, constrainedX)
  const yMax = Math.max(yStart, constrainedY)
  if (xMax - xMin < minimumWidth || yMax - yMin < minimumHeight) {
    throw new Error('Choose a larger visible text area.')
  }
  return PdfRectangleSchema.parse({ xMin, yMin, xMax, yMax })
}
