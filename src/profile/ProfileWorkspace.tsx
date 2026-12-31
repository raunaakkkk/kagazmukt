import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import {
  MAX_PROFILE_VALUE_LENGTH,
  PROFILE_FIELD_IDS,
  PROFILE_FIELD_LABELS,
  ProfileSchema,
  ProfileValueSchema,
  type Profile,
  type ProfileFieldId,
} from '../domain/schema'
import {
  MAX_ENCRYPTED_PROFILE_FILE_BYTES,
  MAX_PROFILE_PASSPHRASE_LENGTH,
  MIN_NEW_PROFILE_PASSPHRASE_LENGTH,
  type ProfileFileValues,
} from './profile-file'
import {
  startProfileCryptoOperation,
  type ActiveProfileCryptoOperation,
} from './profile-crypto'
import { ProfileFileError } from './profile-file'
import PdfWorkspace from '../pdf/PdfWorkspace'
import './ProfileWorkspace.css'

type ProfileDraft = Record<ProfileFieldId, string>
type FieldErrors = Partial<Record<ProfileFieldId, string>>

interface ProfileWorkspaceProps {
  profile: Profile
  onSave: (values: unknown) => void
  onHidePrivateValues: () => void
  onDraftHasChanges: (hasChanges: boolean) => void
  onDocumentWorkChange: (hasWork: boolean) => void
  onRequestClear: () => void
  onReplaceProfile: (values: unknown) => void
  onOpenPdfRequest: number
  sessionResetRevision: number
}

type ProfileFileDialog = 'save' | 'open' | 'preview' | null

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

function getProfileFileErrorMessage(error: unknown): string {
  if (!(error instanceof ProfileFileError)) {
    return 'The profile operation could not be completed. Your current profile was not changed.'
  }

  switch (error.code) {
    case 'file-too-large':
      return 'Choose an encrypted profile file no larger than 128 KB.'
    case 'unsupported-file':
      return 'This file format or encryption setting is not supported. Your current profile was not changed.'
    case 'unsupported-version':
      return 'This encrypted profile uses an unsupported version. Your current profile was not changed.'
    case 'decrypt-failed':
      return 'Could not decrypt this file. Check the passphrase and try again. Your current profile was not changed.'
    case 'invalid-profile':
      return 'The decrypted file is not a valid KagazMukt profile. Your current profile was not changed.'
    case 'operation-failed':
      return 'The profile operation could not be completed. Your current profile was not changed.'
  }
}

function maskValue(value: string): string {
  const firstCharacter = Array.from(value)[0] ?? ''
  return `${firstCharacter}••••`
}

function changedProfileFields(
  currentValues: Profile['values'],
  nextValues: ProfileFileValues,
): ProfileFieldId[] {
  return PROFILE_FIELD_IDS.filter(
    (fieldId) => currentValues[fieldId] !== nextValues[fieldId],
  )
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
  onDocumentWorkChange,
  onRequestClear,
  onReplaceProfile,
  onOpenPdfRequest,
  sessionResetRevision,
}: ProfileWorkspaceProps) {
  const [draft, setDraft] = useState<ProfileDraft>(() => createDraft(profile))
  const [touched, setTouched] = useState<Partial<Record<ProfileFieldId, boolean>>>({})
  const [showErrorSummary, setShowErrorSummary] = useState(false)
  const [saveMessage, setSaveMessage] = useState('')
  const [isPdfWorkspaceOpen, setIsPdfWorkspaceOpen] = useState(false)
  const [fileDialog, setFileDialog] = useState<ProfileFileDialog>(null)
  const [fileBusy, setFileBusy] = useState(false)
  const [fileError, setFileError] = useState('')
  const [fileNotice, setFileNotice] = useState('')
  const [hasSelectedFile, setHasSelectedFile] = useState(false)
  const [profilePreview, setProfilePreview] = useState<ProfileFileValues | null>(null)
  const passphraseRef = useRef<HTMLInputElement>(null)
  const confirmationRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dialogTitleRef = useRef<HTMLHeadingElement>(null)
  const dialogTriggerRef = useRef<HTMLButtonElement | null>(null)
  const activeOperationRef = useRef<ActiveProfileCryptoOperation | null>(null)
  const selectedFileBytesRef = useRef<ArrayBuffer | null>(null)
  const generationRef = useRef(0)
  const previousFileDialog = useRef(false)
  const lastPdfOpenRequest = useRef(onOpenPdfRequest)

  useEffect(() => {
    if (lastPdfOpenRequest.current === onOpenPdfRequest) return
    lastPdfOpenRequest.current = onOpenPdfRequest
    setIsPdfWorkspaceOpen(true)
  }, [onOpenPdfRequest])

  useEffect(() => {
    setDraft(createDraft(profile))
    setTouched({})
    setShowErrorSummary(false)
    generationRef.current += 1
    activeOperationRef.current?.cancel()
    activeOperationRef.current = null
    selectedFileBytesRef.current = null
    setHasSelectedFile(false)
    setProfilePreview(null)
    setFileError('')
    setFileBusy(false)
    setFileDialog(null)
    if (passphraseRef.current) passphraseRef.current.value = ''
    if (confirmationRef.current) confirmationRef.current.value = ''
    if (fileInputRef.current) fileInputRef.current.value = ''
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

  useEffect(() => {
    if (fileDialog !== null) {
      dialogTitleRef.current?.focus()
    } else if (previousFileDialog.current) {
      dialogTriggerRef.current?.focus()
    }
    previousFileDialog.current = fileDialog !== null
  }, [fileDialog])

  useEffect(
    () => () => {
      generationRef.current += 1
      activeOperationRef.current?.cancel()
      activeOperationRef.current = null
      selectedFileBytesRef.current = null
    },
    [],
  )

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

  function closeFileDialog() {
    generationRef.current += 1
    activeOperationRef.current?.cancel()
    activeOperationRef.current = null
    selectedFileBytesRef.current = null
    setHasSelectedFile(false)
    setProfilePreview(null)
    setFileError('')
    setFileBusy(false)
    setFileDialog(null)
    if (passphraseRef.current) passphraseRef.current.value = ''
    if (confirmationRef.current) confirmationRef.current.value = ''
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function openFileDialog(
    mode: 'save' | 'open',
    trigger: HTMLButtonElement,
  ) {
    dialogTriggerRef.current = trigger
    setFileError('')
    setFileNotice('')
    setProfilePreview(null)
    selectedFileBytesRef.current = null
    setHasSelectedFile(false)
    setFileDialog(mode)
  }

  function handleFileDialogKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && !fileBusy) {
      closeFileDialog()
      return
    }
    if (event.key !== 'Tab') return

    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex="0"]',
      ),
    )
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (
      first &&
      last &&
      ((event.shiftKey && document.activeElement === first) ||
        (!event.shiftKey && document.activeElement === last))
    ) {
      event.preventDefault()
      ;(event.shiftKey ? last : first).focus()
    }
  }

  async function handleFileSelection(file: File | undefined) {
    generationRef.current += 1
    const generation = generationRef.current
    selectedFileBytesRef.current = null
    setHasSelectedFile(false)
    setFileError('')
    if (!file) return
    if (file.size > MAX_ENCRYPTED_PROFILE_FILE_BYTES) {
      setFileError(getProfileFileErrorMessage(new ProfileFileError('file-too-large')))
      return
    }

    try {
      const bytes = await file.arrayBuffer()
      if (generation !== generationRef.current) return
      selectedFileBytesRef.current = bytes
      setHasSelectedFile(true)
    } catch {
      if (generation === generationRef.current) {
        setFileError(
          'The selected file could not be read. Your current profile was not changed.',
        )
      }
    }
  }

  function getPassphrase(): string | null {
    const value = passphraseRef.current?.value ?? ''
    if (passphraseRef.current) passphraseRef.current.value = ''
    return value.length > 0 && value.length <= MAX_PROFILE_PASSPHRASE_LENGTH
      ? value
      : null
  }

  function runCryptoOperation(
    request:
      | {
          type: 'encrypt'
          passphrase: string
          values: Profile['values']
        }
      | {
          type: 'decrypt'
          passphrase: string
          ciphertext: ArrayBuffer
        },
  ) {
    if (activeOperationRef.current !== null) return
    setFileError('')
    setFileBusy(true)

    let activeOperation: ActiveProfileCryptoOperation
    try {
      activeOperation = startProfileCryptoOperation(request)
    } catch {
      setFileBusy(false)
      setFileError(
        'A secure local worker is unavailable. Your current profile was not changed.',
      )
      return
    }
    activeOperationRef.current = activeOperation

    void completeCryptoOperation(activeOperation)
  }

  async function completeCryptoOperation(
    activeOperation: ActiveProfileCryptoOperation,
  ) {
    try {
      const result = await activeOperation.promise
      if (activeOperationRef.current !== activeOperation) return
      if (result.type === 'encrypted') {
        const blob = new Blob([result.ciphertext], {
          type: 'application/octet-stream',
        })
        const objectUrl = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = objectUrl
        link.download = 'profile.km.age'
        link.hidden = true
        try {
          document.body.append(link)
          link.click()
        } finally {
          link.remove()
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0)
        }
        setFileNotice(
          'Encrypted profile downloaded as profile.km.age. Keep the passphrase separately; it cannot be recovered here.',
        )
        closeFileDialog()
        return
      }

      selectedFileBytesRef.current = null
      setHasSelectedFile(false)
      setProfilePreview(result.values)
      setFileDialog('preview')
      setFileError('')
    } catch (error) {
      if (activeOperationRef.current === activeOperation) {
        setFileError(getProfileFileErrorMessage(error))
      }
    } finally {
      if (activeOperationRef.current === activeOperation) {
        activeOperationRef.current = null
        setFileBusy(false)
      }
    }
  }

  function beginSaveEncryptedProfile() {
    const passphrase = getPassphrase()
    const confirmation = confirmationRef.current?.value ?? ''
    if (confirmationRef.current) confirmationRef.current.value = ''
    if (
      passphrase === null ||
      passphrase.length < MIN_NEW_PROFILE_PASSPHRASE_LENGTH ||
      passphrase.trim().length === 0
    ) {
      setFileError(
        `Use a passphrase between ${MIN_NEW_PROFILE_PASSPHRASE_LENGTH} and ${MAX_PROFILE_PASSPHRASE_LENGTH} characters.`,
      )
      return
    }
    if (passphrase !== confirmation) {
      setFileError('The passphrases do not match. Your profile was not changed.')
      return
    }
    void runCryptoOperation({
      type: 'encrypt',
      passphrase,
      values: profile.values,
    })
  }

  function beginOpenEncryptedProfile() {
    const passphrase = getPassphrase()
    const ciphertext = selectedFileBytesRef.current
    if (passphrase === null) {
      setFileError('Enter the passphrase for this encrypted profile.')
      return
    }
    if (ciphertext === null) {
      setFileError('Choose an encrypted profile file first.')
      return
    }
    selectedFileBytesRef.current = null
    setHasSelectedFile(false)
    void runCryptoOperation({ type: 'decrypt', passphrase, ciphertext })
  }

  function replaceProfileFromFile() {
    if (profilePreview === null) return
    onReplaceProfile(profilePreview)
    setFileNotice(
      'Profile replaced in this tab’s memory. Existing matches and approvals were invalidated.',
    )
    closeFileDialog()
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
            Add only what you choose. This profile stays in this tab’s memory
            unless you explicitly save an encrypted profile file. KagazMukt
            does not send profile values anywhere.
          </p>
        </div>
        <div className="profile-heading-actions">
          <button
            aria-describedby={dirty ? 'profile-file-save-hint' : undefined}
            className="profile-clear-button"
            disabled={dirty}
            onClick={(event) => openFileDialog('save', event.currentTarget)}
            type="button"
          >
            Save encrypted profile
          </button>
          <button
            className="profile-clear-button"
            onClick={(event) => openFileDialog('open', event.currentTarget)}
            type="button"
          >
            Open encrypted profile
          </button>
          <button
            className="profile-save-button"
            onClick={() => setIsPdfWorkspaceOpen(true)}
            type="button"
          >
            Open blank PDF
          </button>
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
      {fileNotice && (
        <p aria-live="polite" className="profile-file-notice" role="status">
          {fileNotice}
        </p>
      )}

      <div hidden={isPdfWorkspaceOpen}>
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
          {dirty && (
            <span className="profile-unsaved" id="profile-file-save-hint">
              Unsaved edits stay in this tab. Save the profile before creating
              an encrypted copy.
            </span>
          )}
          {saveMessage && (
            <p aria-live="polite" className="profile-save-message" role="status">
              {saveMessage}
            </p>
          )}
        </div>
        </form>

        <section
          aria-labelledby="real-workflow-title"
          className="real-workflow-note"
        >
          <p className="demo-section-kicker">PRIVATE WORKFLOW · NOT THE SAMPLE</p>
          <h3 id="real-workflow-title">Your form workspace</h3>
          <p>
            Your profile is separate from the fictional examples. Open a blank
            PDF to see a local preview and inspect rule-based candidate keys.
            Choose a candidate before its profile value is shown; every value
            still needs explicit review before any later export.
          </p>
        </section>
      </div>

      <div hidden={!isPdfWorkspaceOpen}>
        <PdfWorkspace
          isVisible={isPdfWorkspaceOpen}
          profile={profile}
          onClose={() => setIsPdfWorkspaceOpen(false)}
          onDocumentWorkChange={onDocumentWorkChange}
          sessionResetRevision={sessionResetRevision}
        />
      </div>

      {fileDialog !== null && (
        <div className="profile-file-backdrop">
          <section
            aria-labelledby="profile-file-dialog-title"
            aria-modal="true"
            className="profile-file-dialog"
            onKeyDown={handleFileDialogKeyDown}
            role="dialog"
          >
            <h2
              id="profile-file-dialog-title"
              ref={dialogTitleRef}
              tabIndex={0}
            >
              {fileDialog === 'save' && 'Save an encrypted profile'}
              {fileDialog === 'open' && 'Open an encrypted profile'}
              {fileDialog === 'preview' && 'Review profile changes'}
            </h2>
            {fileDialog === 'save' && (
              <>
                <p>
                  Only the profile fields you entered will be included. Forms,
                  documents, suggestions, filenames, and review history are
                  excluded. The file is encrypted on this device. A lost
                  passphrase cannot be recovered here.
                </p>
                <p>
                  Use a long, unique passphrase of at least{' '}
                  {MIN_NEW_PROFILE_PASSPHRASE_LENGTH} characters. You can paste
                  it or use a password manager; do not reuse an account password.
                </p>
                <label className="profile-file-label" htmlFor="profile-save-passphrase">
                  Passphrase
                </label>
                <input
                  autoComplete="new-password"
                  className="profile-file-input"
                  id="profile-save-passphrase"
                  maxLength={MAX_PROFILE_PASSPHRASE_LENGTH}
                  ref={passphraseRef}
                  spellCheck={false}
                  type="password"
                />
                <label
                  className="profile-file-label"
                  htmlFor="profile-save-confirmation"
                >
                  Confirm passphrase
                </label>
                <input
                  autoComplete="new-password"
                  className="profile-file-input"
                  id="profile-save-confirmation"
                  maxLength={MAX_PROFILE_PASSPHRASE_LENGTH}
                  ref={confirmationRef}
                  spellCheck={false}
                  type="password"
                />
                <p className="profile-file-caveat">
                  The passphrase is used only for this operation. Closing this
                  prompt clears its input; browser memory cannot be guaranteed
                  to be securely erased.
                </p>
              </>
            )}
            {fileDialog === 'open' && (
              <>
                <p>
                  Choose a KagazMukt encrypted profile file (up to 128 KB), then
                  enter its passphrase. The current profile will not change
                  unless you review and confirm the replacement.
                </p>
                <label className="profile-file-label" htmlFor="profile-file-input">
                  Encrypted profile file
                </label>
                <input
                  accept=".age,application/octet-stream"
                  className="profile-file-input"
                  id="profile-file-input"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0]
                    event.currentTarget.value = ''
                    void handleFileSelection(file)
                  }}
                  ref={fileInputRef}
                  type="file"
                />
                {hasSelectedFile && (
                  <p className="profile-file-caveat">
                    Encrypted profile selected. Its filename is not retained.
                  </p>
                )}
                <label
                  className="profile-file-label"
                  htmlFor="profile-open-passphrase"
                >
                  Passphrase
                </label>
                <input
                  autoComplete="current-password"
                  className="profile-file-input"
                  id="profile-open-passphrase"
                  maxLength={MAX_PROFILE_PASSPHRASE_LENGTH}
                  ref={passphraseRef}
                  spellCheck={false}
                  type="password"
                />
                <p className="profile-file-caveat">
                  Passphrases are not sent or saved by KagazMukt. Browser
                  extensions and a compromised device can still observe them.
                </p>
              </>
            )}
            {fileDialog === 'preview' && profilePreview !== null && (
              <>
                <p>
                  Review these masked changes. Replacing the profile removes
                  fields that are not present in the file, discards unsaved
                  edits, and invalidates existing matches and approvals.
                </p>
                <ul className="profile-file-preview">
                  {changedProfileFields(profile.values, profilePreview).map(
                    (fieldId) => {
                      const nextValue = profilePreview[fieldId]
                      const label = PROFILE_FIELD_LABELS[fieldId]
                      return nextValue === undefined ? (
                        <li key={fieldId}>
                          <strong>{label}</strong>
                          <span>Will be cleared</span>
                        </li>
                      ) : (
                        <li key={fieldId}>
                          <strong>{label}</strong>
                          <span>New value: {maskValue(nextValue)}</span>
                        </li>
                      )
                    },
                  )}
                  {changedProfileFields(profile.values, profilePreview).length ===
                    0 && <li>No profile fields would change.</li>}
                </ul>
              </>
            )}
            {fileError && (
              <p aria-live="assertive" className="profile-file-error" role="alert">
                {fileError}
              </p>
            )}
            {fileBusy && (
              <p aria-live="polite" className="profile-file-caveat" role="status">
                Working locally in a separate worker…
              </p>
            )}
            <div className="profile-file-actions">
              {fileBusy ? (
                <button
                  className="profile-clear-button"
                  onClick={() => {
                    activeOperationRef.current?.cancel()
                    activeOperationRef.current = null
                    setFileBusy(false)
                    setFileError('')
                    setFileNotice('The local profile operation was cancelled.')
                    closeFileDialog()
                  }}
                  type="button"
                >
                  Cancel operation
                </button>
              ) : (
                <>
                  {fileDialog === 'save' && (
                    <button
                      className="profile-save-button"
                      onClick={beginSaveEncryptedProfile}
                      type="button"
                    >
                      Encrypt and download
                    </button>
                  )}
                  {fileDialog === 'open' && (
                    <button
                      className="profile-save-button"
                      disabled={!hasSelectedFile}
                      onClick={beginOpenEncryptedProfile}
                      type="button"
                    >
                      Decrypt and preview
                    </button>
                  )}
                  {fileDialog === 'preview' && (
                    <button
                      className="profile-save-button"
                      onClick={replaceProfileFromFile}
                      type="button"
                    >
                      Replace profile
                    </button>
                  )}
                  <button
                    className="profile-clear-button"
                    onClick={closeFileDialog}
                    type="button"
                  >
                    Cancel
                  </button>
                </>
              )}
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
