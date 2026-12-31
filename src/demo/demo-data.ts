import {
  FieldDescriptorSchema,
  ProfileSchema,
  type FieldDescriptor,
  type FieldSectionContext,
  type Profile,
} from '../domain/schema'
import type { MatchTargetType } from '../matching/field-matcher'

export type DemoFormId = 'student-workshop' | 'event-registration'

export interface DemoFieldFixture {
  field: FieldDescriptor
  sectionContext: FieldSectionContext
  fieldType: MatchTargetType
}

export interface DemoFormFixture {
  id: DemoFormId
  shortLabel: string
  title: string
  description: string
  profile: Profile
  fields: readonly DemoFieldFixture[]
}

function makeField(id: string, label: string): FieldDescriptor {
  return FieldDescriptorSchema.parse({
    id,
    label,
    isHidden: false,
    isPrefilled: false,
    isReadOnly: false,
  })
}

export const demoForms = {
  'student-workshop': {
    id: 'student-workshop',
    shortLabel: 'Student workshop',
    title: 'Student workshop registration',
    description:
      'A fictional registration form matched with conservative, local rules. Every candidate needs your review.',
    profile: ProfileSchema.parse({
      id: 'demo-student-profile',
      revision: 0,
      values: {
        fullName: 'Saanvi Iyer',
        email: 'saanvi.iyer@example.org',
        institution: 'Juniper Vale Institute',
      },
    }),
    fields: [
      {
        field: makeField('student-full-name', 'Full name'),
        sectionContext: 'application',
        fieldType: 'single-line-text',
      },
      {
        field: makeField('student-email', 'Email address'),
        sectionContext: 'contact',
        fieldType: 'email',
      },
      {
        field: makeField(
          'student-update-email',
          'Preferred e-mail for updates',
        ),
        sectionContext: 'contact',
        fieldType: 'single-line-text',
      },
      {
        field: makeField('student-institution', 'Institution'),
        sectionContext: 'education',
        fieldType: 'single-line-text',
      },
      {
        field: makeField('student-phone', 'Phone number'),
        sectionContext: 'contact',
        fieldType: 'telephone',
      },
      {
        field: makeField('student-year', 'Year'),
        sectionContext: 'education',
        fieldType: 'single-line-text',
      },
      {
        field: makeField('student-signature', 'Signature'),
        sectionContext: 'application',
        fieldType: 'unsupported',
      },
    ],
  },
  'event-registration': {
    id: 'event-registration',
    shortLabel: 'Event registration',
    title: 'Community event registration',
    description:
      'A separate fictional event form using the same local matching rules; its session remains isolated.',
    profile: ProfileSchema.parse({
      id: 'demo-event-profile',
      revision: 0,
      values: {
        fullName: 'Milo Chen',
        email: 'milo.chen@example.org',
        institution: 'Blue Kestrel Community Arts',
      },
    }),
    fields: [
      {
        field: makeField('event-full-name', 'Full name'),
        sectionContext: 'event',
        fieldType: 'single-line-text',
      },
      {
        field: makeField('event-email', 'Email address'),
        sectionContext: 'contact',
        fieldType: 'email',
      },
      {
        field: makeField('event-institution', 'Institution'),
        sectionContext: 'event',
        fieldType: 'single-line-text',
      },
      {
        field: makeField('event-phone', 'Phone number'),
        sectionContext: 'contact',
        fieldType: 'telephone',
      },
      {
        field: makeField('event-year', 'Year'),
        sectionContext: 'event',
        fieldType: 'single-line-text',
      },
      {
        field: makeField('event-signature', 'Signature'),
        sectionContext: 'event',
        fieldType: 'unsupported',
      },
    ],
  },
} satisfies Record<DemoFormId, DemoFormFixture>

export const demoFormOrder: readonly DemoFormId[] = [
  'student-workshop',
  'event-registration',
]
