import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import {
  INACTIVITY_TIMEOUT_MS,
  INACTIVITY_WARNING_MS,
  usePrivateSession,
} from './usePrivateSession'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('warns at fourteen minutes and clears private values after fifteen minutes', () => {
  vi.useFakeTimers()
  const { result } = renderHook(() => usePrivateSession())

  act(() => {
    result.current.saveProfile({ fullName: 'Fictional Session Name' })
    vi.advanceTimersByTime(INACTIVITY_WARNING_MS)
  })

  expect(result.current.inactivityWarning).toBe(true)
  expect(result.current.profile.values.fullName).toBe('Fictional Session Name')

  act(() => {
    vi.advanceTimersByTime(INACTIVITY_TIMEOUT_MS - INACTIVITY_WARNING_MS)
  })

  expect(result.current.profile.values).toEqual({})
  expect(result.current.hasPrivateWork).toBe(false)
  expect(result.current.sessionExpired).toBe(true)
  expect(result.current.document.fields).toEqual([])
})

it('lets the user continue and restarts the full inactivity window', () => {
  vi.useFakeTimers()
  const { result } = renderHook(() => usePrivateSession())

  act(() => {
    result.current.saveProfile({ fullName: 'Fictional Session Name' })
    vi.advanceTimersByTime(INACTIVITY_WARNING_MS)
  })
  expect(result.current.inactivityWarning).toBe(true)

  act(() => {
    result.current.continueSession()
    vi.advanceTimersByTime(INACTIVITY_WARNING_MS)
  })

  expect(result.current.inactivityWarning).toBe(true)
  expect(result.current.profile.values.fullName).toBe('Fictional Session Name')
  expect(vi.getTimerCount()).toBeGreaterThan(0)
})

it('expires a document-only private session and requests document cleanup', () => {
  vi.useFakeTimers()
  const { result } = renderHook(() => usePrivateSession())

  act(() => {
    result.current.setDocumentWork(true)
    vi.advanceTimersByTime(INACTIVITY_WARNING_MS)
  })

  expect(result.current.hasPrivateWork).toBe(true)
  expect(result.current.inactivityWarning).toBe(true)

  act(() => {
    vi.advanceTimersByTime(INACTIVITY_TIMEOUT_MS - INACTIVITY_WARNING_MS)
  })

  expect(result.current.hasPrivateWork).toBe(false)
  expect(result.current.sessionExpired).toBe(true)
  expect(result.current.sessionResetRevision).toBe(1)
})

it('restarts the inactivity clock on activity and clears on page hide', () => {
  vi.useFakeTimers()
  const { result } = renderHook(() => usePrivateSession())

  act(() => {
    result.current.saveProfile({ fullName: 'Fictional Session Name' })
    vi.advanceTimersByTime(INACTIVITY_WARNING_MS - 1000)
  })
  act(() => {
    window.dispatchEvent(new Event('keydown'))
    vi.advanceTimersByTime(INACTIVITY_WARNING_MS - 1000)
  })
  expect(result.current.inactivityWarning).toBe(false)

  const revisionBeforePageHide = result.current.document.revisions.session
  act(() => {
    window.dispatchEvent(new Event('pagehide'))
  })
  expect(result.current.profile.values).toEqual({})
  expect(result.current.isCurtained).toBe(true)
  expect(result.current.document.revisions.session).toBe(
    revisionBeforePageHide + 1,
  )
})

it('curtains on tab hide and clears again when a cached page is restored', () => {
  const { result } = renderHook(() => usePrivateSession())
  act(() => {
    result.current.saveProfile({ fullName: 'Fictional Session Name' })
  })

  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  expect(result.current.isCurtained).toBe(true)
  expect(result.current.profile.values.fullName).toBe('Fictional Session Name')

  const restoreEvent = new Event('pageshow')
  Object.defineProperty(restoreEvent, 'persisted', { value: true })
  act(() => {
    window.dispatchEvent(restoreEvent)
  })
  expect(result.current.profile.values).toEqual({})
  expect(result.current.isCurtained).toBe(true)
})
