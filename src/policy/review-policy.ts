import { z } from 'zod'
import {
  DocumentSessionSchema,
  ProfileSchema,
  ProfileValueSchema,
  ReviewDecisionSchema,
  StableIdSchema,
  MatchPolicySourceSchema,
  type DocumentSession,
  type ReviewDecision,
  type MatchPolicySource,
} from '../domain/schema'
import {
  evaluateFieldPolicy,
  validateLocalAiMapping,
  validateManualMapping,
} from './field-policy'
import { isCurrentReviewDecision } from './revision-policy'

const ReviewActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('approve') }).strict(),
  z
    .object({
      type: z.literal('edit-and-approve'),
      value: z.unknown(),
    })
    .strict(),
])

export type ReviewActionResult =
  | { allowed: true; decision: ReviewDecision }
  | { allowed: false; reason: string; decision?: ReviewDecision }

export type ExportDecisionResult =
  | { allowed: true; value: string }
  | { allowed: false; reason: string }

export function createReviewDecision(
  sessionInput: unknown,
  targetFieldIdInput: unknown,
  profileInput: unknown,
  profileFieldIdInput: unknown,
  actionInput: unknown,
  mappingSourceInput: MatchPolicySource = 'deterministic',
): ReviewActionResult {
  const parsedSession = DocumentSessionSchema.safeParse(sessionInput)
  const parsedTargetFieldId = StableIdSchema.safeParse(targetFieldIdInput)
  const parsedProfile = ProfileSchema.safeParse(profileInput)
  const parsedAction = ReviewActionSchema.safeParse(actionInput)
  const parsedMappingSource =
    MatchPolicySourceSchema.safeParse(mappingSourceInput)

  if (
    !parsedSession.success ||
    !parsedTargetFieldId.success ||
    !parsedMappingSource.success
  ) {
    return { allowed: false, reason: 'The review request is invalid.' }
  }

  const session: DocumentSession = parsedSession.data
  const targetField = session.fields.find(
    (field) => field.id === parsedTargetFieldId.data,
  )
  if (targetField === undefined) {
    return {
      allowed: false,
      reason: 'The document field no longer exists.',
    }
  }

  if (!parsedAction.success) {
    return {
      allowed: false,
      reason: 'Choose an explicit approve or edit-and-approve action.',
      decision: pendingDecision(
        targetField.id,
        session,
        undefined,
        'An explicit review action is required.',
      ),
    }
  }

  if (!parsedProfile.success) {
    return {
      allowed: false,
      reason: 'The profile is invalid or contains unsupported data.',
      decision: blockedDecision(
        targetField.id,
        session,
        'The profile is invalid or contains unsupported data.',
      ),
    }
  }

  const mapping =
    parsedMappingSource.data === 'local-ai'
      ? validateLocalAiMapping(
          targetField,
          profileFieldIdInput,
          targetField.sectionContext,
        )
      : validateManualMapping(targetField, profileFieldIdInput)
  if (!mapping.allowed) {
    return {
      allowed: false,
      reason: mapping.reason,
      decision: blockedDecision(targetField.id, session, mapping.reason),
    }
  }

  const action = parsedAction.data
  const sourceValue =
    action.type === 'edit-and-approve'
      ? action.value
      : parsedProfile.data.values[mapping.profileFieldId]
  const parsedValue = ProfileValueSchema.safeParse(sourceValue)

  if (!parsedValue.success) {
    const reason =
      sourceValue === undefined
        ? 'No profile value was supplied. Add it or edit this field before approval.'
        : 'The value is blank or exceeds the supported length.'
    return {
      allowed: false,
      reason,
      decision: pendingDecision(
        targetField.id,
        session,
        mapping.profileFieldId,
        reason,
      ),
    }
  }

  const decision = ReviewDecisionSchema.parse({
    targetFieldId: targetField.id,
    status:
      action.type === 'edit-and-approve'
        ? 'edited-and-approved'
        : 'approved',
    sourceFieldId: mapping.profileFieldId,
    value: parsedValue.data,
    revisions: session.revisions,
    mappingSource: parsedMappingSource.data,
  })

  return { allowed: true, decision }
}

export function validateExportDecision(
  sessionInput: unknown,
  targetFieldIdInput: unknown,
): ExportDecisionResult {
  const parsedSession = DocumentSessionSchema.safeParse(sessionInput)
  const parsedTargetFieldId = StableIdSchema.safeParse(targetFieldIdInput)
  if (!parsedSession.success || !parsedTargetFieldId.success) {
    return { allowed: false, reason: 'The export request is invalid.' }
  }

  const session = parsedSession.data
  const targetField = session.fields.find(
    (field) => field.id === parsedTargetFieldId.data,
  )
  if (targetField === undefined) {
    return { allowed: false, reason: 'The document field no longer exists.' }
  }

  const decision = session.decisions.find(
    (item) => item.targetFieldId === targetField.id,
  )
  const policy =
    decision?.mappingSource === 'local-ai' &&
    decision.sourceFieldId !== undefined
      ? validateLocalAiMapping(
          targetField,
          decision.sourceFieldId,
          targetField.sectionContext,
        )
      : evaluateFieldPolicy(targetField)
  if (!policy.allowed) {
    return policy
  }

  if (decision === undefined) {
    return {
      allowed: false,
      reason: 'This field has not been explicitly reviewed.',
    }
  }
  if (!isCurrentReviewDecision(session, decision)) {
    return {
      allowed: false,
      reason: 'This review is out of date and must be repeated.',
    }
  }
  if (decision.status === 'blocked') {
    return {
      allowed: false,
      reason: decision.reason ?? 'This field is blocked by policy.',
    }
  }
  if (
    decision.status !== 'approved' &&
    decision.status !== 'edited-and-approved'
  ) {
    return {
      allowed: false,
      reason: 'This field must be explicitly approved before export.',
    }
  }
  if (decision.sourceFieldId !== policy.profileFieldId) {
    return {
      allowed: false,
      reason: 'The reviewed mapping no longer matches field policy.',
    }
  }

  const parsedValue = ProfileValueSchema.safeParse(decision.value)
  if (!parsedValue.success) {
    return {
      allowed: false,
      reason: 'The reviewed value is missing or invalid.',
    }
  }

  return { allowed: true, value: parsedValue.data }
}

function pendingDecision(
  targetFieldId: string,
  session: DocumentSession,
  sourceFieldId: ReviewDecision['sourceFieldId'],
  reason: string,
): ReviewDecision {
  return ReviewDecisionSchema.parse({
    targetFieldId,
    status: 'pending',
    sourceFieldId,
    revisions: session.revisions,
    reason,
  })
}

function blockedDecision(
  targetFieldId: string,
  session: DocumentSession,
  reason: string,
): ReviewDecision {
  return ReviewDecisionSchema.parse({
    targetFieldId,
    status: 'blocked',
    revisions: session.revisions,
    reason,
  })
}
