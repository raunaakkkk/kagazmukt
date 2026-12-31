import {
  DocumentSessionSchema,
  ReviewDecisionSchema,
  PROFILE_FIELD_IDS,
  type DocumentSession,
  type Profile,
  type ReviewDecision,
  type SessionRevisions,
} from '../domain/schema'
import {
  createMatchFieldMetadata,
  matchFormFields,
  type FieldMatchCandidate,
  type MatchTargetType,
} from '../matching/field-matcher'
import {
  demoForms,
  type DemoFormId,
} from './demo-data'

export interface DemoSessionState {
  formId: DemoFormId
  profile: Profile
  document: DocumentSession
  matches: readonly FieldMatchCandidate[]
  selectedProfileKeys: Readonly<
    Partial<Record<string, (typeof PROFILE_FIELD_IDS)[number]>>
  >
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
  const availableKeyNames = PROFILE_FIELD_IDS.filter(
    (fieldId) => fixture.profile.values[fieldId] !== undefined,
  )
  const document = DocumentSessionSchema.parse({
    id: `demo-${formId}`,
    revisions: initialRevisions,
    fields: fixture.fields.map(({ field, sectionContext }) => ({
      ...field,
      sectionContext,
    })),
    candidates: [],
    decisions: [],
  })
  const matches = matchFormFields({
    fields: fixture.fields.map(({ field, sectionContext, fieldType }) =>
      createMatchFieldMetadata({
        id: field.id,
        label: field.label,
        sectionContext,
        fieldType,
        isVisible: !field.isHidden,
        isPrefilled: field.isPrefilled,
        isReadOnly: field.isReadOnly,
      }),
    ),
    availableKeyNames,
    admissibleFieldTypes: [
      'single-line-text',
      'email',
      'telephone',
      'postal-code',
      'multiline-text',
    ] satisfies MatchTargetType[],
  })
  const initialDecisions = fixture.fields.map(({ field }) =>
    createInitialDecision(
      field.id,
      matches.find((match) => match.targetFieldId === field.id),
      document,
    ),
  )

  return {
    formId,
    profile: fixture.profile,
    matches,
    selectedProfileKeys: {},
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
  targetFieldId: string,
  match: FieldMatchCandidate | undefined,
  document: DocumentSession,
): ReviewDecision {
  if (match === undefined) {
    throw new Error(`Missing match result for demo field ${targetFieldId}.`)
  }
  if (match.state === 'blocked-field') {
    return blockedDecision(targetFieldId, document, match.reason)
  }

  return ReviewDecisionSchema.parse({
    targetFieldId,
    status: 'pending',
    revisions: document.revisions,
    reason: match.reason,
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
