import {
  DocumentSessionSchema,
  FieldDescriptorSchema,
  ProfileSchema,
  type Candidate,
  type FieldDescriptor,
  type Profile,
  type ProfileFieldId,
  type ReviewDecision,
} from '../domain/schema'

type FieldFlags = Partial<
  Pick<FieldDescriptor, 'isHidden' | 'isPrefilled' | 'isReadOnly'>
>

export function makeFieldDescriptor(
  id: string,
  label: string,
  flags: FieldFlags = {},
): FieldDescriptor {
  return FieldDescriptorSchema.parse({
    id,
    label,
    isHidden: false,
    isPrefilled: false,
    isReadOnly: false,
    ...flags,
  })
}

export function makeProfile(
  values: Partial<Record<ProfileFieldId, string>> = {},
): Profile {
  return ProfileSchema.parse({
    id: 'profile-test',
    revision: 0,
    values,
  })
}

export function makeSession(
  fields: FieldDescriptor[],
  candidates: Candidate[] = [],
  decisions: ReviewDecision[] = [],
) {
  return DocumentSessionSchema.parse({
    id: 'session-test',
    revisions: {
      session: 0,
      source: 0,
      target: 0,
      value: 0,
      mapping: 0,
    },
    fields,
    candidates,
    decisions,
  })
}
