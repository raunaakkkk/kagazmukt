import { expect, it } from 'vitest'
import { validateManualMapping } from '../policy/field-policy'
import {
  buildPdfTargetFields,
  inverseTransformPoint,
  mergePdfTargetFields,
  nudgePdfRectangle,
  normalizePdfRectangle,
  pdfRectangleToViewport,
  transformPdfPoint,
  viewportDragToPdfRectangle,
  type PdfMatrix,
  type RawPdfWidget,
} from './pdf-fields'

function widget(
  changes: Partial<RawPdfWidget> = {},
): RawPdfWidget {
  return {
    identity: 'widget-1',
    fieldName: 'emailAddress',
    title: '',
    alternativeText: '',
    fieldType: 'Tx',
    fieldValue: '',
    rectangle: [100, 100, 240, 126],
    flags: 4,
    fieldFlags: 0,
    required: false,
    maxLength: null,
    multiLine: false,
    ...changes,
  }
}

const rotationMatrices: readonly PdfMatrix[] = [
  [2, 0, 0, -2, -20, 800],
  [0, 2, 2, 0, 20, -40],
  [-2, 0, 0, 2, 800, -20],
  [0, -2, -2, 0, 800, 800],
]

it('round-trips field geometry at 0, 90, 180, and 270 degree transforms', () => {
  const rectangle = normalizePdfRectangle([120, 230, 290, 280])

  rotationMatrices.forEach((matrix) => {
    const viewportRect = pdfRectangleToViewport(rectangle, matrix)
    const viewportPoint = transformPdfPoint(matrix, rectangle.xMin, rectangle.yMax)
    const pdfPoint = inverseTransformPoint(matrix, viewportPoint.x, viewportPoint.y)

    expect(viewportRect.width).toBeGreaterThan(0)
    expect(viewportRect.height).toBeGreaterThan(0)
    expect(pdfPoint.x).toBeCloseTo(rectangle.xMin)
    expect(pdfPoint.y).toBeCloseTo(rectangle.yMax)
  })
})

it('maps pointer drags and arrow-key nudges through zoom and crop transforms', () => {
  const matrix: PdfMatrix = [1.5, 0, 0, -1.5, -75, 1200]
  const visiblePage = normalizePdfRectangle([50, 80, 550, 780])
  const start = transformPdfPoint(matrix, 120, 180)
  const end = transformPdfPoint(matrix, 260, 220)
  const placed = viewportDragToPdfRectangle(matrix, start, end, visiblePage)

  expect(placed).toEqual({
    xMin: 120,
    yMin: 180,
    xMax: 260,
    yMax: 220,
  })
  expect(
    nudgePdfRectangle(placed, matrix, 1, 0, visiblePage).xMin,
  ).toBeCloseTo(placed.xMin + 1 / 1.5)
  expect(
    nudgePdfRectangle(placed, matrix, 0, -1, visiblePage).yMin,
  ).toBeCloseTo(placed.yMin + 1 / 1.5)
})

it('groups shared widgets by PDF field identity but keeps repeated labels distinct', () => {
  const targets = buildPdfTargetFields(
    2,
    [
      widget({ identity: 'ref-1', title: 'Email address', maxLength: 80 }),
      widget({ identity: 'ref-2', title: 'Email address', maxLength: 40 }),
      widget({
        identity: 'ref-3',
        fieldName: 'alternateEmail',
        title: 'Email address',
      }),
    ],
    [],
  )

  expect(targets).toHaveLength(2)
  expect(targets[0]?.widgets).toHaveLength(2)
  expect(targets[1]?.widgets).toHaveLength(1)
  expect(targets[0]?.supported).toBe(true)
  expect(targets[0]?.maxLength).toBe(40)
})

it('merges repeated field widgets across pages only when they share field identity', () => {
  const firstPage = buildPdfTargetFields(
    1,
    [widget({ identity: 'page-1-ref', title: 'Email address' })],
    [],
  )
  const secondPage = buildPdfTargetFields(
    2,
    [widget({ identity: 'page-2-ref', title: 'Email address' })],
    [],
  )
  const unrelated = buildPdfTargetFields(
    2,
    [widget({ identity: 'page-2-other', fieldName: 'backupEmail', title: 'Email address' })],
    [],
  )
  const merged = mergePdfTargetFields([
    ...firstPage,
    ...secondPage,
    ...unrelated,
  ])

  expect(merged).toHaveLength(2)
  expect(merged[0]?.widgets.map((target) => target.pageNumber)).toEqual([1, 2])
  expect(merged[1]?.widgets).toHaveLength(1)
})

it('treats generic IDs as unknown and requires review for missing or conflicting labels', () => {
  const missing = buildPdfTargetFields(
    1,
    [widget({ fieldName: 'TextField1' })],
    [],
  )[0]
  const conflict = buildPdfTargetFields(
    1,
    [widget({ title: 'Email address', fieldName: 'phoneNumber' })],
    [],
  )[0]
  const contextual = buildPdfTargetFields(
    1,
    [widget({ fieldName: 'TextField1' })],
    [
      { text: 'Postal code', x: 100, y: 145, width: 70, height: 12 },
      { text: 'Page heading', x: 100, y: 200, width: 70, height: 12 },
    ],
  )[0]

  expect(missing?.labelSource).toBe('missing')
  expect(missing?.needsReview).toBe(true)
  expect(missing?.supported).toBe(false)
  expect(conflict?.labelSource).toBe('conflict')
  expect(conflict?.needsReview).toBe(true)
  expect(contextual?.labelSource).toBe('nearby-text')
  expect(contextual?.needsReview).toBe(true)
})

it('keeps hidden, read-only, locked, prefilled, and multiline widgets out of targets', () => {
  const targets = buildPdfTargetFields(
    1,
    [
      widget({
        identity: 'hidden',
        fieldName: '',
        title: 'Email address',
        flags: 2,
      }),
      widget({
        identity: 'readonly',
        fieldName: '',
        title: 'Email address',
        fieldFlags: 1,
      }),
      widget({
        identity: 'locked',
        fieldName: '',
        title: 'Email address',
        flags: 128,
      }),
      widget({
        identity: 'prefilled',
        fieldName: '',
        title: 'Email address',
        fieldValue: 'x',
      }),
      widget({
        identity: 'multiline',
        fieldName: '',
        title: 'Email address',
        multiLine: true,
      }),
      widget({
        identity: 'checkbox',
        fieldName: '',
        title: 'Email address',
        fieldType: 'Btn',
      }),
    ],
    [],
  )

  expect(targets).toHaveLength(6)
  expect(targets.every((target) => !target.supported)).toBe(true)
  expect(targets.every((target) => target.reason !== undefined)).toBe(true)
})

it('routes manual labels through the shared field policy before allowing mapping', () => {
  const supported = validateManualMapping(
    {
      id: 'pdf-p1-manual',
      label: 'Email address',
      isHidden: false,
      isPrefilled: false,
      isReadOnly: false,
    },
    'email',
  )
  const prohibited = validateManualMapping(
    {
      id: 'pdf-p1-manual',
      label: 'Passport number',
      isHidden: false,
      isPrefilled: false,
      isReadOnly: false,
    },
    'email',
  )
  const mismatch = validateManualMapping(
    {
      id: 'pdf-p1-manual',
      label: 'Email address',
      isHidden: false,
      isPrefilled: false,
      isReadOnly: false,
    },
    'phone',
  )

  expect(supported.allowed).toBe(true)
  expect(prohibited.allowed).toBe(false)
  expect(mismatch.allowed).toBe(false)
})
