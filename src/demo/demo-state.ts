import {
  DocumentSessionSchema,
  ReviewDecisionSchema,
  type DocumentSession,
  type Profile,
  type ReviewDecision,
  type SessionRevisions,
} from '../domain/schema'
import { evaluateFieldPolicy, validateManualMapping } from '../policy/field-policy'
import {
  demoForms,
  type DemoFieldFixture,
  type DemoFormId,
} from './demo-data'

export interface DemoSessionState {
  formId: DemoFormId
  profile: Profile
  document: DocumentSession
  initialDecisions: readonly ReviewDecision[]
}

const initialRevisions: SessionRevisions = {
  session: 0,
  source: 0,
  target: 0,
  value: 0,
  mapping: 0,
}

export function createDemoSession(formId: DemoFormId): DemoSessionState {
  const fixture = demoForms[formId]
  const document = DocumentSessionSchema.parse({
    id: `demo-${formId}`,
    revisions: initialRevisions,
    fields: fixture.fields.map(({ field }) => field),
    candidates: [],
    decisions: [],
  })
  const initialDecisions = fixture.fields.map((fieldFixture) =>
    createInitialDecision(fieldFixture, fixture.profile, document),
  )

  return {
    formId,
    profile: fixture.profile,
    document: DocumentSessionSchema.parse({
      ...document,
      decisions: initialDecisions,
    }),
    initialDecisions,
  }
}

export function createDemoSessions(): Record<DemoFormId, DemoSessionState> {
  return {
    'student-workshop': createDemoSession('student-workshop'),
    'event-registration': createDemoSession('event-registration'),
  }
}

function createInitialDecision(
  fieldFixture: DemoFieldFixture,
  profile: Profile,
  document: DocumentSession,
): ReviewDecision {
  const { field, sourceFieldId, explanation } = fieldFixture
  const policy = evaluateFieldPolicy(field)
  if (!policy.allowed) {
    return blockedDecision(field.id, document, explanation || policy.reason)
  }

  if (sourceFieldId === undefined) {
    return blockedDecision(
      field.id,
      document,
      explanation || 'There is no explicit example mapping for this field.',
    )
  }

  const mapping = validateManualMapping(field, sourceFieldId)
  if (!mapping.allowed) {
    return blockedDecision(field.id, document, mapping.reason)
  }

  const value = profile.values[sourceFieldId]
  return ReviewDecisionSchema.parse({
    targetFieldId: field.id,
    status: 'pending',
    sourceFieldId,
    revisions: document.revisions,
    reason:
      value === undefined
        ? explanation
        : `${explanation} Review before using it.`,
  })
}

function blockedDecision(
  targetFieldId: string,
  document: DocumentSession,
  reason: string,
): ReviewDecision {
  return ReviewDecisionSchema.parse({
    targetFieldId,
    status: 'blocked',
    revisions: document.revisions,
    reason,
  })
}
