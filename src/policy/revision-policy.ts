import {
  AsyncResultStampSchema,
  DocumentSessionSchema,
  ReviewDecisionSchema,
  type AsyncResultStamp,
  type DocumentSession,
  type ReviewDecision,
  type SessionRevisions,
} from '../domain/schema'

export type RevisionDimension = 'source' | 'target' | 'value' | 'mapping'

export function createAsyncResultStamp(
  session: Pick<DocumentSession, 'id' | 'revisions'>,
): AsyncResultStamp {
  return AsyncResultStampSchema.parse({
    sessionId: session.id,
    revisions: session.revisions,
  })
}

export function isCurrentAsyncResult(
  session: Pick<DocumentSession, 'id' | 'revisions'>,
  stampInput: unknown,
): boolean {
  const parsedStamp = AsyncResultStampSchema.safeParse(stampInput)
  if (!parsedStamp.success) {
    return false
  }

  return (
    parsedStamp.data.sessionId === session.id &&
    haveSameRevisions(parsedStamp.data.revisions, session.revisions)
  )
}

export function isCurrentReviewDecision(
  session: Pick<DocumentSession, 'revisions'>,
  decision: ReviewDecision,
): boolean {
  return haveSameRevisions(decision.revisions, session.revisions)
}

export function advanceSessionRevision(
  session: DocumentSession,
  dimension: RevisionDimension,
): DocumentSession {
  const revisions: SessionRevisions = {
    ...session.revisions,
    session: increment(session.revisions.session),
  }
  revisions[dimension] = increment(session.revisions[dimension])

  const decisions = session.decisions.map((decision) =>
    ReviewDecisionSchema.parse({
      targetFieldId: decision.targetFieldId,
      status: 'pending',
      revisions,
      reason:
        'Review this field again after a source, target, value, or mapping change.',
    }),
  )

  return DocumentSessionSchema.parse({
    ...session,
    revisions,
    candidates: [],
    decisions,
  })
}

function haveSameRevisions(
  left: SessionRevisions,
  right: SessionRevisions,
): boolean {
  return (
    left.session === right.session &&
    left.source === right.source &&
    left.target === right.target &&
    left.value === right.value &&
    left.mapping === right.mapping
  )
}

function increment(revision: number): number {
  if (revision >= Number.MAX_SAFE_INTEGER) {
    throw new RangeError('Session revision limit reached.')
  }

  return revision + 1
}
