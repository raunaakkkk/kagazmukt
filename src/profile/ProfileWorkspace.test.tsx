import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../App'
import type {
  ProfileCryptoRequest,
  ProfileCryptoResponse,
} from './profile-crypto-messages'

const profileWorkers: FakeProfileWorker[] = []

class FakeProfileWorker {
  onmessage: ((event: MessageEvent<ProfileCryptoResponse>) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  onmessageerror: ((event: MessageEvent) => void) | null = null
  request: ProfileCryptoRequest | undefined
  terminated = false

  constructor() {
    profileWorkers.push(this)
  }

  postMessage(message: ProfileCryptoRequest) {
    this.request = message
  }

  terminate() {
    this.terminated = true
  }

  respond(response: ProfileCryptoResponse) {
    this.onmessage?.(new MessageEvent('message', { data: response }))
  }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  profileWorkers.splice(0)
})

function inputValue(label: string): string {
  const field = screen.getByRole('textbox', { name: label })
  if (!(field instanceof HTMLInputElement)) {
    throw new Error('Expected a profile text input.')
  }
  return field.value
}

it('saves chosen international profile details as text without exposing them to the sample', async () => {
  const user = userEvent.setup()
  window.localStorage.clear()
  window.sessionStorage.clear()
  const localStorageWrite = vi.spyOn(window.localStorage, 'setItem')
  const sessionStorageWrite = vi.spyOn(window.sessionStorage, 'setItem')
  const startingUrl = window.location.href
  const startingHistoryState = window.history.state
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'My profile' }))
  const name = 'Élodie D’Arcy - आद्या शर्मा'
  const phone = '0091 09876543210'
  const postalCode = '001234'
  const nameInput = screen.getByRole('textbox', { name: 'Full name' })
  const phoneInput = screen.getByRole('textbox', { name: 'Phone' })
  const postalInput = screen.getByRole('textbox', { name: 'Postal code' })

  expect(nameInput.getAttribute('autocomplete')).toBe('off')
  expect(nameInput.getAttribute('spellcheck')).toBe('false')
  expect(phoneInput.getAttribute('type')).toBe('text')
  expect(postalInput.getAttribute('type')).toBe('text')
  fireEvent.change(nameInput, { target: { value: name } })
  fireEvent.change(phoneInput, { target: { value: phone } })
  fireEvent.change(postalInput, { target: { value: postalCode } })
  await user.click(screen.getByRole('button', { name: 'Save profile' }))

  expect((await screen.findByRole('status')).textContent).toMatch(
    /profile saved in this tab’s memory/i,
  )
  expect(screen.getByDisplayValue(name)).toBeTruthy()
  expect(screen.getByDisplayValue(phone)).toBeTruthy()
  expect(screen.getByDisplayValue(postalCode)).toBeTruthy()

  await user.click(screen.getByRole('button', { name: 'Try a sample' }))
  const sampleProfile = screen.getByRole('region', { name: 'Sample profile' })
  expect(within(sampleProfile).queryByText(name)).toBeNull()
  expect(within(sampleProfile).getByText('Saanvi Iyer')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'My profile' }))
  expect(screen.getByDisplayValue(name)).toBeTruthy()

  expect(window.location.href).toBe(startingUrl)
  expect(window.history.state).toBe(startingHistoryState)
  expect(localStorageWrite).not.toHaveBeenCalled()
  expect(sessionStorageWrite).not.toHaveBeenCalled()
  const storedValues = [window.localStorage, window.sessionStorage].flatMap(
    (storage) =>
      Array.from({ length: storage.length }, (_, index) =>
        storage.getItem(storage.key(index) ?? ''),
      ),
  )
  expect(
    storedValues.some((value) =>
      value !== null &&
      [name, phone, postalCode].some((profileValue) =>
        value.includes(profileValue),
      ),
    ),
  ).toBe(false)
})

it('allows an empty optional profile and explains India postal codes without imposing a format', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'My profile' }))

  expect(
    screen.getByText(/kagazmukt does not require six digits/i),
  ).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Save profile' }))
  expect((await screen.findByRole('status')).textContent).toMatch(
    /no profile changes to save/i,
  )
  expect(screen.queryByRole('alert')).toBeNull()
  expect(inputValue('Email')).toBe('')
})

it('shows live email errors and a focused error summary before saving', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'My profile' }))
  const email = screen.getByRole('textbox', { name: 'Email' })
  await user.type(email, 'not-an-email')
  await user.tab()

  expect(screen.getByText(/enter an email address in a format/i)).toBeTruthy()
  expect(email.getAttribute('aria-invalid')).toBe('true')

  await user.click(screen.getByRole('button', { name: 'Save profile' }))
  expect(screen.getByRole('alert').textContent).toMatch(/check this detail/i)
  expect(document.activeElement).toBe(email)
  expect(screen.getByDisplayValue('not-an-email')).toBeTruthy()
})

it('curtains, confirms clearing, removes unsaved data, and does not restore it after reload', async () => {
  const user = userEvent.setup()
  const syntheticName = 'Fictional Unsaved Applicant'
  const { unmount } = render(<App />)
  await user.click(screen.getByRole('button', { name: 'My profile' }))
  const nameInput = screen.getByRole('textbox', { name: 'Full name' })
  fireEvent.change(nameInput, { target: { value: syntheticName } })

  await user.click(screen.getByRole('button', { name: 'Hide private values' }))
  expect(
    screen.getByRole('region', { name: 'Privacy curtain' }),
  ).toBeTruthy()
  await user.click(
    screen.getByRole('button', { name: 'Show private workspace' }),
  )
  expect(screen.getByDisplayValue(syntheticName)).toBeTruthy()

  await user.click(screen.getByRole('button', { name: 'Clear session' }))
  const confirmation = screen.getByRole('alertdialog', {
    name: 'Clear this private session?',
  })
  expect(within(confirmation).getByText(/this cannot be undone/i)).toBeTruthy()
  const keepWorking = within(confirmation).getByRole('button', {
    name: 'Keep working',
  })
  expect(document.activeElement).toBe(keepWorking)
  await user.tab({ shift: true })
  expect(document.activeElement).toBe(
    within(confirmation).getByRole('button', { name: 'Clear session' }),
  )
  await user.tab()
  expect(document.activeElement).toBe(keepWorking)
  await user.click(
    keepWorking,
  )
  expect(screen.getByDisplayValue(syntheticName)).toBeTruthy()

  await user.click(screen.getByRole('button', { name: 'Clear session' }))
  await user.click(
    within(
      screen.getByRole('alertdialog', {
        name: 'Clear this private session?',
      }),
    ).getByRole('button', { name: 'Clear session' }),
  )
  await waitFor(() => {
    expect(inputValue('Full name')).toBe('')
  })
  expect(screen.queryByDisplayValue(syntheticName)).toBeNull()
  expect(screen.getByRole('status').textContent).toMatch(
    /private profile, document, and form state cleared/i,
  )

  unmount()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'My profile' }))
  expect(inputValue('Full name')).toBe('')
})

it('warns before navigation would discard an in-memory profile', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'My profile' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Full name' }), {
    target: { value: 'Fictional Before-Unload Name' },
  })

  const unloadEvent = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(unloadEvent)
  expect(unloadEvent.defaultPrevented).toBe(true)
})

it('downloads only encrypted bytes under a neutral filename', async () => {
  vi.stubGlobal('Worker', FakeProfileWorker)
  const startingUrl = window.location.href
  const startingHistoryState = window.history.state
  const localStorageWrite = vi.spyOn(window.localStorage, 'setItem')
  const sessionStorageWrite = vi.spyOn(window.sessionStorage, 'setItem')
  const createObjectUrlDescriptor = Object.getOwnPropertyDescriptor(
    URL,
    'createObjectURL',
  )
  const revokeObjectUrlDescriptor = Object.getOwnPropertyDescriptor(
    URL,
    'revokeObjectURL',
  )
  let downloadedBlob: Blob | undefined
  let downloadedName = ''
  const revokedUrls: string[] = []
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: (blob: Blob) => {
      downloadedBlob = blob
      return 'blob:synthetic-profile'
    },
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    value: (url: string) => revokedUrls.push(url),
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloadedName = this.download
  })

  try {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'My profile' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Full name' }),
      'Fictional Private Applicant',
    )
    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    await user.click(screen.getByRole('button', { name: 'Save encrypted profile' }))

    const dialog = screen.getByRole('dialog', {
      name: 'Save an encrypted profile',
    })
    const passphrase = 'amber-river-paper-kite-lantern-4729'
    await user.type(
      within(dialog).getByLabelText('Passphrase'),
      passphrase,
    )
    await user.type(
      within(dialog).getByLabelText('Confirm passphrase'),
      passphrase,
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Encrypt and download' }),
    )

    const worker = profileWorkers[0]
    const request = worker?.request
    if (!worker || request?.type !== 'encrypt') {
      throw new Error('Expected an encryption worker request.')
    }
    expect(within(dialog).getByLabelText('Passphrase')).toHaveProperty(
      'value',
      '',
    )
    worker.respond({
      operationId: request.operationId,
      ok: true,
      type: 'encrypted',
      ciphertext: new ArrayBuffer(32),
    })

    await screen.findByText(/encrypted profile downloaded as profile\.km\.age/i)
    expect(downloadedName).toBe('profile.km.age')
    expect(downloadedBlob).toBeInstanceOf(Blob)
    if (!downloadedBlob) throw new Error('Expected an encrypted download blob.')
    const downloadedText = new TextDecoder().decode(
      await downloadedBlob.arrayBuffer(),
    )
    expect(downloadedText).not.toContain('Fictional Private Applicant')
    expect(downloadedText).not.toContain(passphrase)
    expect(window.location.href).toBe(startingUrl)
    expect(window.history.state).toBe(startingHistoryState)
    expect(localStorageWrite).not.toHaveBeenCalled()
    expect(sessionStorageWrite).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(revokedUrls).toContain('blob:synthetic-profile')
    })
    expect(worker.terminated).toBe(true)
  } finally {
    if (createObjectUrlDescriptor) {
      Object.defineProperty(URL, 'createObjectURL', createObjectUrlDescriptor)
    } else {
      Reflect.deleteProperty(URL, 'createObjectURL')
    }
    if (revokeObjectUrlDescriptor) {
      Object.defineProperty(URL, 'revokeObjectURL', revokeObjectUrlDescriptor)
    } else {
      Reflect.deleteProperty(URL, 'revokeObjectURL')
    }
  }
})

it('previews masked imported changes and replaces only after explicit confirmation', async () => {
  vi.stubGlobal('Worker', FakeProfileWorker)
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'My profile' }))
  const nameInput = screen.getByRole('textbox', { name: 'Full name' })
  await user.type(nameInput, 'Fictional Old Profile')
  await user.click(screen.getByRole('button', { name: 'Save profile' }))

  async function decryptSyntheticFile() {
    await user.click(
      screen.getByRole('button', { name: 'Open encrypted profile' }),
    )
    const dialog = screen.getByRole('dialog', {
      name: 'Open an encrypted profile',
    })
    await user.upload(
      within(dialog).getByLabelText('Encrypted profile file'),
      new File([new Uint8Array([1, 2, 3])], 'not-retained-by-app.age'),
    )
    await screen.findByText(/encrypted profile selected/i)
    await user.type(
      within(dialog).getByLabelText('Passphrase'),
      'fictional opening passphrase',
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Decrypt and preview' }),
    )

    const worker = profileWorkers[profileWorkers.length - 1]
    const request = worker?.request
    if (!worker || request?.type !== 'decrypt') {
      throw new Error('Expected a decryption worker request.')
    }
    expect(request).not.toHaveProperty('filename')
    worker.respond({
      operationId: request.operationId,
      ok: true,
      type: 'decrypted',
      values: {
        fullName: 'Fictional New Profile',
        postalCode: '001234',
      },
    })
    return worker
  }

  const firstWorker = await decryptSyntheticFile()
  let preview = await screen.findByRole('dialog', {
    name: 'Review profile changes',
  })
  expect(within(preview).getByText('New value: F••••')).toBeTruthy()
  expect(within(preview).queryByText('Fictional New Profile')).toBeNull()
  expect(within(preview).queryByText('not-retained-by-app.age')).toBeNull()
  expect(inputValue('Full name')).toBe('Fictional Old Profile')
  await user.click(within(preview).getByRole('button', { name: 'Cancel' }))
  expect(inputValue('Full name')).toBe('Fictional Old Profile')
  expect(firstWorker.terminated).toBe(true)

  await decryptSyntheticFile()
  preview = await screen.findByRole('dialog', {
    name: 'Review profile changes',
  })
  await user.click(
    within(preview).getByRole('button', { name: 'Replace profile' }),
  )
  await waitFor(() => {
    expect(
      inputValue('Full name'),
    ).toBe('Fictional New Profile')
  })
  expect(inputValue('Postal code')).toBe('001234')
})

it('keeps focus in the encrypted-profile dialog and returns it to the opener', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'My profile' }))
  const trigger = screen.getByRole('button', {
    name: 'Save encrypted profile',
  })
  await user.click(trigger)
  const dialog = screen.getByRole('dialog', {
    name: 'Save an encrypted profile',
  })
  const heading = within(dialog).getByRole('heading', {
    name: 'Save an encrypted profile',
  })
  expect(document.activeElement).toBe(heading)

  await user.tab({ shift: true })
  expect(document.activeElement).toBe(
    within(dialog).getByRole('button', { name: 'Cancel' }),
  )
  await user.keyboard('{Escape}')

  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
})

it('requires a long passphrase and matching confirmation before saving', async () => {
  vi.stubGlobal('Worker', FakeProfileWorker)
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'My profile' }))
  await user.click(screen.getByRole('button', { name: 'Save encrypted profile' }))
  const dialog = screen.getByRole('dialog', {
    name: 'Save an encrypted profile',
  })

  await user.type(within(dialog).getByLabelText('Passphrase'), 'too short')
  await user.type(within(dialog).getByLabelText('Confirm passphrase'), 'too short')
  await user.click(
    within(dialog).getByRole('button', { name: 'Encrypt and download' }),
  )
  expect(within(dialog).getByRole('alert').textContent).toMatch(
    /between 20 and 1024 characters/i,
  )
  expect(profileWorkers).toHaveLength(0)

  await user.type(
    within(dialog).getByLabelText('Passphrase'),
    'fictional longer passphrase',
  )
  await user.type(
    within(dialog).getByLabelText('Confirm passphrase'),
    'fictional different passphrase',
  )
  await user.click(
    within(dialog).getByRole('button', { name: 'Encrypt and download' }),
  )
  expect(within(dialog).getByRole('alert').textContent).toMatch(
    /passphrases do not match/i,
  )
  expect(profileWorkers).toHaveLength(0)
})
