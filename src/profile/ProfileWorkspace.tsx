import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  MAX_PROFILE_VALUE_LENGTH,
  PROFILE_FIELD_IDS,
  PROFILE_FIELD_LABELS,
  ProfileSchema,
  ProfileValueSchema,
  type Profile,
  type ProfileFieldId,
} from '../domain/schema'
import './ProfileWorkspace.css'

type ProfileDraft = Record<ProfileFieldId, string>
type FieldErrors = Partial<Record<ProfileFieldId, string>>

interface ProfileWorkspaceProps {
  profile: Profile
  onSave: (values: unknown) => void
  onHidePrivateValues: () => void
  onDraftHasChanges: (hasChanges: boolean) => void
  onRequestClear: () => void
}

const PROFILE_GROUPS: {
  title: string
  description: string
  fields: readonly ProfileFieldId[]
}[] = [
  {
    title: 'Contact',
    description: 'Add only the contact details you choose to reuse.',
    fields: ['fullName', 'givenName', 'familyName', 'email', 'phone'],
  },
  {
    title: 'Address',
    description: 'Keep postal codes as text; formats differ by country.',
    fields: [
      'addressLine1',
      'addressLine2',
      'city',
      'region',
      'postalCode',
      'country',
    ],
  },
  {
    title: 'Education (optional)',
    description: 'These details are optional and are never inferred.',
    fields: [
      'institution',
      'programme',
      'studyYear',
      'expectedGraduationYear',
    ],
  },
]

function createDraft(profile: Profile): ProfileDraft {
  return Object.fromEntries(
    PROFILE_FIELD_IDS.map((fieldId) => [
      fieldId,
      profile.values[fieldId] ?? '',
    ]),
  ) as ProfileDraft
}

function getFieldError(fieldId: ProfileFieldId, value: string): string | undefined {
  if (value === '') {
    return undefined
  }

  const parsedValue = ProfileValueSchema.safeParse(value)
  if (!parsedValue.success) {
    return `Use no more than ${MAX_PROFILE_VALUE_LENGTH} characters.`
  }
  if (fieldId === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return 'Enter an email address in a format such as name@example.org.'
  }
  return undefined
}

function draftsMatchProfile(draft: ProfileDraft, profile: Profile): boolean {
  return PROFILE_FIELD_IDS.every(
    (fieldId) => draft[fieldId] === (profile.values[fieldId] ?? ''),
  )
}

function buildValues(draft: ProfileDraft): Partial<Record<ProfileFieldId, string>> {
  const values: Partial<Record<ProfileFieldId, string>> = {}
  PROFILE_FIELD_IDS.forEach((fieldId) => {
    if (draft[fieldId] !== '') {
      values[fieldId] = draft[fieldId]
    }
  })
  return values
}

function ProfileField({
  fieldId,
  value,
  error,
  onChange,
  onBlur,
}: {
  fieldId: ProfileFieldId
  value: string
  error: string | undefined
  onChange: (value: string) => void
  onBlur: () => void
}) {
  const label = PROFILE_FIELD_LABELS[fieldId]
  const fieldIdHtml = `profile-field-${fieldId}`
  const errorId = `${fieldIdHtml}-error`
  const type = fieldId === 'email' ? 'email' : 'text'

  return (
    <div className="profile-field">
      <label htmlFor={fieldIdHtml}>{label}</label>
      <input
        autoComplete="off"
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error !== undefined}
        id={fieldIdHtml}
        inputMode={fieldId === 'phone' ? 'tel' : undefined}
        maxLength={MAX_PROFILE_VALUE_LENGTH}
        onBlur={onBlur}
        onChange={(event) => onChange(event.currentTarget.value)}
        spellCheck={false}
        type={type}
        value={value}
      />
      {fieldId === 'phone' && (
        <p className="profile-field-hint">
          Enter the number as text, including any country code or leading zeroes.
          KagazMukt will not reformat it.
        </p>
      )}
      {fieldId === 'fullName' && (
        <p className="profile-field-hint">
          Enter the full name as written. Given and family names below are
          separate optional details; they are never derived from this value.
        </p>
      )}
      {error && (
        <p className="profile-field-error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  )
}

export default function ProfileWorkspace({
  profile,
  onSave,
  onHidePrivateValues,
  onDraftHasChanges,
  onRequestClear,
}: ProfileWorkspaceProps) {
  const [draft, setDraft] = useState<ProfileDraft>(() => createDraft(profile))
  const [touched, setTouched] = useState<Partial<Record<ProfileFieldId, boolean>>>({})
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const [saveMessage, setSaveMessage] = useState('')

  useEffect(() => {
    setDraft(createDraft(profile))
    setTouched({})
    setShowErrorSummary(false)
  }, [profile.revision])

  const allErrors = useMemo(() => {
    const errors: FieldErrors = {}
    PROFILE_FIELD_IDS.forEach((fieldId) => {
      const error = getFieldError(fieldId, draft[fieldId])
      if (error !== undefined) {
        errors[fieldId] = error
      }
    })
    return errors
  }, [draft])
  const dirty = !draftsMatchProfile(draft, profile)

  useEffect(() => {
    onDraftHasChanges(dirty)
  }, [dirty, onDraftHasChanges])

  const visibleErrors: FieldErrors = {}
  PROFILE_FIELD_IDS.forEach((fieldId) => {
    if (touched[fieldId] || showErrorSummary) {
      const error = allErrors[fieldId]
      if (error !== undefined) {
        visibleErrors[fieldId] = error
      }
    }
  })
  const invalidFields = PROFILE_FIELD_IDS.filter(
    (fieldId) => visibleErrors[fieldId] !== undefined,
  )

  function updateField(fieldId: ProfileFieldId, value: string) {
    setDraft((current) => ({ ...current, [fieldId]: value }))
    setTouched((current) => ({ ...current, [fieldId]: true }))
    setSaveMessage('')
  }

  function focusField(fieldId: ProfileFieldId) {
    document.getElementById(`profile-field-${fieldId}`)?.focus()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setShowErrorSummary(true)
    setTouched(
      Object.fromEntries(PROFILE_FIELD_IDS.map((fieldId) => [fieldId, true])),
    )
    const invalidFieldIds = PROFILE_FIELD_IDS.filter(
      (fieldId) => allErrors[fieldId] !== undefined,
    )
    if (invalidFieldIds.length > 0) {
      setSaveMessage('')
      const firstInvalidField = invalidFieldIds[0]
      if (firstInvalidField !== undefined) {
        focusField(firstInvalidField)
      }
      return
    }

    const values = buildValues(draft)
    const parsedProfile = ProfileSchema.safeParse({
      ...profile,
      values,
    })
    if (!parsedProfile.success) {
      setSaveMessage('Some details could not be saved. Check the highlighted fields.')
      return
    }

    if (!dirty) {
      setShowErrorSummary(false)
      setSaveMessage('No profile changes to save.')
      return
    }

    onSave(parsedProfile.data.values)
    setShowErrorSummary(false)
    setSaveMessage(
      'Profile saved in this tab’s memory. Profile revisions invalidate existing matches and approvals.',
    )
  }

  return (
    <section
      aria-labelledby="profile-title"
      className="profile-workspace"
      id="my-profile"
    >
      <div className="profile-heading">
        <div>
          <p className="eyebrow">YOUR PRIVATE WORKSPACE</p>
          <h2 id="profile-title">My profile</h2>
          <p className="profile-intro">
            Add only what you choose. This profile stays in this tab’s memory;
            it is not saved to browser storage or sent anywhere by this app.
          </p>
        </div>
        <div className="profile-heading-actions">
          <button
            className="profile-clear-button"
            onClick={onHidePrivateValues}
            type="button"
          >
            Hide private values
          </button>
          <button
            className="profile-clear-button"
            onClick={onRequestClear}
            type="button"
          >
            Clear session
          </button>
        </div>
      </div>

      <div className="profile-honesty-note" role="note">
        <strong>Browser privacy note</strong>
        <span>
          Autocomplete and spell-check are disabled on these fields where
          supported. Browser settings or extensions may still retain or suggest
          information. Avoid using this on a shared device.
        </span>
      </div>

      <form autoComplete="off" noValidate onSubmit={handleSubmit}>
        {showErrorSummary && invalidFields.length > 0 && (
          <div
            aria-labelledby="profile-error-title"
            className="profile-error-summary"
            role="alert"
          >
            <h3 id="profile-error-title">
              Check {invalidFields.length === 1 ? 'this detail' : 'these details'} before saving
            </h3>
            <ul>
              {invalidFields.map((fieldId) => (
                <li key={fieldId}>
                  <a
                    href={`#profile-field-${fieldId}`}
                    onClick={(event) => {
                      event.preventDefault()
                      focusField(fieldId)
                    }}
                  >
                    {PROFILE_FIELD_LABELS[fieldId]}: {visibleErrors[fieldId]}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {PROFILE_GROUPS.map((group) => (
          <fieldset className="profile-group" key={group.title}>
            <legend>{group.title}</legend>
            <p className="profile-group-description">{group.description}</p>
            <div className="profile-field-grid">
              {group.fields.map((fieldId) => (
                <ProfileField
                  error={visibleErrors[fieldId]}
                  fieldId={fieldId}
                  key={fieldId}
                  onBlur={() =>
                    setTouched((current) => ({ ...current, [fieldId]: true }))
                  }
                  onChange={(value) => updateField(fieldId, value)}
                  value={draft[fieldId]}
                />
              ))}
            </div>
          </fieldset>
        ))}

        <details className="profile-example">
          <summary>See a fictional postal address example</summary>
          <p>
            12 Lakeview Road, Pune, Maharashtra 411001, India. Here, 411001 is a
            fictional India postal code entered as text. Other countries use
            different postal-code formats; KagazMukt does not require six digits.
          </p>
        </details>

        <div className="profile-form-actions">
          <button className="profile-save-button" type="submit">
            Save profile
          </button>
          {dirty && <span className="profile-unsaved">Unsaved edits stay in this tab.</span>}
          {saveMessage && (
            <p aria-live="polite" className="profile-save-message" role="status">
              {saveMessage}
            </p>
          )}
        </div>
      </form>

      <section aria-labelledby="real-workflow-title" className="real-workflow-note">
        <p className="demo-section-kicker">PRIVATE WORKFLOW · NOT THE SAMPLE</p>
        <h3 id="real-workflow-title">Your form workspace</h3>
        <p>
          Your profile is separate from the fictional examples. No document is
          open yet, so there are no form fields or suggestions to review. Local
          PDF intake will be added in a later step.
        </p>
      </section>

    </section>
  )
}
