import {
  CandidateSchema,
  DocumentSessionSchema,
  FieldDescriptorSchema,
  ProfileSchema,
  ModelFieldInputSchema,
  MatchPolicySourceSchema,
  PROFILE_FIELD_LABELS,
  ProfileFieldIdSchema,
  type FieldDescriptor,
  type FieldSectionContext,
  type ModelFieldInput,
  type ProfileFieldId,
  type MatchPolicySource,
} from '../domain/schema'
import { isCurrentAsyncResult } from './revision-policy'

export type FieldPolicyResult =
  | { allowed: true; profileFieldId: ProfileFieldId }
  | { allowed: false; code: PolicyBlockCode; reason: string }

export type PolicyBlockCode =
  | 'invalid-input'
  | 'hidden'
  | 'prefilled'
  | 'read-only'
  | 'prohibited'
  | 'ambiguous-pin'
  | 'unsupported'
  | 'stale-result'
  | 'unknown-target'
  | 'mapping-mismatch'

export type ModelInputResult =
  | { allowed: true; input: ModelFieldInput }
  | { allowed: false; code: PolicyBlockCode; reason: string }

export type ProfileValueResolution =
  | {
      state: 'available'
      profileFieldId: ProfileFieldId
      value: string
    }
  | {
      state: 'missing-value'
      profileFieldId: ProfileFieldId
      reason: string
    }
  | {
      state: 'blocked-field'
      reason: string
    }

const prohibitedLabelRules: ReadonlyArray<{
  pattern: RegExp
  reason: string
}> = [
  {
    pattern:
      /\b(?:password|passphrase|passcode|credentials?|secret|username|login credential|authentication token|auth token)\b/i,
    reason: 'Credentials and authentication secrets are not supported.',
  },
  {
    pattern:
      /\b(?:otp|one[ -]?time (?:password|code|pin)|verification code|security code|two factor|2fa|mfa)\b/i,
    reason: 'One-time and authentication codes are not supported.',
  },
  {
    pattern:
      /\b(?:atm|upi|card|transaction|security|login|authentication|payment) pin\b|\bpin (?:for|to) (?:login|payment|authentication)\b/i,
    reason: 'Authentication PINs are not supported.',
  },
  {
    pattern:
      /\b(?:bank|account|routing|sort code|ifsc|upi|payment|credit card|debit card|card number|cvv|cvc|iban|swift|bic|atm)\b/i,
    reason: 'Financial and payment fields are not supported.',
  },
  {
    pattern:
      /\b(?:aadhaar|aadhar|pan|passport|social security|social insurance|national insurance|ssn|national id|national identity|government id|voter id|driver(?:s)? (?:license|licence)|tax id|taxpayer (?:id|number)|tax identification number|identity(?: number)?|identifier|identification number|id number|id no|(?:student|application|registration|institution|membership|customer) (?:id|number|no))\b/i,
    reason: 'Identity and other identifier fields are not supported.',
  },
  {
    pattern:
      /\b(?:health|medical|diagnosis|disability|medication|blood group|blood type|allergy|treatment|physician)\b/i,
    reason: 'Health and medical fields are not supported.',
  },
  {
    pattern: /\b(?:date of birth|birth date|dob|age|gender)\b/i,
    reason: 'Age, birth-date, and gender fields are not supported.',
  },
  {
    pattern:
      /\b(?:signature|sign here|signed by|declaration|consent|attestation|attest|certification|certify|i agree|terms and conditions|legal approval|authorization)\b/i,
    reason: 'Signatures, declarations, consent, and certification are not supported.',
  },
  {
    pattern:
      /\b(?:guardian|emergency contact|family member|parent|father|mother|spouse|partner|next of kin|relationship)\b/i,
    reason: 'Guardian, relationship, and emergency-contact fields stay blank.',
  },
]

export function evaluateFieldPolicy(
  field: FieldDescriptor,
  sectionContext: FieldSectionContext = field.sectionContext ?? 'general',
): FieldPolicyResult {
  if (field.isHidden) {
    return blocked('hidden', 'Hidden fields are not supported.')
  }
  if (field.isPrefilled) {
    return blocked('prefilled', 'Prefilled fields are not supported.')
  }
  if (field.isReadOnly) {
    return blocked('read-only', 'Read-only fields are not supported.')
  }

  const label = normalizeLabel(field.label)
  for (const rule of prohibitedLabelRules) {
    if (rule.pattern.test(label)) {
      return blocked('prohibited', rule.reason)
    }
  }

  if (
    /\bpin(?: code)?\b/i.test(label) &&
    !hasPostalContext(label, sectionContext)
  ) {
    return blocked(
      'ambiguous-pin',
      'PIN is ambiguous; only a clearly labelled postal PIN code is supported.',
    )
  }

  const profileFieldId = supportedFieldForLabel(label, sectionContext)
  if (profileFieldId === undefined) {
    return blocked(
      'unsupported',
      'This field is not in the supported ordinary-administration allowlist.',
    )
  }

  return { allowed: true, profileFieldId }
}

export function evaluateUntrustedField(
  fieldInput: unknown,
): FieldPolicyResult {
  const parsedField = FieldDescriptorSchema.safeParse(fieldInput)
  if (!parsedField.success) {
    return blocked('invalid-input', 'The field descriptor is invalid.')
  }

  return evaluateFieldPolicy(parsedField.data)
}

export function prepareDocumentModelInput(
  fieldInput: unknown,
): ModelInputResult {
  const parsedField = FieldDescriptorSchema.safeParse(fieldInput)
  if (!parsedField.success) {
    return blocked('invalid-input', 'The field descriptor is invalid.')
  }

  const policy = evaluateFieldPolicy(parsedField.data)
  if (!policy.allowed) {
    return policy
  }

  const parsedInput = ModelFieldInputSchema.safeParse({
    id: parsedField.data.id,
    kind: 'document',
    label: parsedField.data.label,
  })
  if (!parsedInput.success) {
    return blocked('invalid-input', 'The model field input is invalid.')
  }

  return { allowed: true, input: parsedInput.data }
}

export function prepareProfileModelInput(
  fieldIdInput: unknown,
): ModelInputResult {
  const parsedFieldId = ProfileFieldIdSchema.safeParse(fieldIdInput)
  if (!parsedFieldId.success) {
    return blocked('invalid-input', 'The profile field ID is invalid.')
  }

  const parsedInput = ModelFieldInputSchema.safeParse({
    id: parsedFieldId.data,
    kind: 'profile',
    label: PROFILE_FIELD_LABELS[parsedFieldId.data],
  })
  if (!parsedInput.success) {
    return blocked('invalid-input', 'The model field input is invalid.')
  }

  return { allowed: true, input: parsedInput.data }
}

export function validateCandidate(
  sessionInput: unknown,
  candidateInput: unknown,
): FieldPolicyResult {
  const parsedSession = DocumentSessionSchema.safeParse(sessionInput)
  const parsedCandidate = CandidateSchema.safeParse(candidateInput)
  if (!parsedSession.success || !parsedCandidate.success) {
    return blocked('invalid-input', 'The matching result is invalid.')
  }

  const { data: session } = parsedSession
  const { data: candidate } = parsedCandidate
  if (!isCurrentAsyncResult(session, candidate.stamp)) {
    return blocked(
      'stale-result',
      'This suggestion is out of date. Run matching again.',
    )
  }

  const targetField = session.fields.find(
    (field) => field.id === candidate.targetFieldId,
  )
  if (targetField === undefined) {
    return blocked('unknown-target', 'The suggested document field no longer exists.')
  }

  const policy =
    candidate.method === 'embedding'
      ? validateLocalAiMapping(
          targetField,
          candidate.sourceFieldId,
          targetField.sectionContext,
        )
      : evaluateFieldPolicy(targetField)
  if (!policy.allowed) {
    return policy
  }
  if (policy.profileFieldId !== candidate.sourceFieldId) {
    return blocked(
      'mapping-mismatch',
      'The suggestion does not match the supported field category.',
    )
  }

  return policy
}

export function validateManualMapping(
  fieldInput: unknown,
  profileFieldIdInput: unknown,
  sectionContext?: FieldSectionContext,
): FieldPolicyResult {
  const parsedField = FieldDescriptorSchema.safeParse(fieldInput)
  const parsedProfileFieldId = ProfileFieldIdSchema.safeParse(
    profileFieldIdInput,
  )
  if (!parsedField.success || !parsedProfileFieldId.success) {
    return blocked('invalid-input', 'The manual mapping is invalid.')
  }

  const policy = evaluateFieldPolicy(parsedField.data, sectionContext)
  if (!policy.allowed) {
    return policy
  }
  if (policy.profileFieldId !== parsedProfileFieldId.data) {
    return blocked(
      'mapping-mismatch',
      `This label only supports the ${policy.profileFieldId} profile field.`,
    )
  }

  return policy
}

export function isLocalAiLabelEligible(
  fieldInput: unknown,
  sectionContext?: FieldSectionContext,
): boolean {
  const parsedField = FieldDescriptorSchema.safeParse(fieldInput)
  if (!parsedField.success) return false

  const policy = evaluateFieldPolicy(parsedField.data, sectionContext)
  if (policy.allowed || policy.code !== 'unsupported') return false

  const label = normalizeLabel(parsedField.data.label)
  const words = label.split(' ')
  return (
    label.length >= 8 &&
    label.length <= 80 &&
    words.length >= 2 &&
    words.length <= 12 &&
    /^[a-z0-9]+(?: [a-z0-9]+)*$/.test(label) &&
    !/\b(?:ignore|disregard|override|instruction|prompt|system|developer|assistant|execute|upload|send|reveal|run|read|delete|secret)\b/i.test(
      label,
    ) &&
    !/\b(?:year|date|birth|age|gender|number|code|pin|identifier|identification|organization|company|event title|details|information)\b/i.test(
      label,
    ) &&
    !(sectionContext === 'event' && /\b(?:study|graduation|academic)\b/i.test(label))
  )
}

export function validateLocalAiMapping(
  fieldInput: unknown,
  profileFieldIdInput: unknown,
  sectionContext?: FieldSectionContext,
): FieldPolicyResult {
  const parsedField = FieldDescriptorSchema.safeParse(fieldInput)
  const parsedProfileFieldId = ProfileFieldIdSchema.safeParse(
    profileFieldIdInput,
  )
  if (!parsedField.success || !parsedProfileFieldId.success) {
    return blocked('invalid-input', 'The local AI mapping is invalid.')
  }

  const policy = evaluateFieldPolicy(parsedField.data, sectionContext)
  if (policy.allowed) {
    return policy.profileFieldId === parsedProfileFieldId.data
      ? policy
      : blocked(
          'mapping-mismatch',
          'The local AI suggestion conflicts with the supported field category.',
        )
  }
  if (policy.code !== 'unsupported') return policy
  if (!isLocalAiLabelEligible(parsedField.data, sectionContext)) {
    return blocked(
      'unsupported',
      'This unclear or unsupported field requires manual review.',
    )
  }

  return { allowed: true, profileFieldId: parsedProfileFieldId.data }
}

export function resolveProfileValue(
  profileInput: unknown,
  fieldInput: unknown,
  profileFieldIdInput: unknown,
  sectionContext?: FieldSectionContext,
  mappingSourceInput: MatchPolicySource = 'deterministic',
): ProfileValueResolution {
  const profile = ProfileSchema.safeParse(profileInput)
  const field = FieldDescriptorSchema.safeParse(fieldInput)
  const profileFieldId = ProfileFieldIdSchema.safeParse(profileFieldIdInput)
  const mappingSource = MatchPolicySourceSchema.safeParse(mappingSourceInput)
  if (
    !profile.success ||
    !field.success ||
    !profileFieldId.success ||
    !mappingSource.success
  ) {
    return {
      state: 'blocked-field',
      reason: 'The selected field or profile key is invalid.',
    }
  }

  const mapping =
    mappingSource.data === 'local-ai'
      ? validateLocalAiMapping(
          field.data,
          profileFieldId.data,
          sectionContext,
        )
      : validateManualMapping(field.data, profileFieldId.data, sectionContext)
  if (!mapping.allowed) {
    return { state: 'blocked-field', reason: mapping.reason }
  }

  const value = profile.data.values[mapping.profileFieldId]
  if (value === undefined) {
    return {
      state: 'missing-value',
      profileFieldId: mapping.profileFieldId,
      reason: `No ${PROFILE_FIELD_LABELS[mapping.profileFieldId]} value is available in this profile.`,
    }
  }

  return {
    state: 'available',
    profileFieldId: mapping.profileFieldId,
    value,
  }
}

function supportedFieldForLabel(
  label: string,
  sectionContext: FieldSectionContext,
): ProfileFieldId | undefined {
  if (
    /^(?:expected graduation year|expected year of graduation|anticipated graduation year|graduation year expected)$/.test(
      label,
    )
  ) {
    return 'expectedGraduationYear'
  }
  if (
    sectionContext === 'education' &&
    /^(?:year of completion|completion year)$/.test(label)
  ) {
    return 'expectedGraduationYear'
  }
  if (
    /^(?:full name|applicant name|student name|name)$/.test(label) ||
    (sectionContext === 'event' && /^(?:attendee name|attendee full name)$/.test(label))
  ) {
    return 'fullName'
  }
  if (/^(?:given name|first name)$/.test(label)) {
    return 'givenName'
  }
  if (/^(?:family name|last name|surname)$/.test(label)) {
    return 'familyName'
  }
  if (/^(?:e mail|e mail address|email|email address|contact email)$/.test(label)) {
    return 'email'
  }
  if (/^(?:phone|phone number|telephone|telephone number|mobile|mobile no|mobile number)$/.test(label)) {
    return 'phone'
  }
  if (/^(?:address line 1|address line one|street address line 1)$/.test(label)) {
    return 'addressLine1'
  }
  if (/^(?:address line 2|address line two|street address line 2)$/.test(label)) {
    return 'addressLine2'
  }
  if (/^city$/.test(label)) {
    return 'city'
  }
  if (/^(?:state|region|state region|state or region|province)$/.test(label)) {
    return 'region'
  }
  if (
    /^(?:postal code|post code|postcode|zip|zip code|postal pin code|pin code postal|pin code|pincode)$/.test(
      label,
    )
  ) {
    return 'postalCode'
  }
  if (/^(?:country|country region|nation)$/.test(label)) {
    return 'country'
  }
  if (
    /^(?:institution|institution name|school|school name|college|college name|university|university name)$/.test(
      label,
    )
  ) {
    return 'institution'
  }
  if (
    /^(?:programme|program|programme of study|program of study|course of study)$/.test(
      label,
    )
  ) {
    return 'programme'
  }
  if (/^(?:study year|year of study|current year of study)$/.test(label)) {
    return 'studyYear'
  }

  return undefined
}

function hasPostalContext(
  label: string,
  sectionContext: FieldSectionContext,
): boolean {
  return (
    /\b(?:postal|post code|postcode|zip|pincode)\b/i.test(label) ||
    (sectionContext === 'address' && /\bpin(?: code)?\b/i.test(label))
  )
}

function normalizeLabel(label: string): string {
  return label
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function blocked(
  code: PolicyBlockCode,
  reason: string,
): { allowed: false; code: PolicyBlockCode; reason: string } {
  return { allowed: false, code, reason }
}
