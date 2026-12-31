import { z } from 'zod'

export const MAX_FIELD_LABEL_LENGTH = 120
export const MAX_PROFILE_VALUE_LENGTH = 500
export const MAX_POLICY_REASON_LENGTH = 160
export const MAX_DOCUMENT_FIELDS = 256
export const MAX_SESSION_CANDIDATES = 1024

export const PROFILE_FIELD_IDS = [
  'fullName',
  'givenName',
  'familyName',
  'email',
  'phone',
  'addressLine1',
  'addressLine2',
  'city',
  'region',
  'postalCode',
  'country',
  'institution',
  'programme',
  'studyYear',
  'expectedGraduationYear',
] as const

export const ProfileFieldIdSchema = z.enum(PROFILE_FIELD_IDS)
export type ProfileFieldId = z.infer<typeof ProfileFieldIdSchema>

export const FieldSectionContextSchema = z.enum([
  'general',
  'education',
  'address',
  'contact',
  'application',
  'event',
  'business',
  'untrusted',
])
export type FieldSectionContext = z.infer<typeof FieldSectionContextSchema>

export const StableIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9:_-]{0,63}$/)

export const RevisionSchema = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER)

export const ProfileValueSchema = z
  .string()
  .max(MAX_PROFILE_VALUE_LENGTH)
  .refine((value) => value.trim().length > 0, {
    message: 'Value must not be blank.',
  })

export const ProfileValuesSchema = z.partialRecord(
  ProfileFieldIdSchema,
  ProfileValueSchema,
)

export const ProfileSchema = z
  .object({
    id: StableIdSchema,
    revision: RevisionSchema,
    values: ProfileValuesSchema,
  })
  .strict()
export type Profile = z.infer<typeof ProfileSchema>

export const FieldLabelSchema = z
  .string()
  .min(1)
  .max(MAX_FIELD_LABEL_LENGTH)
  .refine((label) => label.trim().length > 0, {
    message: 'Field label must not be blank.',
  })

export const FieldDescriptorSchema = z
  .object({
    id: StableIdSchema,
    label: FieldLabelSchema,
    sectionContext: FieldSectionContextSchema.optional(),
    isHidden: z.boolean(),
    isPrefilled: z.boolean(),
    isReadOnly: z.boolean(),
  })
  .strict()
export type FieldDescriptor = z.infer<typeof FieldDescriptorSchema>

export const ModelFieldInputSchema = z
  .object({
    id: StableIdSchema,
    kind: z.enum(['profile', 'document']),
    label: FieldLabelSchema,
  })
  .strict()
export type ModelFieldInput = z.infer<typeof ModelFieldInputSchema>

export const PROFILE_FIELD_LABELS = {
  fullName: 'Full name',
  givenName: 'Given name',
  familyName: 'Family name',
  email: 'Email',
  phone: 'Phone',
  addressLine1: 'Address line 1',
  addressLine2: 'Address line 2',
  city: 'City',
  region: 'State or region',
  postalCode: 'Postal code',
  country: 'Country',
  institution: 'Institution',
  programme: 'Programme',
  studyYear: 'Study year',
  expectedGraduationYear: 'Expected graduation year',
} satisfies Record<ProfileFieldId, string>

export const SessionRevisionsSchema = z
  .object({
    session: RevisionSchema,
    source: RevisionSchema,
    target: RevisionSchema,
    value: RevisionSchema,
    mapping: RevisionSchema,
  })
  .strict()
export type SessionRevisions = z.infer<typeof SessionRevisionsSchema>

export const AsyncResultStampSchema = z
  .object({
    sessionId: StableIdSchema,
    revisions: SessionRevisionsSchema,
  })
  .strict()
export type AsyncResultStamp = z.infer<typeof AsyncResultStampSchema>

export const CandidateSchema = z
  .object({
    stamp: AsyncResultStampSchema,
    sourceFieldId: ProfileFieldIdSchema,
    targetFieldId: StableIdSchema,
    score: z.number().finite().min(0).max(1),
    method: z.enum(['exact-label', 'normalized-label', 'embedding']),
  })
  .strict()
export type Candidate = z.infer<typeof CandidateSchema>

export const ReviewStatusSchema = z.enum([
  'pending',
  'approved',
  'edited-and-approved',
  'skipped',
  'blocked',
])
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>

export const MatchPolicySourceSchema = z.enum(['deterministic', 'local-ai'])
export type MatchPolicySource = z.infer<typeof MatchPolicySourceSchema>

export const PolicyReasonSchema = z
  .string()
  .min(1)
  .max(MAX_POLICY_REASON_LENGTH)
  .refine((reason) => reason.trim().length > 0, {
    message: 'A policy reason must not be blank.',
  })

export const ReviewDecisionSchema = z
  .object({
    targetFieldId: StableIdSchema,
    status: ReviewStatusSchema,
    sourceFieldId: ProfileFieldIdSchema.optional(),
    value: ProfileValueSchema.optional(),
    revisions: SessionRevisionsSchema,
    reason: PolicyReasonSchema.optional(),
    mappingSource: MatchPolicySourceSchema.optional(),
  })
  .strict()
  .superRefine((decision, context) => {
    const isApproved =
      decision.status === 'approved' ||
      decision.status === 'edited-and-approved'

    if (isApproved && decision.sourceFieldId === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['sourceFieldId'],
        message: 'An approved decision requires a selected profile field.',
      })
    }

    if (isApproved && decision.value === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['value'],
        message: 'An approved decision requires a non-empty value.',
      })
    }

    if (!isApproved && decision.value !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['value'],
        message: 'Values may only be retained after explicit approval.',
      })
    }

    if (decision.status === 'blocked' && decision.reason === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'A blocked decision requires a visible reason.',
      })
    }
  })
export type ReviewDecision = z.infer<typeof ReviewDecisionSchema>

export const DocumentSessionSchema = z
  .object({
    id: StableIdSchema,
    revisions: SessionRevisionsSchema,
    fields: z.array(FieldDescriptorSchema).max(MAX_DOCUMENT_FIELDS),
    candidates: z.array(CandidateSchema).max(MAX_SESSION_CANDIDATES),
    decisions: z.array(ReviewDecisionSchema).max(MAX_DOCUMENT_FIELDS),
  })
  .strict()
  .superRefine((session, context) => {
    const fieldIds = new Set<string>()
    for (const [index, field] of session.fields.entries()) {
      if (fieldIds.has(field.id)) {
        context.addIssue({
          code: 'custom',
          path: ['fields', index, 'id'],
          message: 'Document field IDs must be unique.',
        })
      }
      fieldIds.add(field.id)
    }

    const decisionTargetIds = new Set<string>()
    for (const [index, decision] of session.decisions.entries()) {
      if (!fieldIds.has(decision.targetFieldId)) {
        context.addIssue({
          code: 'custom',
          path: ['decisions', index, 'targetFieldId'],
          message: 'Review decision refers to an unknown document field.',
        })
      }
      if (decisionTargetIds.has(decision.targetFieldId)) {
        context.addIssue({
          code: 'custom',
          path: ['decisions', index, 'targetFieldId'],
          message: 'There may be only one review decision per field.',
        })
      }
      decisionTargetIds.add(decision.targetFieldId)
    }

    for (const [index, candidate] of session.candidates.entries()) {
      if (!fieldIds.has(candidate.targetFieldId)) {
        context.addIssue({
          code: 'custom',
          path: ['candidates', index, 'targetFieldId'],
          message: 'Candidate refers to an unknown document field.',
        })
      }
    }
  })
export type DocumentSession = z.infer<typeof DocumentSessionSchema>
