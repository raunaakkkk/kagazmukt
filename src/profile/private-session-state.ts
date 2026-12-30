import {
  DocumentSessionSchema,
  PROFILE_FIELD_IDS,
  ProfileSchema,
  ProfileValuesSchema,
  type DocumentSession,
  type Profile,
  type ProfileFieldId,
} from '../domain/schema'
import { advanceSessionRevision } from '../policy/revision-policy'

export interface PrivateSessionState {
  profile: Profile
  document: DocumentSession
}

function createEmptySession(): PrivateSessionState {
  const revisions = {
    session: 0,
    source: 0,
    target: 0,
    value: 0,
    mapping: 0,
  }

  return {
    profile: ProfileSchema.parse({
      id: 'private-profile',
      revision: 0,
      values: {},
    }),
    document: DocumentSessionSchema.parse({
      id: 'private-workflow',
      revisions,
      fields: [],
      candidates: [],
      decisions: [],
    }),
  }
}

function getChangedFields(
  current: Profile['values'],
  next: Profile['values'],
): ProfileFieldId[] {
  return PROFILE_FIELD_IDS.filter(
    (fieldId) => current[fieldId] !== next[fieldId],
  )
}

export function updatePrivateProfile(
  current: PrivateSessionState,
  valuesInput: unknown,
): { session: PrivateSessionState; changedFields: ProfileFieldId[] } {
  const parsedValues = ProfileValuesSchema.safeParse(valuesInput)
  if (!parsedValues.success) {
    throw new Error('Profile values are invalid.')
  }
  const values = parsedValues.data
  const changedFields = getChangedFields(current.profile.values, values)
  if (changedFields.length === 0) {
    return { session: current, changedFields }
  }

  const parsedProfile = ProfileSchema.safeParse({
    ...current.profile,
    revision: current.profile.revision + 1,
    values,
  })
  if (!parsedProfile.success) {
    throw new Error('The private profile could not be updated.')
  }
  const document = advanceSessionRevision(current.document, 'value')
  return { session: { profile: parsedProfile.data, document }, changedFields }
}

export function clearPrivateSession(
  current: PrivateSessionState,
): PrivateSessionState {
  const invalidated = advanceSessionRevision(current.document, 'value')
  const parsedProfile = ProfileSchema.safeParse({
    ...current.profile,
    revision: current.profile.revision + 1,
    values: {},
  })
  if (!parsedProfile.success) {
    throw new Error('The private profile could not be cleared.')
  }
  return {
    profile: parsedProfile.data,
    document: DocumentSessionSchema.parse({
      ...invalidated,
      fields: [],
      candidates: [],
      decisions: [],
    }),
  }
}

export { createEmptySession }
