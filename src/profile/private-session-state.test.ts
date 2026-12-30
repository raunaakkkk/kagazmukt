import {
  CandidateSchema,
  DocumentSessionSchema,
  FieldDescriptorSchema,
  ProfileSchema,
  ReviewDecisionSchema,
} from '../domain/schema'
import {
  isCurrentAsyncResult,
  isCurrentReviewDecision,
} from '../policy/revision-policy'
import { validateExportDecision } from '../policy/review-policy'
import {
  clearPrivateSession,
  createEmptySession,
  updatePrivateProfile,
} from './private-session-state'
import { expect, it } from 'vitest'

it('preserves optional values, Unicode and leading zeroes as text', () => {
  const session = createEmptySession()
  const { session: updated, changedFields } = updatePrivateProfile(session, {
    fullName: 'Élodie D’Arcy - आद्या शर्मा',
    phone: '0091 09876543210',
    postalCode: '001234',
  })

  expect(changedFields).toEqual(['fullName', 'phone', 'postalCode'])
  expect(updated.profile.values).toEqual({
    fullName: 'Élodie D’Arcy - आद्या शर्मा',
    phone: '0091 09876543210',
    postalCode: '001234',
  })
  expect(updated.profile.values.phone).toBe('0091 09876543210')
  expect(updated.profile.values.postalCode).toBe('001234')
  expect(updatePrivateProfile(updated, updated.profile.values).session).toBe(
    updated,
  )
})

it('accepts a maximum-length name and rejects longer data without exposing it in the error', () => {
  const session = createEmptySession()
  const maximumName = 'A'.repeat(500)
  const saved = updatePrivateProfile(session, { fullName: maximumName }).session
  expect(saved.profile.values.fullName).toBe(maximumName)

  let errorMessage = ''
  try {
    updatePrivateProfile(session, { fullName: `${maximumName}X` })
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : 'not an Error'
  }
  expect(errorMessage).toBe('Profile values are invalid.')
  expect(errorMessage).not.toContain(maximumName)
})

it('invalidates candidates and approvals after a profile value changes', () => {
  const initial = createEmptySession()
  const field = FieldDescriptorSchema.parse({
    id: 'target-full-name',
    label: 'Full name',
    isHidden: false,
    isPrefilled: false,
    isReadOnly: false,
  })
  const oldStamp = {
    sessionId: initial.document.id,
    revisions: initial.document.revisions,
  }
  const candidate = CandidateSchema.parse({
    stamp: oldStamp,
    sourceFieldId: 'fullName',
    targetFieldId: field.id,
    score: 0.99,
    method: 'exact-label',
  })
  const approved = ReviewDecisionSchema.parse({
    targetFieldId: field.id,
    sourceFieldId: 'fullName',
    status: 'approved',
    value: 'Fictional Previous Name',
    revisions: initial.document.revisions,
  })
  const withPendingWork = {
    profile: initial.profile,
    document: DocumentSessionSchema.parse({
      ...initial.document,
      fields: [field],
      candidates: [candidate],
      decisions: [approved],
    }),
  }

  const { session: updated } = updatePrivateProfile(withPendingWork, {
    fullName: 'Fictional New Name',
  })

  expect(updated.document.candidates).toEqual([])
  expect(updated.document.decisions[0]?.status).toBe('pending')
  expect(updated.document.decisions[0]?.value).toBeUndefined()
  expect(isCurrentAsyncResult(updated.document, oldStamp)).toBe(false)
  expect(isCurrentReviewDecision(updated.document, approved)).toBe(false)
  expect(validateExportDecision(updated.document, field.id)).toEqual({
    allowed: false,
    reason: 'This field must be explicitly approved before export.',
  })
})

it('rejects invalid values and clears profile plus pending form state', () => {
  const initial = createEmptySession()
  expect(() =>
    updatePrivateProfile(initial, { unsupportedSecret: 'synthetic-only' }),
  ).toThrow()

  const withProfile = updatePrivateProfile(initial, {
    fullName: 'Fictional Person',
  }).session
  const withFormState = {
    ...withProfile,
    document: DocumentSessionSchema.parse({
      ...withProfile.document,
      fields: [
        {
          id: 'target-field',
          label: 'Full name',
          isHidden: false,
          isPrefilled: false,
          isReadOnly: false,
        },
      ],
      decisions: [
        {
          targetFieldId: 'target-field',
          sourceFieldId: 'fullName',
          status: 'approved',
          value: 'Fictional Person',
          revisions: withProfile.document.revisions,
        },
      ],
    }),
  }

  const cleared = clearPrivateSession(withFormState)

  expect(cleared.profile.values).toEqual({})
  expect(cleared.profile.revision).toBe(withProfile.profile.revision + 1)
  expect(cleared.document.fields).toEqual([])
  expect(cleared.document.decisions).toEqual([])
  expect(cleared.document.candidates).toEqual([])
  expect(cleared.document.revisions.session).toBe(
    withFormState.document.revisions.session + 1,
  )
  expect(ProfileSchema.safeParse(cleared.profile).success).toBe(true)
})
