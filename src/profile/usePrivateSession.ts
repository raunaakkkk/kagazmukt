import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DocumentSession, Profile } from '../domain/schema'
import {
  clearPrivateSession as clearSessionState,
  createEmptySession,
  updatePrivateProfile,
} from './private-session-state'

export const INACTIVITY_WARNING_MS = 14 * 60 * 1000
export const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000

export interface PrivateSession {
  profile: Profile
  document: DocumentSession
  hasOpenDocument: boolean
  sessionResetRevision: number
  hasPrivateWork: boolean
  isCurtained: boolean
  inactivityWarning: boolean
  sessionExpired: boolean
  saveProfile: (valuesInput: unknown) => void
  clearSession: () => void
  setDraftHasChanges: (hasChanges: boolean) => void
  setDocumentWork: (hasWork: boolean) => void
  hidePrivateValues: () => void
  revealPrivateValues: () => void
  continueSession: () => void
}

export function usePrivateSession(): PrivateSession {
  const [session, setSession] = useState(createEmptySession)
  const [draftHasChanges, setDraftHasChanges] = useState(false)
  const [hasOpenDocument, setHasOpenDocument] = useState(false)
  const [sessionResetRevision, setSessionResetRevision] = useState(0)
  const [isCurtained, setIsCurtained] = useState(false)
  const [inactivityWarning, setInactivityWarning] = useState(false)
  const [sessionExpired, setSessionExpired] = useState(false)
  const resetTimersRef = useRef<() => void>(() => {})
  const hasPrivateWorkRef = useRef(false)
  const hasPrivateWork =
    Object.keys(session.profile.values).length > 0 ||
    draftHasChanges ||
    hasOpenDocument ||
    session.document.fields.length > 0 ||
    session.document.candidates.length > 0 ||
    session.document.decisions.length > 0
  hasPrivateWorkRef.current = hasPrivateWork

  const clearSession = useCallback(() => {
    setSession((current) => clearSessionState(current))
    setDraftHasChanges(false)
    setHasOpenDocument(false)
    setSessionResetRevision((revision) => revision + 1)
    setInactivityWarning(false)
    setSessionExpired(false)
  }, [])

  const saveProfile = useCallback(
    (valuesInput: unknown) => {
      setSession((current) => updatePrivateProfile(current, valuesInput).session)
      setDraftHasChanges(false)
      setSessionExpired(false)
    },
    [],
  )

  const setDocumentWork = useCallback((hasWork: boolean) => {
    setHasOpenDocument(hasWork)
  }, [])

  const hidePrivateValues = useCallback(() => {
    setIsCurtained(true)
  }, [])

  const revealPrivateValues = useCallback(() => {
    setIsCurtained(false)
  }, [])

  const continueSession = useCallback(() => {
    setInactivityWarning(false)
    setSessionExpired(false)
    resetTimersRef.current()
  }, [])

  useEffect(() => {
    let warningTimer: ReturnType<typeof setTimeout>
    let expirationTimer: ReturnType<typeof setTimeout>

    const clearTimers = () => {
      window.clearTimeout(warningTimer)
      window.clearTimeout(expirationTimer)
    }

    const scheduleTimers = () => {
      clearTimers()
      setInactivityWarning(false)
      warningTimer = window.setTimeout(
        () => setInactivityWarning(true),
        INACTIVITY_WARNING_MS,
      )
      expirationTimer = window.setTimeout(() => {
        clearSession()
        if (hasPrivateWorkRef.current) {
          setSessionExpired(true)
        }
      }, INACTIVITY_TIMEOUT_MS)
    }
    resetTimersRef.current = scheduleTimers

    const activityEvents = [
      'pointerdown',
      'pointermove',
      'keydown',
      'touchstart',
      'input',
    ] as const
    activityEvents.forEach((eventName) =>
      window.addEventListener(eventName, scheduleTimers, { passive: true }),
    )
    scheduleTimers()

    return () => {
      clearTimers()
      activityEvents.forEach((eventName) =>
        window.removeEventListener(eventName, scheduleTimers),
      )
      resetTimersRef.current = () => {}
    }
  }, [clearSession])

  useEffect(() => {
    const clearRenderedProfileFields = () => {
      document
        .querySelectorAll<HTMLInputElement>(
          '.private-workspace-content input',
        )
        .forEach((input) => {
          input.value = ''
        })
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hidePrivateValues()
      }
    }
    const onPageHide = () => {
      clearRenderedProfileFields()
      hidePrivateValues()
      clearSession()
    }
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        clearRenderedProfileFields()
        hidePrivateValues()
        clearSession()
      }
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (hasPrivateWork) {
        event.preventDefault()
        event.returnValue = ''
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [clearSession, hasPrivateWork, hidePrivateValues])

  return useMemo(
    () => ({
      ...session,
      hasOpenDocument,
      sessionResetRevision,
      hasPrivateWork,
      isCurtained,
      inactivityWarning,
      sessionExpired,
      saveProfile,
      clearSession,
      setDraftHasChanges,
      setDocumentWork,
      hidePrivateValues,
      revealPrivateValues,
      continueSession,
    }),
    [
      session,
      hasOpenDocument,
      sessionResetRevision,
      hasPrivateWork,
      isCurtained,
      inactivityWarning,
      sessionExpired,
      saveProfile,
      clearSession,
      setDraftHasChanges,
      setDocumentWork,
      hidePrivateValues,
      revealPrivateValues,
      continueSession,
    ],
  )
}
