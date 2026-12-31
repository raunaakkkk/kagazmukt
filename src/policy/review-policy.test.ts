import { describe, expect, it } from 'vitest'
import {
  DocumentSessionSchema,
  ReviewDecisionSchema,
  type DocumentSession,
  type FieldDescriptor,
} from '../domain/schema'
import {
  createAsyncResultStamp,
  advanceSessionRevision,
  isCurrentAsyncResult,
  isCurrentReviewDecision,
} from './revision-policy'
import {
  createReviewDecision,
  validateExportDecision,
} from './review-policy'
import { resolveProfileValue } from './field-policy'
import {
  makeFieldDescriptor,
  makeProfile,
  makeSession,
} from '../test-support/fixtures'

function makeApprovedSession(
  field: FieldDescriptor = makeFieldDescriptor('target-name', 'Full name'),
): DocumentSession {
  const session = makeSession([field])
  const result = createReviewDecision(
    session,
    field.id,
    makeProfile({ fullName: 'Saanvi Iyer' }),
    'fullName',
    { type: 'approve' },
  )

  if (!result.allowed) {
    throw new Error(result.reason)
  }

  return makeSession([field], [], [result.decision])
}

describe('review and export policy', () => {
  it('keeps missing values pending and refuses to export them', () => {
    const field = makeFieldDescriptor('target-email', 'Email')
    const session = makeSession([field])
    const result = createReviewDecision(
      session,
      field.id,
      makeProfile(),
      'email',
      { type: 'approve' },
    )

    expect(result.allowed).toBe(false)
    if (result.allowed || result.decision === undefined) {
      throw new Error('Expected a pending decision with a visible reason.')
    }

    expect(result.decision.status).toBe('pending')
    expect(result.decision.value).toBeUndefined()
    expect(result.decision.reason).toMatch(/no profile value/i)

    const withPendingDecision = makeSession([field], [], [result.decision])
    expect(validateExportDecision(withPendingDecision, field.id)).toEqual({
      allowed: false,
      reason: 'This field must be explicitly approved before export.',
    })
  })

  it('records an edited approval without changing leading zeroes or spaces', () => {
    const field = makeFieldDescriptor('target-postal', 'Postal code')
    const session = makeSession([field])
    const result = createReviewDecision(
      session,
      field.id,
      makeProfile({ postalCode: '00000' }),
      'postalCode',
      { type: 'edit-and-approve', value: '001 204' },
    )

    expect(result.allowed).toBe(true)
    if (result.allowed) {
      expect(result.decision.status).toBe('edited-and-approved')
      expect(result.decision.value).toBe('001 204')
      const withDecision = makeSession([field], [], [result.decision])
      expect(validateExportDecision(withDecision, field.id)).toEqual({
        allowed: true,
        value: '001 204',
      })
    }
  })

  it('preserves section context through value resolution, approval, and export policy', () => {
    const field = {
      ...makeFieldDescriptor('target-completion', 'Year of completion'),
      sectionContext: 'education' as const,
    }
    const profile = makeProfile({ expectedGraduationYear: '2030' })
    const resolution = resolveProfileValue(profile, field, 'expectedGraduationYear')
    expect(resolution).toMatchObject({
      state: 'available',
      profileFieldId: 'expectedGraduationYear',
      value: '2030',
    })

    const session = makeSession([field])
    const result = createReviewDecision(
      session,
      field.id,
      profile,
      'expectedGraduationYear',
      { type: 'approve' },
    )
    expect(result.allowed).toBe(true)
    if (result.allowed) {
      expect(
        validateExportDecision(
          makeSession([field], [], [result.decision]),
          field.id,
        ),
      ).toEqual({ allowed: true, value: '2030' })
    }
  })

  it('requires explicit review for a safe local-AI mapping and rechecks it on export', () => {
    const field = {
      ...makeFieldDescriptor('target-update-email', 'Preferred e-mail for updates'),
      sectionContext: 'contact' as const,
    }
    const profile = makeProfile({ email: 'synthetic@example.org' })
    const session = makeSession([field])
    const result = createReviewDecision(
      session,
      field.id,
      profile,
      'email',
      { type: 'approve' },
      'local-ai',
    )

    expect(result.allowed).toBe(true)
    if (result.allowed) {
      expect(result.decision.mappingSource).toBe('local-ai')
      expect(
        validateExportDecision(
          makeSession([field], [], [result.decision]),
          field.id,
        ),
      ).toEqual({ allowed: true, value: 'synthetic@example.org' })
    }

    expect(
      createReviewDecision(
        session,
        field.id,
        profile,
        'email',
        { type: 'automatic-match' },
        'local-ai',
      ).allowed,
    ).toBe(false)
  })

  it('does not approve without a recognized explicit review action', () => {
    const field = makeFieldDescriptor('target-name', 'Full name')
    const result = createReviewDecision(
      makeSession([field]),
      field.id,
      makeProfile({ fullName: 'Saanvi Iyer' }),
      'fullName',
      { type: 'automatic-match' },
    )

    expect(result.allowed).toBe(false)
    if (!result.allowed) {
      expect(result.decision?.status).toBe('pending')
      expect(result.reason).toMatch(/explicit/i)
    }
  })

  it.each(['source', 'target', 'value', 'mapping'] as const)(
    'invalidates approvals when the %s changes',
    (dimension) => {
      const originalSession = makeApprovedSession()
      const originalDecision = originalSession.decisions[0]
      if (originalDecision === undefined) {
        throw new Error('Expected a reviewed decision.')
      }

      const changedSession = advanceSessionRevision(
        originalSession,
        dimension,
      )
      const changedDecision = changedSession.decisions[0]

      expect(changedDecision?.status).toBe('pending')
      expect(changedDecision?.value).toBeUndefined()
      expect(isCurrentReviewDecision(changedSession, originalDecision)).toBe(
        false,
      )
      expect(
        validateExportDecision(changedSession, originalDecision.targetFieldId)
          .allowed,
      ).toBe(false)
      expect(changedSession.candidates).toEqual([])
    },
  )

  it('rejects stale asynchronous results by session ID and revision', () => {
    const session = makeApprovedSession()
    const stamp = createAsyncResultStamp(session)

    expect(isCurrentAsyncResult(session, stamp)).toBe(true)
    expect(
      isCurrentAsyncResult(session, { ...stamp, sessionId: 'other-session' }),
    ).toBe(false)

    const updatedSession = advanceSessionRevision(session, 'source')
    expect(isCurrentAsyncResult(updatedSession, stamp)).toBe(false)
    expect(isCurrentAsyncResult(session, { sessionId: session.id })).toBe(false)
  })

  it('reapplies field policy at export even if a stale decision says approved', () => {
    const field = makeFieldDescriptor(
      'target-secret',
      'Password / Full name',
    )
    const sessionWithoutDecision = makeSession([field])
    const unsafeApprovedDecision = ReviewDecisionSchema.parse({
      targetFieldId: field.id,
      status: 'approved',
      sourceFieldId: 'fullName',
      value: 'Saanvi Iyer',
      revisions: sessionWithoutDecision.revisions,
    })
    const session = DocumentSessionSchema.parse({
      ...sessionWithoutDecision,
      decisions: [unsafeApprovedDecision],
    })

    const result = validateExportDecision(session, field.id)
    expect(result.allowed).toBe(false)
    if (!result.allowed) {
      expect(result.reason).toMatch(/credentials/i)
    }
  })

  it('requires an explicit current approval before export', () => {
    const field = makeFieldDescriptor('target-name', 'Full name')
    const session = makeSession([field])

    expect(validateExportDecision(session, field.id)).toEqual({
      allowed: false,
      reason: 'This field has not been explicitly reviewed.',
    })

    const skipped = ReviewDecisionSchema.parse({
      targetFieldId: field.id,
      status: 'skipped',
      revisions: session.revisions,
    })
    const sessionWithSkippedDecision = makeSession([field], [], [skipped])
    expect(
      validateExportDecision(sessionWithSkippedDecision, field.id).allowed,
    ).toBe(false)
  })
})
