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

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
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
    /private profile and form state cleared/i,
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
