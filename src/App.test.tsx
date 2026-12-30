import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App'

afterEach(cleanup)

it('opens the fictional sample locally and marks its suggestion for review', () => {
  render(<App />)

  fireEvent.click(screen.getByRole('button', { name: 'Try a sample' }))

  expect(screen.getAllByText('Saanvi Iyer')).toHaveLength(2)
  expect(screen.getByText('Applicant name')).toBeTruthy()
  expect(screen.getByText('Needs your review')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toMatch(/opened locally/i)
})

it('opens privacy details and returns focus to the link when closed', async () => {
  render(<App />)

  const privacyLink = screen.getByRole('link', { name: 'How privacy works' })
  fireEvent.click(privacyLink)

  const heading = screen.getByRole('heading', {
    name: 'Privacy, in plain language',
  })
  expect(heading.textContent).toBe('Privacy, in plain language')
  await waitFor(() => expect(document.activeElement).toBe(heading))
  expect(screen.getByText(/not implemented yet/i)).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Close' }))

  await waitFor(() => expect(document.activeElement).toBe(privacyLink))
  expect(
    screen.queryByRole('heading', { name: 'Privacy, in plain language' }),
  ).toBeNull()
})

it('closes the privacy panel with Escape and returns focus', async () => {
  render(<App />)

  const privacyLink = screen.getByRole('link', { name: 'How privacy works' })
  fireEvent.click(privacyLink)
  const heading = screen.getByRole('heading', {
    name: 'Privacy, in plain language',
  })
  await waitFor(() => expect(document.activeElement).toBe(heading))

  fireEvent.keyDown(heading, { key: 'Escape' })

  await waitFor(() => expect(document.activeElement).toBe(privacyLink))
  expect(
    screen.queryByRole('heading', { name: 'Privacy, in plain language' }),
  ).toBeNull()
})
