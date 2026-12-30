import {
  FieldDescriptorSchema,
  ProfileSchema,
  type FieldDescriptor,
  type Profile,
  type ProfileFieldId,
} from '../domain/schema'

export type DemoFormId = 'student-workshop' | 'event-registration'

export interface DemoFieldFixture {
  field: FieldDescriptor
  sourceFieldId?: ProfileFieldId
  explanation: string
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
      'A fictional registration form with example mappings for common details.',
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
        sourceFieldId: 'fullName',
        explanation:
          'Example mapping: the form asks for a full name, so it points to the supplied full-name field.',
      },
      {
        field: makeField('student-email', 'Email address'),
        sourceFieldId: 'email',
        explanation:
          'Example mapping: an email address is paired with the email field.',
      },
      {
        field: makeField('student-institution', 'Institution'),
        sourceFieldId: 'institution',
        explanation:
          'Example mapping: the institution label is paired with the institution field.',
      },
      {
        field: makeField('student-phone', 'Phone number'),
        sourceFieldId: 'phone',
        explanation:
          'No phone number is present in this fictional profile. Nothing is invented.',
      },
      {
        field: makeField('student-year', 'Year'),
        explanation:
          '“Year” could mean study year or expected graduation year. The label is unclear, so it stays blank.',
      },
      {
        field: makeField('student-signature', 'Signature'),
        explanation:
          'Signature fields are blocked and are never suggested for autofill.',
      },
    ],
  },
  'event-registration': {
    id: 'event-registration',
    shortLabel: 'Event registration',
    title: 'Community event registration',
    description:
      'A separate fictional admin example; its details never mix with the workshop sample.',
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
        sourceFieldId: 'fullName',
        explanation:
          'Example mapping: the form asks for a full name, so it points to the supplied full-name field.',
      },
      {
        field: makeField('event-email', 'Email address'),
        sourceFieldId: 'email',
        explanation:
          'Example mapping: an email address is paired with the email field.',
      },
      {
        field: makeField('event-institution', 'Institution'),
        sourceFieldId: 'institution',
        explanation:
          'Example mapping: the institution label is paired with the institution field.',
      },
      {
        field: makeField('event-phone', 'Phone number'),
        sourceFieldId: 'phone',
        explanation:
          'No phone number is present in this fictional profile. Nothing is invented.',
      },
      {
        field: makeField('event-year', 'Year'),
        explanation:
          '“Year” is unclear in this form, so no study or graduation year is suggested.',
      },
      {
        field: makeField('event-signature', 'Signature'),
        explanation:
          'Signature fields are blocked and are never suggested for autofill.',
      },
    ],
  },
} satisfies Record<DemoFormId, DemoFormFixture>

export const demoFormOrder: readonly DemoFormId[] = [
  'student-workshop',
  'event-registration',
]
