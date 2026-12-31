import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type {
  OpenPdfDocument,
  PdfIntakeOperation,
  PdfIntakeProgress,
} from './pdf-intake'
import type { PdfTargetField } from './pdf-fields'
import type { Profile } from '../domain/schema'

const intakeMocks = vi.hoisted(() => ({
  createPdfIntakeOperation: vi.fn(),
}))

vi.mock('./pdf-intake', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./pdf-intake')>()
  return {
    ...actual,
    createPdfIntakeOperation: intakeMocks.createPdfIntakeOperation,
  }
})

import PdfWorkspace, { calculateRenderSettings } from './PdfWorkspace'
import { PdfIntakeError } from './pdf-intake'
import App from '../App'

interface PendingIntake {
  file: File
  progress: (value: PdfIntakeProgress) => void
  resolve: (document: OpenPdfDocument) => void
  reject: (error: Error) => void
  cancel: ReturnType<typeof vi.fn>
}

const pendingIntakes: PendingIntake[] = []
const pdfTestProfile: Profile = {
  id: 'pdf-test-profile',
  revision: 0,
  values: { email: 'demo@example.org' },
}

function createPdfDocument(
  pageCount: number,
  targets: PdfTargetField[] = [],
): OpenPdfDocument & {
  destroy: ReturnType<typeof vi.fn>
} {
  return {
    pageCount,
    widgetCount: 0,
    getFieldTargets: async (pageNumber) =>
      targets.filter((field) =>
        field.widgets.some((widget) => widget.pageNumber === pageNumber),
      ),
    getPage: async () => ({
      cleanup: vi.fn(),
      visiblePage: { xMin: 0, yMin: 0, xMax: 612, yMax: 792 },
      rotation: 0,
      getViewport: (scale) => ({
        width: 612 * scale,
        height: 792 * scale,
        transform: [scale, 0, 0, -scale, 0, 792 * scale],
        render: () => ({
          promise: Promise.resolve(),
          cancel: vi.fn(),
        }),
      }),
    }),
    destroy: vi.fn(async () => {}),
  }
}

function fileInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>('.pdf-file-input')
  if (input === null) throw new Error('Expected the PDF file input.')
  return input
}

function setupIntakeMock() {
  pendingIntakes.splice(0)
  intakeMocks.createPdfIntakeOperation.mockImplementation(
    (file: File, progress: (value: PdfIntakeProgress) => void) => {
      let resolve!: (document: OpenPdfDocument) => void
      let reject!: (error: Error) => void
      const promise = new Promise<OpenPdfDocument>((resolvePromise, rejectPromise) => {
        resolve = resolvePromise
        reject = rejectPromise
      })
      const cancel = vi.fn()
      const operation: PdfIntakeOperation = { promise, cancel }
      pendingIntakes.push({ file, progress, resolve, reject, cancel })
      return operation
    },
  )
}

beforeEach(() => {
  setupIntakeMock()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

it('keeps canvas rendering within the eight-megapixel page budget', () => {
  const settings = calculateRenderSettings(20_000, 30_000, 800, 2, 3)
  expect(
    Math.ceil(20_000 * settings.renderScale) *
      Math.ceil(30_000 * settings.renderScale),
  ).toBeLessThanOrEqual(8_000_000)
})

it('lists PDF widgets and creates a reviewed, policy-approved manual text area', async () => {
  const user = userEvent.setup()
  const { buildPdfTargetFields } = await import('./pdf-fields')
  const target = buildPdfTargetFields(
    1,
    [
      {
        identity: 'widget-email-1',
        fieldName: 'emailAddress',
        title: 'Email address',
        alternativeText: '',
        fieldType: 'Tx',
        fieldValue: '',
        rectangle: [72, 610, 260, 638],
        flags: 4,
        fieldFlags: 0,
        required: true,
        maxLength: 80,
        multiLine: false,
      },
    ],
    [],
  )
  const { container, rerender } = render(
    <PdfWorkspace
      isVisible
      profile={pdfTestProfile}
      onClose={vi.fn()}
      onDocumentWorkChange={vi.fn()}
      sessionResetRevision={0}
    />,
  )
  await user.upload(
    fileInput(container),
    new File(['synthetic'], 'fixture.pdf', { type: 'application/pdf' }),
  )
  await actResolve(pendingIntakes[0], createPdfDocument(2, target))

  expect(await screen.findByText('Email address')).toBeTruthy()
  expect(
    screen.getByText('Page 1 · accessible title · required'),
  ).toBeTruthy()
  expect(
    screen.getByRole('button', {
      name: 'Detected field Email address, page 1',
    }),
  ).toBeTruthy()
  expect(
    screen.getByText(/scanned pages can be used as visual templates/i),
  ).toBeTruthy()
  expect(screen.queryByText('demo@example.org')).toBeNull()
  await user.click(
    screen.getByRole('button', {
      name: 'Select Email key for Email address',
    }),
  )
  expect(screen.getByText('demo@example.org')).toBeTruthy()
  rerender(
    <PdfWorkspace
      isVisible
      profile={{
        ...pdfTestProfile,
        revision: 1,
        values: { email: 'updated@example.org' },
      }}
      onClose={vi.fn()}
      onDocumentWorkChange={vi.fn()}
      sessionResetRevision={0}
    />,
  )
  expect(screen.queryByText('demo@example.org')).toBeNull()
  expect(screen.queryByText('updated@example.org')).toBeNull()
  await user.click(
    screen.getByRole('button', {
      name: 'Select Email key for Email address',
    }),
  )
  expect(screen.getByText('updated@example.org')).toBeTruthy()
  expect(
    await screen.findByRole('img', { name: 'Magnified printed page region' }),
  ).toBeTruthy()

  await user.type(
    screen.getByLabelText('Type the label you can see'),
    'Email address',
  )
  await user.selectOptions(screen.getByLabelText('Profile field'), 'email')
  await user.click(
    screen.getByLabelText(
      'I confirmed the printed label and empty region on the page.',
    ),
  )
  await user.click(screen.getByRole('button', { name: 'Add text area' }))
  expect(
    screen.getByText(/drag across the blank area on page 1/i),
  ).toBeTruthy()

  const surface = container.querySelector<HTMLElement>('.pdf-page-surface')
  if (surface === null) throw new Error('Expected the rendered PDF page surface.')
  vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 612,
    bottom: 792,
    width: 612,
    height: 792,
    toJSON: () => ({}),
  })
  vi.spyOn(surface, 'setPointerCapture').mockImplementation(() => {})
  vi.spyOn(surface, 'releasePointerCapture').mockImplementation(() => {})
  fireEvent.pointerDown(surface, {
    button: 0,
    clientX: 100,
    clientY: 200,
    pointerId: 7,
  })
  fireEvent.pointerMove(surface, {
    clientX: 300,
    clientY: 240,
    pointerId: 7,
  })
  fireEvent.pointerUp(surface, {
    clientX: 300,
    clientY: 240,
    pointerId: 7,
  })

  const placement = screen.getByRole('button', {
    name: /Text area Email address, profile field Email/,
  })
  expect(placement).toBeTruthy()
  expect(
    screen.getByText('Email address → Email · page 1'),
  ).toBeTruthy()

  placement.focus()
  await user.keyboard('{ArrowRight}')
  await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
  expect(placement.getAttribute('aria-pressed')).toBe('true')

  await user.keyboard('{Delete}')
  expect(
    screen.queryByRole('button', {
      name: /Text area Email address, profile field Email/,
    }),
  ).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Undo placement' }))
  expect(
    screen.getByRole('button', {
      name: /Text area Email address, profile field Email/,
    }),
  ).toBeTruthy()

  await user.upload(
    fileInput(container),
    new File(['replacement'], 'replacement.pdf', { type: 'application/pdf' }),
  )
  const replacement = createPdfDocument(1)
  await actResolve(pendingIntakes[1], replacement)
  expect(
    await screen.findByText(/no fillable text widgets were found/i),
  ).toBeTruthy()
  expect(
    screen.queryByRole('button', {
      name: /Detected field Email address, page 1/,
    }),
  ).toBeNull()
  expect(
    screen.queryByRole('button', {
      name: /Text area Email address, profile field Email/,
    }),
  ).toBeNull()
})

it('renders a multipage document and supports page, zoom, fit, and removal controls', async () => {
  const user = userEvent.setup()
  const onDocumentWorkChange = vi.fn()
  const { container } = render(
    <PdfWorkspace
      isVisible
      profile={pdfTestProfile}
      onClose={vi.fn()}
      onDocumentWorkChange={onDocumentWorkChange}
      sessionResetRevision={0}
    />,
  )
  await user.upload(
    fileInput(container),
    new File(['synthetic'], 'fixture.pdf', { type: 'application/pdf' }),
  )
  expect(screen.getByRole('progressbar', { name: 'PDF intake progress' })).toBeTruthy()
  expect(pendingIntakes).toHaveLength(1)
  await act(async () => {
    pendingIntakes[0]?.progress({ phase: 'checking', percent: 72 })
  })
  const progressbar = screen.getByRole('progressbar', {
    name: 'PDF intake progress',
  })
  expect(progressbar).toBeInstanceOf(HTMLProgressElement)
  if (!(progressbar instanceof HTMLProgressElement)) {
    throw new Error('Expected PDF intake progress to be a progress element.')
  }
  expect(progressbar.value).toBe(72)
  const opened = createPdfDocument(2)
  await actResolve(pendingIntakes[0], opened)

  expect(await screen.findByRole('img', { name: 'Rendered page 1 of 2' })).toBeTruthy()
  expect(onDocumentWorkChange).toHaveBeenLastCalledWith(true)
  await user.click(screen.getByRole('button', { name: 'Next page' }))
  expect(screen.getByLabelText('Current page').textContent).toBe('Page 2 of 2')
  await user.click(screen.getByRole('button', { name: 'Zoom in' }))
  expect(screen.getByText('125%')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Fit to width' }))
  expect(screen.getByText('100%')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Remove PDF' }))

  expect(opened.destroy).toHaveBeenCalledOnce()
  expect(onDocumentWorkChange).toHaveBeenLastCalledWith(false)
  expect(screen.getByRole('region', { name: 'Open a blank PDF' })).toBeTruthy()
})

it('preserves the current PDF when a replacement is rejected', async () => {
  const user = userEvent.setup()
  const { container } = render(
    <PdfWorkspace
      isVisible
      profile={pdfTestProfile}
      onClose={vi.fn()}
      onDocumentWorkChange={vi.fn()}
      sessionResetRevision={0}
    />,
  )
  await user.upload(
    fileInput(container),
    new File(['first'], 'first.pdf', { type: 'application/pdf' }),
  )
  const current = createPdfDocument(1)
  await actResolve(pendingIntakes[0], current)
  await screen.findByRole('img', { name: 'Rendered page 1 of 1' })

  await user.upload(
    fileInput(container),
    new File(['replacement'], 'replacement.pdf', { type: 'application/pdf' }),
  )
  pendingIntakes[1]?.reject(new PdfIntakeError('unsafe-content'))

  expect((await screen.findByRole('alert')).textContent).toMatch(
    /signature, attachment, or active action/i,
  )
  expect(screen.getByText('PDF open in this tab')).toBeTruthy()
  expect(screen.getByRole('img', { name: 'Rendered page 1 of 1' })).toBeTruthy()
  expect(current.destroy).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'Try another PDF' }))
  await user.upload(
    fileInput(container),
    new File(['retry'], 'retry.pdf', { type: 'application/pdf' }),
  )
  const replacement = createPdfDocument(2)
  await actResolve(pendingIntakes[2], replacement)
  expect(await screen.findByRole('img', { name: 'Rendered page 1 of 2' })).toBeTruthy()
  await waitFor(() => expect(current.destroy).toHaveBeenCalledOnce())
})

it('cancels a stale intake, releases its result, and refuses overlapping work', async () => {
  const user = userEvent.setup()
  const { container } = render(
    <PdfWorkspace
      isVisible
      profile={pdfTestProfile}
      onClose={vi.fn()}
      onDocumentWorkChange={vi.fn()}
      sessionResetRevision={0}
    />,
  )
  await user.upload(
    fileInput(container),
    new File(['first'], 'first.pdf', { type: 'application/pdf' }),
  )
  const first = pendingIntakes[0]
  if (first === undefined) throw new Error('Expected first intake operation.')

  await user.click(screen.getByRole('button', { name: 'Cancel processing' }))
  expect(screen.getByText('Stopping worker…')).toBeTruthy()
  expect(fileInput(container).disabled).toBe(true)
  expect(intakeMocks.createPdfIntakeOperation).toHaveBeenCalledOnce()

  const lateResult = createPdfDocument(1)
  await actResolve(first, lateResult)
  await waitFor(() => expect(lateResult.destroy).toHaveBeenCalledOnce())
  expect(screen.getByRole('region', { name: 'Open a blank PDF' })).toBeTruthy()

  await user.upload(
    fileInput(container),
    new File(['second'], 'second.pdf', { type: 'application/pdf' }),
  )
  const accepted = createPdfDocument(1)
  await actResolve(pendingIntakes[1], accepted)
  expect(await screen.findByRole('img', { name: 'Rendered page 1 of 1' })).toBeTruthy()
  expect(accepted.destroy).not.toHaveBeenCalled()
})

it('resets document-only work when the private session is cleared', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'Open blank PDF' }))
  const picker = document.querySelector<HTMLInputElement>('.pdf-file-input')
  if (picker === null) throw new Error('Expected the PDF file input.')
  await user.upload(
    picker,
    new File(['synthetic'], 'fixture.pdf', { type: 'application/pdf' }),
  )
  const opened = createPdfDocument(1)
  await actResolve(pendingIntakes[0], opened)
  await screen.findByRole('img', { name: 'Rendered page 1 of 1' })

  const unloadEvent = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(unloadEvent)
  expect(unloadEvent.defaultPrevented).toBe(true)

  await user.click(screen.getByRole('button', { name: 'Hide private values' }))
  expect(screen.getByRole('region', { name: 'Privacy curtain' })).toBeTruthy()
  expect(
    screen.queryByRole('img', { name: 'Rendered page 1 of 1' }),
  ).toBeNull()
  await user.click(
    screen.getByRole('button', { name: 'Show private workspace' }),
  )

  await user.click(screen.getByRole('button', { name: 'Clear session' }))
  const confirmation = screen.getByRole('alertdialog', {
    name: 'Clear this private session?',
  })
  expect(within(confirmation).getByText(/open PDF/i)).toBeTruthy()
  await user.click(
    within(confirmation).getByRole('button', { name: 'Clear session' }),
  )
  await waitFor(() => expect(opened.destroy).toHaveBeenCalledOnce())
  expect(screen.getByRole('region', { name: 'Open a blank PDF' })).toBeTruthy()
  expect(screen.queryByRole('img', { name: 'Rendered page 1 of 1' })).toBeNull()
  const cleanUnloadEvent = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(cleanUnloadEvent)
  expect(cleanUnloadEvent.defaultPrevented).toBe(false)
})

async function actResolve(
  pending: PendingIntake | undefined,
  pdf: OpenPdfDocument,
): Promise<void> {
  if (pending === undefined) throw new Error('Expected a pending intake.')
  await act(async () => {
    pending.resolve(pdf)
  })
}
