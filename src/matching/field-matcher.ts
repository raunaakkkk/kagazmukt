import { z } from 'zod'
import {
  FieldDescriptorSchema,
  FieldSectionContextSchema,
  PROFILE_FIELD_IDS,
  PROFILE_FIELD_LABELS,
  ProfileFieldIdSchema,
  StableIdSchema,
  type FieldSectionContext,
  type ProfileFieldId,
} from '../domain/schema'
import {
  evaluateFieldPolicy,
  isLocalAiLabelEligible,
} from '../policy/field-policy'

export const MatchTargetTypeSchema = z.enum([
  'single-line-text',
  'email',
  'telephone',
  'postal-code',
  'multiline-text',
  'unsupported',
])
export type MatchTargetType = z.infer<typeof MatchTargetTypeSchema>

const MatchFieldMetadataSchema = z
  .object({
    id: StableIdSchema,
    normalizedLabel: z.string().max(120),
    sectionContext: FieldSectionContextSchema,
    fieldType: MatchTargetTypeSchema,
    isVisible: z.boolean(),
    isPrefilled: z.boolean(),
    isReadOnly: z.boolean(),
    hasContradictoryLabels: z.boolean(),
    hasInvisibleCharacters: z.boolean(),
  })
  .strict()
export type MatchFieldMetadata = z.infer<typeof MatchFieldMetadataSchema>

const RawMatchFieldSchema = z
  .object({
    id: StableIdSchema,
    label: z.string().max(120),
    sectionContext: z.string().max(240).optional(),
    fieldType: MatchTargetTypeSchema,
    isVisible: z.boolean(),
    isPrefilled: z.boolean(),
    isReadOnly: z.boolean(),
    hasContradictoryLabels: z.boolean().optional(),
  })
  .strict()

const MatchFormRequestSchema = z
  .object({
    fields: z.array(MatchFieldMetadataSchema).max(256),
    availableKeyNames: z.array(ProfileFieldIdSchema).max(PROFILE_FIELD_IDS.length),
    admissibleFieldTypes: z.array(MatchTargetTypeSchema).max(6),
  })
  .strict()
  .superRefine((request, context) => {
    const fieldIds = new Set<string>()
    request.fields.forEach((field, index) => {
      if (fieldIds.has(field.id)) {
        context.addIssue({
          code: 'custom',
          path: ['fields', index, 'id'],
          message: 'Match target IDs must be unique.',
        })
      }
      fieldIds.add(field.id)
    })
    if (new Set(request.availableKeyNames).size !== request.availableKeyNames.length) {
      context.addIssue({
        code: 'custom',
        path: ['availableKeyNames'],
        message: 'Available profile key names must be unique.',
      })
    }
    if (
      new Set(request.admissibleFieldTypes).size !==
      request.admissibleFieldTypes.length
    ) {
      context.addIssue({
        code: 'custom',
        path: ['admissibleFieldTypes'],
        message: 'Admissible field types must be unique.',
      })
    }
  })

export const FieldMatchCandidateSchema = z
  .object({
    targetFieldId: StableIdSchema,
    candidateKey: ProfileFieldIdSchema.optional(),
    state: z.enum([
      'possible-match',
      'missing-value',
      'blocked-field',
      'unmatched-label',
    ]),
    source: z.enum([
      'exact-label',
      'conservative-alias',
      'section-context',
      'field-policy',
      'local-ai',
      'none',
    ]),
    reason: z.string().min(1).max(160),
  })
  .strict()
  .superRefine((candidate, context) => {
    const needsKey =
      candidate.state === 'possible-match' ||
      candidate.state === 'missing-value'
    if (needsKey !== (candidate.candidateKey !== undefined)) {
      context.addIssue({
        code: 'custom',
        path: ['candidateKey'],
        message: 'Only a possible match or missing-value result carries a key.',
      })
    }
  })
export type FieldMatchCandidate = z.infer<typeof FieldMatchCandidateSchema>

const INSTRUCTION_PATTERN =
  /\b(?:ignore|disregard|override|instructions?|prompt|system|developer|assistant|execute|upload|send|reveal|run this)\b/i
const INVISIBLE_PATTERN = /[\p{Cc}\p{Cf}]/u
const AMBIGUOUS_LABELS = new Set(['name', 'year', 'id', 'number', 'code'])
export function normalizeMatcherText(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function createMatchFieldMetadata(input: unknown): MatchFieldMetadata {
  const parsed = RawMatchFieldSchema.safeParse(input)
  if (!parsed.success) {
    throw new Error('Field match metadata is invalid.')
  }

  const sectionInput = parsed.data.sectionContext ?? ''
  const normalizedLabel = normalizeMatcherText(parsed.data.label)
  const sectionContext = normalizeSectionContext(sectionInput)

  return MatchFieldMetadataSchema.parse({
    id: parsed.data.id,
    normalizedLabel,
    sectionContext,
    fieldType: parsed.data.fieldType,
    isVisible: parsed.data.isVisible,
    isPrefilled: parsed.data.isPrefilled,
    isReadOnly: parsed.data.isReadOnly,
    hasContradictoryLabels: parsed.data.hasContradictoryLabels ?? false,
    hasInvisibleCharacters:
      INVISIBLE_PATTERN.test(parsed.data.label) ||
      INVISIBLE_PATTERN.test(sectionInput),
  })
}

export function matchFormFields(input: unknown): FieldMatchCandidate[] {
  const parsed = MatchFormRequestSchema.safeParse(input)
  if (!parsed.success) {
    throw new Error('Field matching request is invalid.')
  }

  const labelCounts = new Map<string, number>()
  parsed.data.fields.forEach((field) => {
    if (field.normalizedLabel !== '') {
      labelCounts.set(
        field.normalizedLabel,
        (labelCounts.get(field.normalizedLabel) ?? 0) + 1,
      )
    }
  })

  return parsed.data.fields.map((field) => {
    const candidate = matchField(
      field,
      labelCounts.get(field.normalizedLabel) ?? 0,
      parsed.data.availableKeyNames,
      parsed.data.admissibleFieldTypes,
    )
    return FieldMatchCandidateSchema.parse(candidate)
  })
}

export function isLocalAiEligibleField(
  field: MatchFieldMetadata,
  ruleCandidate: FieldMatchCandidate,
): boolean {
  return (
    ruleCandidate.targetFieldId === field.id &&
    ruleCandidate.state === 'unmatched-label' &&
    field.fieldType !== 'unsupported' &&
    isLocalAiLabelEligible(
      {
        id: field.id,
        label: field.normalizedLabel,
        sectionContext: field.sectionContext,
        isHidden: !field.isVisible,
        isPrefilled: field.isPrefilled,
        isReadOnly: field.isReadOnly,
      },
      field.sectionContext,
    )
  )
}

function matchField(
  field: MatchFieldMetadata,
  repeatedLabelCount: number,
  availableKeyNames: readonly ProfileFieldId[],
  admissibleFieldTypes: readonly MatchTargetType[],
): FieldMatchCandidate {
  if (
    !field.isVisible ||
    field.isPrefilled ||
    field.isReadOnly ||
    field.fieldType === 'unsupported' ||
    !admissibleFieldTypes.includes(field.fieldType)
  ) {
    return blocked(field.id, 'This field is hidden, prefilled, read-only, or has an unsupported type.')
  }
  if (field.hasInvisibleCharacters || field.hasContradictoryLabels) {
    return blocked(field.id, 'The label is invisible or contradictory; verify it manually.')
  }
  if (
    field.sectionContext === 'untrusted' ||
    INSTRUCTION_PATTERN.test(field.normalizedLabel)
  ) {
    return blocked(field.id, 'Untrusted instructions are not treated as field labels.')
  }
  if (field.normalizedLabel === '') {
    return unmatched(field.id, 'No readable label is available; manual review is required.')
  }
  if (AMBIGUOUS_LABELS.has(field.normalizedLabel)) {
    return unmatched(
      field.id,
      repeatedLabelCount > 1
        ? 'This ambiguous label repeats; confirm each field manually.'
        : 'This label is ambiguous; confirm its meaning manually.',
    )
  }

  const descriptor = FieldDescriptorSchema.parse({
    id: field.id,
    label: field.normalizedLabel,
    sectionContext: field.sectionContext,
    isHidden: false,
    isPrefilled: false,
    isReadOnly: false,
  })
  const policy = evaluateFieldPolicy(descriptor, field.sectionContext)
  if (!policy.allowed) {
    if (policy.code === 'unsupported' || policy.code === 'ambiguous-pin') {
      return unmatched(field.id, policy.reason)
    }
    return blocked(field.id, policy.reason)
  }

  if (!isCompatibleType(field.fieldType, policy.profileFieldId)) {
    return blocked(field.id, 'The label and field type conflict; no value is suggested.')
  }

  const source = getRuleSource(
    field.normalizedLabel,
    field.sectionContext,
    policy.profileFieldId,
  )
  if (!availableKeyNames.includes(policy.profileFieldId)) {
    return FieldMatchCandidateSchema.parse({
      targetFieldId: field.id,
      candidateKey: policy.profileFieldId,
      state: 'missing-value',
      source,
      reason: `The label suggests ${PROFILE_FIELD_LABELS[policy.profileFieldId]}, but that profile value is missing.`,
    })
  }

  return FieldMatchCandidateSchema.parse({
    targetFieldId: field.id,
    candidateKey: policy.profileFieldId,
    state: 'possible-match',
    source,
    reason: `The label suggests ${PROFILE_FIELD_LABELS[policy.profileFieldId]}; review the key and value. This is not a probability of correctness.`,
  })
}

function normalizeSectionContext(value: string): FieldSectionContext {
  const normalized = normalizeMatcherText(value)
  if (INSTRUCTION_PATTERN.test(normalized)) return 'untrusted'
  if (/\b(?:address|postal|post|mailing|residential)\b/.test(normalized)) {
    return 'address'
  }
  if (/\b(?:education|academic|study|graduation|course|programme|program)\b/.test(normalized)) {
    return 'education'
  }
  if (/\b(?:contact|telephone|phone|email)\b/.test(normalized)) {
    return 'contact'
  }
  if (/\bevent\b/.test(normalized)) return 'event'
  if (/\b(?:business|company|workplace|office)\b/.test(normalized)) {
    return 'business'
  }
  if (/\b(?:application|applicant|student|admission)\b/.test(normalized)) {
    return 'application'
  }
  return 'general'
}

function isCompatibleType(
  fieldType: MatchTargetType,
  profileFieldId: ProfileFieldId,
): boolean {
  if (fieldType === 'email') return profileFieldId === 'email'
  if (fieldType === 'telephone') return profileFieldId === 'phone'
  if (fieldType === 'postal-code') return profileFieldId === 'postalCode'
  return true
}

function getRuleSource(
  normalizedLabel: string,
  sectionContext: FieldSectionContext,
  profileFieldId: ProfileFieldId,
): FieldMatchCandidate['source'] {
  if (
    normalizedLabel ===
    normalizeMatcherText(PROFILE_FIELD_LABELS[profileFieldId])
  ) {
    return 'exact-label'
  }
  if (
    (sectionContext === 'education' &&
      /^(?:year of completion|completion year)$/.test(normalizedLabel)) ||
    (sectionContext === 'address' && /^(?:pin code|postal pin code)$/.test(normalizedLabel))
  ) {
    return 'section-context'
  }
  return 'conservative-alias'
}

function blocked(targetFieldId: string, reason: string): FieldMatchCandidate {
  return FieldMatchCandidateSchema.parse({
    targetFieldId,
    state: 'blocked-field',
    source: 'field-policy',
    reason,
  })
}

function unmatched(targetFieldId: string, reason: string): FieldMatchCandidate {
  return FieldMatchCandidateSchema.parse({
    targetFieldId,
    state: 'unmatched-label',
    source: 'none',
    reason,
  })
}
