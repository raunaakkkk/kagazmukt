import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App'

it('shows the KagazMukt welcome screen with a clear page heading', () => {
  render(<App />)

  expect(
    screen.getByRole('heading', { level: 1, name: 'KagazMukt' }),
  ).toBeTruthy()
  expect(
    screen.getByText('You stay in control of every form.'),
  ).toBeTruthy()
})
