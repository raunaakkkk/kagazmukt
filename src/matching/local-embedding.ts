import { z } from 'zod'
import assets from '../../models/embedding-assets.json'
import {
  PROFILE_FIELD_IDS,
  PROFILE_FIELD_LABELS,
  ProfileFieldIdSchema,
  StableIdSchema,
  type ProfileFieldId,
} from '../domain/schema'
import { validateLocalAiMapping } from '../policy/field-policy'
import {
  FieldMatchCandidateSchema,
  type FieldMatchCandidate,
  type MatchFieldMetadata,
  isLocalAiEligibleField,
} from './field-matcher'

export const LOCAL_AI_MIN_SIMILARITY = 0.49
export const LOCAL_AI_MIN_MARGIN = 0.08
export const MAX_LOCAL_AI_FIELDS = 32
export const LOCAL_AI_TIMEOUT_MS = 120_000
export const LOCAL_AI_APPROXIMATE_BYTES = assets.assets.reduce(
  (total, asset) => total + asset.size,
  0,
)

export const PROFILE_FIELD_AI_DESCRIPTIONS = {
  fullName: "The applicant's own complete name, exactly as they provide it.",
  givenName: "The applicant's own given or first name, exactly as they provide it.",
  familyName: "The applicant's own family name or surname, exactly as they provide it.",
  email: "The applicant's own email address or electronic mail address.",
  phone: "The applicant's own phone, telephone, or mobile contact number.",
  addressLine1: "The first line of the applicant's own postal or street address.",
  addressLine2: "The second line of the applicant's own postal or street address.",
  city: "The city or town in the applicant's own postal address.",
  region: "The state, province, or region in the applicant's own postal address.",
  postalCode: "The postal code, ZIP code, or postal PIN in the applicant's own address.",
  country: "The country in the applicant's own postal address.",
  institution: "The school, college, or university the applicant attends or attended.",
  programme: "The educational course or programme the applicant studies.",
  studyYear: "The applicant's current year of study in an educational programme.",
  expectedGraduationYear: "The year the applicant expects to complete or graduate from their educational programme.",
} satisfies Record<ProfileFieldId, string>

export const LocalEmbeddingFieldSchema = z
  .object({
    id: StableIdSchema,
    normalizedLabel: z.string().max(120),
    sectionContext: z.enum([
      'general',
      'education',
      'address',
      'contact',
      'application',
      'event',
      'business',
      'untrusted',
    ]),
    fieldType: z.enum([
      'single-line-text',
      'email',
      'telephone',
      'postal-code',
      'multiline-text',
      'unsupported',
    ]),
    isVisible: z.boolean(),
    isPrefilled: z.boolean(),
    isReadOnly: z.boolean(),
    hasContradictoryLabels: z.boolean(),
    hasInvisibleCharacters: z.boolean(),
  })
  .strict()
export type LocalEmbeddingField = z.infer<typeof LocalEmbeddingFieldSchema>

export const LocalEmbeddingRequestSchema = z
  .object({
    type: z.literal('embed'),
    requestId: z.number().int().positive(),
    fields: z.array(LocalEmbeddingFieldSchema).min(1).max(MAX_LOCAL_AI_FIELDS),
  })
  .strict()
  .superRefine((request, context) => {
    const targetIds = new Set<string>()
    request.fields.forEach((field, index) => {
      if (targetIds.has(field.id)) {
        context.addIssue({
          code: 'custom',
          path: ['fields', index, 'id'],
          message: 'Embedding target IDs must be unique.',
        })
      }
      targetIds.add(field.id)
    })
  })
export type LocalEmbeddingRequest = z.infer<typeof LocalEmbeddingRequestSchema>

const EmbeddingRowSchema = z
  .object({
    id: StableIdSchema,
    vector: z.array(z.number().finite()).length(384),
  })
  .strict()

export const LocalEmbeddingResultSchema = z
  .object({
    fieldVectors: z.array(EmbeddingRowSchema).max(MAX_LOCAL_AI_FIELDS),
    keyVectors: z.array(
      z
        .object({
          key: ProfileFieldIdSchema,
          vector: z.array(z.number().finite()).length(384),
        })
        .strict(),
    ).length(PROFILE_FIELD_IDS.length),
  })
  .strict()
  .superRefine((result, context) => {
    const targetIds = new Set<string>()
    result.fieldVectors.forEach((row, index) => {
      if (targetIds.has(row.id)) {
        context.addIssue({
          code: 'custom',
          path: ['fieldVectors', index, 'id'],
          message: 'Embedding target IDs must be unique.',
        })
      }
      targetIds.add(row.id)
    })
    const profileKeys = new Set<string>()
    result.keyVectors.forEach((row, index) => {
      if (profileKeys.has(row.key)) {
        context.addIssue({
          code: 'custom',
          path: ['keyVectors', index, 'key'],
          message: 'Embedding profile keys must be unique.',
        })
      }
      profileKeys.add(row.key)
    })
    if (profileKeys.size !== PROFILE_FIELD_IDS.length) {
      context.addIssue({
        code: 'custom',
        path: ['keyVectors'],
        message: 'Embeddings must cover every permitted profile key.',
      })
    }
  })
export type LocalEmbeddingResult = z.infer<typeof LocalEmbeddingResultSchema>

export type LocalEmbeddingWorkerResponse =
  | {
      type: 'progress'
      requestId: number
      progress: number | null
    }
  | {
      type: 'success'
      requestId: number
      result: LocalEmbeddingResult
    }
  | {
      type: 'error'
      requestId: number
      code: 'assets-missing' | 'integrity-failed' | 'inference-failed'
    }

export interface LocalAiCandidateInput {
  fields: readonly MatchFieldMetadata[]
  ruleCandidates: readonly FieldMatchCandidate[]
  availableKeyNames: readonly ProfileFieldId[]
  embeddings: LocalEmbeddingResult
}

export function getLocalAiCandidate(
  input: LocalAiCandidateInput,
  targetFieldId: string,
): FieldMatchCandidate | undefined {
  const field = input.fields.find((item) => item.id === targetFieldId)
  const ruleCandidate = input.ruleCandidates.find(
    (item) => item.targetFieldId === targetFieldId,
  )
  const fieldVector = input.embeddings.fieldVectors.find(
    (item) => item.id === targetFieldId,
  )
  if (
    field === undefined ||
    ruleCandidate === undefined ||
    fieldVector === undefined ||
    !isLocalAiEligibleField(field, ruleCandidate)
  ) {
    return undefined
  }

  const ranked = input.embeddings.keyVectors
    .map(({ key, vector }) => ({
      key,
      similarity: cosineSimilarity(fieldVector.vector, vector),
    }))
    .sort((left, right) => right.similarity - left.similarity)
  const best = ranked[0]
  const second = ranked[1]
  if (
    best === undefined ||
    second === undefined ||
    best.similarity < LOCAL_AI_MIN_SIMILARITY ||
    best.similarity - second.similarity < LOCAL_AI_MIN_MARGIN
  ) {
    return undefined
  }
  if (
    (field.fieldType === 'email' && best.key !== 'email') ||
    (field.fieldType === 'telephone' && best.key !== 'phone') ||
    (field.fieldType === 'postal-code' && best.key !== 'postalCode')
  ) {
    return undefined
  }

  const fieldDescriptor = {
    id: field.id,
    label: field.normalizedLabel,
    sectionContext: field.sectionContext,
    isHidden: !field.isVisible,
    isPrefilled: field.isPrefilled,
    isReadOnly: field.isReadOnly,
  }
  const policy = validateLocalAiMapping(
    fieldDescriptor,
    best.key,
    field.sectionContext,
  )
  if (!policy.allowed || policy.profileFieldId !== best.key) {
    return undefined
  }

  return FieldMatchCandidateSchema.parse({
    targetFieldId,
    candidateKey: best.key,
    state: input.availableKeyNames.includes(best.key)
      ? 'possible-match'
      : 'missing-value',
    source: 'local-ai',
    reason: `Suggested by local AI for ${PROFILE_FIELD_LABELS[best.key]}; review the label and value before continuing.`,
  })
}

export function createLocalEmbeddingRequest(
  requestId: number,
  fields: readonly MatchFieldMetadata[],
  ruleCandidates: readonly FieldMatchCandidate[],
): LocalEmbeddingRequest | null {
  const eligible = fields.filter((field) => {
    const candidate = ruleCandidates.find(
      (item) => item.targetFieldId === field.id,
    )
    return candidate !== undefined && isLocalAiEligibleField(field, candidate)
  })
  if (eligible.length === 0) return null
  return LocalEmbeddingRequestSchema.parse({
    type: 'embed',
    requestId,
    fields: eligible.slice(0, MAX_LOCAL_AI_FIELDS),
  })
}

function cosineSimilarity(left: readonly number[], right: readonly number[]) {
  if (left.length !== right.length || left.length !== 384) return -1
  let dot = 0
  let leftNorm = 0
  let rightNorm = 0
  for (let index = 0; index < left.length; index += 1) {
    const leftValue = left[index]
    const rightValue = right[index]
    if (
      leftValue === undefined ||
      rightValue === undefined ||
      !Number.isFinite(leftValue) ||
      !Number.isFinite(rightValue)
    ) {
      return -1
    }
    dot += leftValue * rightValue
    leftNorm += leftValue * leftValue
    rightNorm += rightValue * rightValue
  }
  if (leftNorm === 0 || rightNorm === 0) return -1
  return dot / Math.sqrt(leftNorm * rightNorm)
}
