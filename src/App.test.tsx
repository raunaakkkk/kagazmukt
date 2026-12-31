import {
  cleanup,
  render,
  screen,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import App from './App'

afterEach(cleanup)

it('opens the sample with the keyboard and selects a deterministic candidate before approval', async () => {
  const user = userEvent.setup()
  render(<App />)

  const trySample = screen.getByRole('link', { name: 'Try a sample' })
  await user.tab()
  await user.tab()
  await user.tab()
  expect(document.activeElement).toBe(trySample)
  await user.keyboard('{Enter}')

  expect(window.location.hash).toBe('#sample-demo')
  expect(screen.getByText('SAMPLE MODE · FICTIONAL DATA')).toBeTruthy()
  expect(
    within(screen.getByRole('region', { name: 'Form preview' })).getByText(
      'Student workshop registration',
    ),
  ).toBeTruthy()
  expect(
    screen.getAllByText(/deterministic rule, not a probability/),
  ).toHaveLength(6)
  expect(
    within(screen.getByRole('region', { name: 'Sample profile' })).getByText(
      'saanvi.iyer@example.org',
    ),
  ).toBeTruthy()

  const fullNameRow = screen.getByRole('article', { name: 'Full name' })
  await user.click(
    within(fullNameRow).getByRole('button', {
      name: 'Select Full name key for Full name',
    }),
  )
  const approveButton = within(fullNameRow).getByRole('button', {
    name: 'Approve Full name',
  })
  approveButton.focus()
  await user.keyboard('{Enter}')

  const preview = screen.getByRole('region', { name: 'Form preview' })
  expect(within(preview).getByText('Saanvi Iyer')).toBeTruthy()
  expect(within(fullNameRow).getByText('Approved')).toBeTruthy()
})

it('keeps edits on the current form and isolates the second sample session', async () => {
  const user = userEvent.setup()
  render(<App />)

  const fullNameRow = screen.getByRole('article', { name: 'Full name' })
  await user.click(
    within(fullNameRow).getByRole('button', {
      name: 'Select Full name key for Full name',
    }),
  )
  await user.click(
    within(fullNameRow).getByRole('button', { name: 'Approve Full name' }),
  )

  const emailRow = screen.getByRole('article', { name: 'Email address' })
  await user.click(
    within(emailRow).getByRole('button', {
      name: 'Select Email key for Email address',
    }),
  )
  await user.click(
    within(emailRow).getByRole('button', { name: 'Edit Email address' }),
  )
  const editEmail = within(emailRow).getByRole('textbox', {
    name: 'Edit value for Email address',
  })
  await user.clear(editEmail)
  await user.type(editEmail, 'sample-edit@example.org')
  await user.click(
    within(emailRow).getByRole('button', { name: 'Save for this form' }),
  )

  expect(within(emailRow).getByText('Edited and approved')).toBeTruthy()
  expect(
    within(screen.getByRole('region', { name: 'Sample profile' })).getByText(
      'saanvi.iyer@example.org',
    ),
  ).toBeTruthy()
  expect(
    within(screen.getByRole('region', { name: 'Form preview' })).getByText(
      'sample-edit@example.org',
    ),
  ).toBeTruthy()

  await user.click(
    screen.getByRole('button', { name: 'Event registration' }),
  )
  expect(
    within(screen.getByRole('region', { name: 'Sample profile' })).getByText(
      'Milo Chen',
    ),
  ).toBeTruthy()
  expect(
    within(screen.getByRole('region', { name: 'Form preview' })).getAllByText(
      'Blank until approved',
    ),
  ).toHaveLength(5)

  await user.click(screen.getByRole('button', { name: 'Student workshop' }))
  expect(
    within(screen.getByRole('region', { name: 'Form preview' })).getByText(
      'sample-edit@example.org',
    ),
  ).toBeTruthy()
  expect(
    within(screen.getByRole('region', { name: 'Form preview' })).getByText(
      'Saanvi Iyer',
    ),
  ).toBeTruthy()
})

it('keeps missing, ambiguous, and prohibited fields blank in the review summary', async () => {
  const user = userEvent.setup()
  render(<App />)

  const phoneRow = screen.getByRole('article', { name: 'Phone number' })
  expect(
    within(phoneRow)
      .getByRole('button', { name: 'Approve Phone number' })
      .getAttribute('disabled'),
  ).not.toBeNull()
  expect(within(phoneRow).getByText('Needs review')).toBeTruthy()
  expect(within(phoneRow).getByText(/Missing value/)).toBeTruthy()
  expect(
    within(screen.getByRole('region', { name: 'Form preview' })).getAllByText(
      'Blank until approved',
    ),
  ).toHaveLength(5)

  const yearRow = screen.getByRole('article', { name: 'Year' })
  expect(
    within(yearRow).getByText(/Unmatched label · manual review/),
  ).toBeTruthy()
  expect(
    within(yearRow)
      .getByRole('button', { name: 'Approve Year' })
      .getAttribute('disabled'),
  ).not.toBeNull()

  const signatureRow = screen.getByRole('article', { name: 'Signature' })
  expect(within(signatureRow).getByText('Blocked')).toBeTruthy()
  expect(
    within(signatureRow).getByText(/unsupported type/i),
  ).toBeTruthy()

  const fullNameRow = screen.getByRole('article', { name: 'Full name' })
  await user.click(
    within(fullNameRow).getByRole('button', {
      name: 'Select Full name key for Full name',
    }),
  )
  await user.click(
    within(fullNameRow).getByRole('button', { name: 'Approve Full name' }),
  )
  await user.click(
    screen.getByRole('button', { name: 'Review summary, 1 approved' }),
  )

  const summary = screen.getByRole('region', { name: 'Review summary' })
  expect(within(summary).getByText('Approved items (1)')).toBeTruthy()
  expect(within(summary).getByText('Saanvi Iyer')).toBeTruthy()
  expect(within(summary).getByText('Fields still blank (5)')).toBeTruthy()
  expect(within(summary).getByText('Phone number')).toBeTruthy()
  expect(
    within(summary).getByText(/profile value is missing/i),
  ).toBeTruthy()
})

it('skips a suggestion and resets both isolated examples', async () => {
  const user = userEvent.setup()
  render(<App />)

  const emailRow = screen.getByRole('article', { name: 'Email address' })
  await user.click(
    within(emailRow).getByRole('button', { name: 'Skip Email address' }),
  )
  expect(within(emailRow).getByText('Skipped')).toBeTruthy()
  expect(
    within(screen.getByRole('region', { name: 'Form preview' })).getByText(
      'Skipped by you',
    ),
  ).toBeTruthy()

  await user.click(screen.getByRole('button', { name: 'Event registration' }))
  const eventFullNameRow = screen.getByRole('article', { name: 'Full name' })
  await user.click(
    within(eventFullNameRow).getByRole('button', {
      name: 'Select Full name key for Full name',
    }),
  )
  await user.click(
    within(eventFullNameRow).getByRole(
      'button',
      { name: 'Approve Full name' },
    ),
  )
  expect(
    within(screen.getByRole('region', { name: 'Form preview' })).getByText(
      'Milo Chen',
    ),
  ).toBeTruthy()

  await user.click(screen.getByRole('button', { name: 'Reset examples' }))
  expect(screen.getByRole('status').textContent).toMatch(/both fictional examples were reset/i)
  expect(
    within(screen.getByRole('region', { name: 'Form preview' })).getAllByText(
      'Blank until approved',
    ),
  ).toHaveLength(5)

  await user.click(screen.getByRole('button', { name: 'Student workshop' }))
  expect(
    within(screen.getByRole('article', { name: 'Email address' })).getByText(
      'Needs review',
    ),
  ).toBeTruthy()
  expect(
    within(screen.getByRole('region', { name: 'Sample profile' })).getByText(
      'saanvi.iyer@example.org',
    ),
  ).toBeTruthy()
})

it('opens privacy details and returns focus to the link with Escape', async () => {
  const user = userEvent.setup()
  render(<App />)

  const privacyLink = screen.getByRole('link', { name: 'How privacy works' })
  await user.click(privacyLink)
  const heading = screen.getByRole('heading', {
    name: 'Privacy, in plain language',
  })
  expect(document.activeElement).toBe(heading)
  expect(
    screen.getByText(
      /PDFs are parsed and previewed locally; a deterministic matcher suggests candidate profile keys/i,
    ),
  ).toBeTruthy()

  await user.keyboard('{Escape}')

  expect(document.activeElement).toBe(privacyLink)
  expect(
    screen.queryByRole('heading', { name: 'Privacy, in plain language' }),
  ).toBeNull()
})
