import { describe, expect, it } from 'vitest'
import {
  DocumentSessionSchema,
  FieldDescriptorSchema,
  MAX_FIELD_LABEL_LENGTH,
  MAX_PROFILE_VALUE_LENGTH,
  ModelFieldInputSchema,
  ProfileSchema,
  ProfileValueSchema,
  ReviewDecisionSchema,
} from './schema'
import { makeFieldDescriptor, makeSession } from '../test-support/fixtures'

describe('domain schemas', () => {
  it('preserves supplied names, diacritics, internal spaces, and postal zeroes', () => {
    const profile = ProfileSchema.parse({
      id: 'profile-test',
      revision: 0,
      values: {
        fullName: 'Élodie  शर्मा',
        postalCode: '001204',
      },
    })

    expect(profile.values.fullName).toBe('Élodie  शर्मा')
    expect(profile.values.postalCode).toBe('001204')
    expect(profile.values.givenName).toBeUndefined()
    expect(profile.values.familyName).toBeUndefined()
  })

  it('bounds labels and values without coercing values to numbers', () => {
    expect(ProfileValueSchema.safeParse('0'.repeat(MAX_PROFILE_VALUE_LENGTH + 1)).success).toBe(
      false,
    )
    expect(
      FieldDescriptorSchema.safeParse({
        id: 'field-1',
        label: 'x'.repeat(MAX_FIELD_LABEL_LENGTH + 1),
        isHidden: false,
        isPrefilled: false,
        isReadOnly: false,
      }).success,
    ).toBe(false)
    expect(
      ProfileSchema.parse({
        id: 'profile-test',
        revision: 0,
        values: { phone: '00123 00456' },
      }).values.phone,
    ).toBe('00123 00456')
  })

  it('rejects personal values in field descriptors and model inputs', () => {
    expect(
      FieldDescriptorSchema.safeParse({
        id: 'field-name',
        label: 'Full name',
        isHidden: false,
        isPrefilled: false,
        isReadOnly: false,
        value: 'Synthetic Person',
      }).success,
    ).toBe(false)
    expect(
      ModelFieldInputSchema.safeParse({
        id: 'field-name',
        kind: 'document',
        label: 'Full name',
        value: 'Synthetic Person',
      }).success,
    ).toBe(false)
  })

  it('allows duplicate labels but requires distinct stable field IDs', () => {
    const duplicateLabels = makeSession([
      makeFieldDescriptor('field-1', 'Full name'),
      makeFieldDescriptor('field-2', 'Full name'),
    ])
    expect(duplicateLabels.fields.map((field) => field.id)).toEqual([
      'field-1',
      'field-2',
    ])

    const duplicateIds = DocumentSessionSchema.safeParse({
      id: 'session-test',
      revisions: {
        session: 0,
        source: 0,
        target: 0,
        value: 0,
        mapping: 0,
      },
      fields: [
        makeFieldDescriptor('field-1', 'Full name'),
        makeFieldDescriptor('field-1', 'Email'),
      ],
      candidates: [],
      decisions: [],
    })
    expect(duplicateIds.success).toBe(false)
  })

  it('requires an approved decision to carry a selected source and value', () => {
    const result = ReviewDecisionSchema.safeParse({
      targetFieldId: 'field-1',
      status: 'approved',
      revisions: {
        session: 0,
        source: 0,
        target: 0,
        value: 0,
        mapping: 0,
      },
    })

    expect(result.success).toBe(false)
  })

  it('requires a visible reason for a blocked decision', () => {
    const result = ReviewDecisionSchema.safeParse({
      targetFieldId: 'field-1',
      status: 'blocked',
      revisions: {
        session: 0,
        source: 0,
        target: 0,
        value: 0,
        mapping: 0,
      },
    })

    expect(result.success).toBe(false)
  })
})
