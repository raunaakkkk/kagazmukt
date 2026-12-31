import { useMemo, useState, type FormEvent } from 'react'
import {
  DocumentSessionSchema,
  MAX_PROFILE_VALUE_LENGTH,
  ReviewDecisionSchema,
  PROFILE_FIELD_IDS,
  PROFILE_FIELD_LABELS,
  type ReviewDecision,
} from '../domain/schema'
import { createReviewDecision } from '../policy/review-policy'
import {
  resolveProfileValue,
} from '../policy/field-policy'
import {
  createMatchFieldMetadata,
  isLocalAiEligibleField,
  type FieldMatchCandidate,
} from '../matching/field-matcher'
import { getLocalAiCandidate } from '../matching/local-embedding'
import { useLocalEmbedding } from '../matching/useLocalEmbedding'
import {
  demoForms,
  demoFormOrder,
  type DemoFieldFixture,
  type DemoFormId,
} from './demo-data'
import {
  createDemoSessions,
  type DemoSessionState,
} from './demo-state'
import './DemoWorkspace.css'

interface ReviewRowProps {
  fieldFixture: DemoFieldFixture
  match: FieldMatchCandidate
  selectedKey: ReviewDecision['sourceFieldId']
  resolvedValue: string | undefined
  decision: ReviewDecision
  editing: boolean
  editDraft: string
  onApprove: () => void
  onSelectKey: () => void
  onEdit: () => void
  onSkip: () => void
  onUndo: () => void
  onSave: (event: FormEvent<HTMLFormElement>) => void
  onCancel: () => void
  onDraftChange: (value: string) => void
}

function isApproved(decision: ReviewDecision): boolean {
  return (
    decision.status === 'approved' ||
    decision.status === 'edited-and-approved'
  )
}

function getDecision(session: DemoSessionState, targetFieldId: string) {
  const decision = session.document.decisions.find(
    (item) => item.targetFieldId === targetFieldId,
  )
  if (decision === undefined) {
    throw new Error(`Missing demo decision for ${targetFieldId}.`)
  }
  return decision
}

function getStatusLabel(decision: ReviewDecision): string {
  switch (decision.status) {
    case 'pending':
      return 'Needs review'
    case 'approved':
      return 'Approved'
    case 'edited-and-approved':
      return 'Edited and approved'
    case 'skipped':
      return 'Skipped'
    case 'blocked':
      return 'Blocked'
  }
}

function getProposedValue(
  match: FieldMatchCandidate,
  selectedKey: ReviewDecision['sourceFieldId'],
  resolvedValue: string | undefined,
  decision: ReviewDecision,
): string {
  if (isApproved(decision)) {
    return decision.value ?? ''
  }
  if (decision.status === 'skipped') {
    return 'Skipped; destination stays blank.'
  }
  if (decision.status === 'blocked') {
    return 'Not suggested; destination stays blank.'
  }
  if (selectedKey === undefined) {
    return match.candidateKey === undefined
      ? 'No key was suggested. Manual review is required.'
      : 'Select the candidate key to view its value.'
  }

  return resolvedValue ?? 'No value is available for the selected key.'
}

function getDecisionExplanation(
  decision: ReviewDecision,
): string {
  if (decision.reason !== undefined) {
    return decision.reason
  }
  if (decision.status === 'approved') {
    return 'Approved for this sample form only. The sample profile is unchanged.'
  }
  if (decision.status === 'edited-and-approved') {
    return 'Edited value applies to this sample form only. The sample profile is unchanged.'
  }
  return 'This field still needs your review.'
}

function getMatchStateLabel(match: FieldMatchCandidate): string {
  switch (match.state) {
    case 'possible-match':
      return 'Possible match'
    case 'missing-value':
      return 'Missing value'
    case 'blocked-field':
      return 'Blocked field'
    case 'unmatched-label':
      return 'Unmatched label · manual review'
  }
}

function replaceDecision(
  session: DemoSessionState,
  targetFieldId: string,
  nextDecision: ReviewDecision,
): DemoSessionState {
  if (
    !session.document.decisions.some(
      (item) => item.targetFieldId === targetFieldId,
    )
  ) {
    throw new Error(`Cannot update unknown demo field ${targetFieldId}.`)
  }

  return {
    ...session,
    document: DocumentSessionSchema.parse({
      ...session.document,
      decisions: session.document.decisions.map((decision) =>
        decision.targetFieldId === targetFieldId ? nextDecision : decision,
      ),
    }),
  }
}

function createBlockedDecision(
  targetFieldId: string,
  session: DemoSessionState,
  reason: string,
): ReviewDecision {
  return ReviewDecisionSchema.parse({
    targetFieldId,
    status: 'blocked',
    revisions: session.document.revisions,
    reason,
  })
}

function ReviewRow({
  fieldFixture,
  match,
  selectedKey,
  resolvedValue,
  decision,
  editing,
  editDraft,
  onApprove,
  onSelectKey,
  onEdit,
  onSkip,
  onUndo,
  onSave,
  onCancel,
  onDraftChange,
}: ReviewRowProps) {
  const { field } = fieldFixture
  const rowHeadingId = `review-heading-${field.id}`
  const sourceLabel =
    selectedKey === undefined
      ? match.candidateKey === undefined
        ? 'No key selected'
        : `Candidate key: ${PROFILE_FIELD_LABELS[match.candidateKey]}`
      : PROFILE_FIELD_LABELS[selectedKey]
  const proposedValue = getProposedValue(
    match,
    selectedKey,
    resolvedValue,
    decision,
  )

  return (
    <article
      aria-labelledby={rowHeadingId}
      className={`review-row review-row--${decision.status}`}
    >
      <div className="review-row-heading">
        <div>
          <p className="review-row-kicker">Destination field</p>
          <h4 id={rowHeadingId}>{field.label}</h4>
        </div>
        <span className={`review-status review-status--${decision.status}`}>
          {getStatusLabel(decision)}
        </span>
      </div>

      <dl className="review-facts">
        <div>
          <dt>Source label</dt>
          <dd>{sourceLabel}</dd>
        </div>
        <div>
          <dt>Proposed value</dt>
          <dd className="review-proposed-value">{proposedValue}</dd>
        </div>
        <div>
          <dt>Destination</dt>
          <dd>{field.label}</dd>
        </div>
      </dl>

      <p className="review-explanation">
        {getDecisionExplanation(decision)}
      </p>
      <p className="mapping-label">
        {getMatchStateLabel(match)} ·{' '}
        {match.source === 'local-ai'
          ? 'Suggested by local AI · still needs your review'
          : `${match.source === 'none' || match.source === 'field-policy' ? 'no matching rule' : match.source.replaceAll('-', ' ')} · deterministic rule, not a probability`}
      </p>
      {(match.state === 'possible-match' ||
        match.state === 'missing-value') &&
        match.candidateKey !== undefined && (
          <div className="match-candidate">
            <p>{match.reason}</p>
            <button
              aria-label={`Select ${PROFILE_FIELD_LABELS[match.candidateKey]} key for ${field.label}`}
              className="action-button"
              disabled={selectedKey === match.candidateKey}
              onClick={onSelectKey}
              type="button"
            >
              {selectedKey === match.candidateKey
                ? `${PROFILE_FIELD_LABELS[match.candidateKey]} key selected`
                : `Select ${PROFILE_FIELD_LABELS[match.candidateKey]} key`}
            </button>
          </div>
        )}

      {editing && (
        <form className="demo-edit-form" onSubmit={onSave}>
          <label htmlFor={`edit-value-${field.id}`}>
            Edit value for {field.label}
          </label>
          <input
            autoComplete="off"
            id={`edit-value-${field.id}`}
            maxLength={MAX_PROFILE_VALUE_LENGTH}
            onChange={(event) => onDraftChange(event.currentTarget.value)}
            value={editDraft}
          />
          <div className="review-actions">
            <button className="action-button action-button--save" type="submit">
              Save for this form
            </button>
            <button
              className="action-button"
              onClick={onCancel}
              type="button"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div
        aria-label={`Actions for ${field.label}`}
        className="review-actions"
        role="group"
      >
        <button
          aria-label={`Approve ${field.label}`}
          className="action-button action-button--approve"
          disabled={
            selectedKey === undefined ||
            resolvedValue === undefined ||
            decision.status === 'blocked'
          }
          onClick={onApprove}
          type="button"
        >
          Approve
        </button>
        <button
          aria-label={`Edit ${field.label}`}
          className="action-button"
          disabled={selectedKey === undefined || decision.status === 'blocked'}
          onClick={onEdit}
          type="button"
        >
          Edit
        </button>
        <button
          aria-label={`Skip ${field.label}`}
          className="action-button"
          onClick={onSkip}
          type="button"
        >
          Skip
        </button>
        <button
          aria-label={`Undo ${field.label}`}
          className="action-button"
          onClick={onUndo}
          type="button"
        >
          Undo
        </button>
      </div>
    </article>
  )
}

function DemoWorkspace() {
  const [activeFormId, setActiveFormId] =
    useState<DemoFormId>('student-workshop')
  const [sessions, setSessions] = useState(createDemoSessions)
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [aiCandidatesByForm, setAiCandidatesByForm] = useState<
    Record<DemoFormId, readonly FieldMatchCandidate[]>
  >({
    'student-workshop': [],
    'event-registration': [],
  })
  const localAi = useLocalEmbedding()

  const activeForm = demoForms[activeFormId]
  const activeSession = sessions[activeFormId]
  const activeFieldMetadata = useMemo(
    () =>
      activeForm.fields.map(({ field, sectionContext, fieldType }) =>
        createMatchFieldMetadata({
          id: field.id,
          label: field.label,
          sectionContext,
          fieldType,
          isVisible: !field.isHidden,
          isPrefilled: field.isPrefilled,
          isReadOnly: field.isReadOnly,
        }),
      ),
    [activeForm],
  )
  const eligibleAiFieldCount = activeFieldMetadata.filter((field) => {
    const ruleCandidate = activeSession.matches.find(
      (candidate) => candidate.targetFieldId === field.id,
    )
    return (
      ruleCandidate !== undefined &&
      isLocalAiEligibleField(field, ruleCandidate)
    )
  }).length
  const decisions = activeSession.document.decisions
  const approvedDecisions = decisions.filter(isApproved)
  const unapprovedFields = activeForm.fields.filter(
    ({ field }) => !isApproved(getDecision(activeSession, field.id)),
  )

  function updateActiveSession(
    update: (session: DemoSessionState) => DemoSessionState,
  ) {
    setSessions((current) => ({
      ...current,
      [activeFormId]: update(current[activeFormId]),
    }))
  }

  function updateDecision(targetFieldId: string, decision: ReviewDecision) {
    updateActiveSession((session) =>
      replaceDecision(session, targetFieldId, decision),
    )
  }

  function getFieldFixture(targetFieldId: string): DemoFieldFixture {
    const fieldFixture = activeForm.fields.find(
      ({ field }) => field.id === targetFieldId,
    )
    if (fieldFixture === undefined) {
      throw new Error(`Unknown field in demo form: ${targetFieldId}.`)
    }
    return fieldFixture
  }

  function getMatch(targetFieldId: string): FieldMatchCandidate {
    const aiCandidate = aiCandidatesByForm[activeFormId].find(
      (candidate) => candidate.targetFieldId === targetFieldId,
    )
    if (aiCandidate !== undefined) return aiCandidate
    const match = activeSession.matches.find(
      (candidate) => candidate.targetFieldId === targetFieldId,
    )
    if (match === undefined) {
      throw new Error(`Missing matcher result for ${targetFieldId}.`)
    }
    return match
  }

  function getResolvedValue(fieldFixture: DemoFieldFixture): string | undefined {
    const selectedKey =
      activeSession.selectedProfileKeys[fieldFixture.field.id]
    if (selectedKey === undefined) return undefined

    const mappingSource =
      getMatch(fieldFixture.field.id).source === 'local-ai'
        ? 'local-ai'
        : 'deterministic'
    const resolution = resolveProfileValue(
      activeSession.profile,
      fieldFixture.field,
      selectedKey,
      fieldFixture.sectionContext,
      mappingSource,
    )
    return resolution.state === 'available' ? resolution.value : undefined
  }

  function selectCandidateKey(fieldFixture: DemoFieldFixture) {
    const targetFieldId = fieldFixture.field.id
    const match = getMatch(targetFieldId)
    if (
      (match.state !== 'possible-match' &&
        match.state !== 'missing-value') ||
      match.candidateKey === undefined
    ) {
      setAnnouncement(`${fieldFixture.field.label}: no profile key can be selected.`)
      return
    }

    const mappingSource =
      match.source === 'local-ai' ? 'local-ai' : 'deterministic'
    const resolution = resolveProfileValue(
      activeSession.profile,
      fieldFixture.field,
      match.candidateKey,
      fieldFixture.sectionContext,
      mappingSource,
    )
    if (resolution.state === 'blocked-field') {
      updateDecision(
        targetFieldId,
        createBlockedDecision(targetFieldId, activeSession, resolution.reason),
      )
      setAnnouncement(`${fieldFixture.field.label}: ${resolution.reason}`)
      return
    }

    const reason =
      resolution.state === 'missing-value' ? resolution.reason : match.reason
    const decision = ReviewDecisionSchema.parse({
      targetFieldId,
      status: 'pending',
      sourceFieldId: match.candidateKey,
      revisions: activeSession.document.revisions,
      reason,
      mappingSource,
    })
    updateActiveSession((session) => ({
      ...replaceDecision(session, targetFieldId, decision),
      selectedProfileKeys: {
        ...session.selectedProfileKeys,
        [targetFieldId]: match.candidateKey,
      },
    }))
    setAnnouncement(
      resolution.state === 'available'
        ? `${fieldFixture.field.label}: candidate key selected. Review the value before approval.`
        : `${fieldFixture.field.label}: ${resolution.reason}`,
    )
  }

  function applyReview(
    targetFieldId: string,
    action: { type: 'approve' } | { type: 'edit-and-approve'; value: string },
  ) {
    const fieldFixture = getFieldFixture(targetFieldId)
    const selectedKey = activeSession.selectedProfileKeys[targetFieldId]
    if (selectedKey === undefined) {
      setAnnouncement(`${fieldFixture.field.label}: select a candidate key first.`)
      return
    }
    const match = getMatch(targetFieldId)
    if (match.candidateKey !== selectedKey) {
      setAnnouncement(`${fieldFixture.field.label}: candidate changed; review it again.`)
      return
    }

    const mappingSource =
      match.source === 'local-ai' ? 'local-ai' : 'deterministic'
    const resolution = resolveProfileValue(
      activeSession.profile,
      fieldFixture.field,
      selectedKey,
      fieldFixture.sectionContext,
      mappingSource,
    )
    if (resolution.state === 'blocked-field') {
      updateDecision(
        targetFieldId,
        createBlockedDecision(targetFieldId, activeSession, resolution.reason),
      )
      setAnnouncement(`${fieldFixture.field.label}: ${resolution.reason}`)
      setEditingFieldId(null)
      return
    }

    if (action.type === 'approve' && resolution.state !== 'available') {
      const decision = ReviewDecisionSchema.parse({
        targetFieldId,
        status: 'pending',
        sourceFieldId: selectedKey,
        revisions: activeSession.document.revisions,
        reason: resolution.reason,
      })
      updateDecision(
        targetFieldId,
        decision,
      )
      setAnnouncement(`${fieldFixture.field.label}: ${resolution.reason}`)
      return
    }

    const result = createReviewDecision(
      activeSession.document,
      targetFieldId,
      activeSession.profile,
      selectedKey,
      action,
      mappingSource,
    )
    if (result.decision !== undefined) {
      updateDecision(targetFieldId, result.decision)
    }
    setAnnouncement(
      result.allowed
        ? `${fieldFixture.field.label}: ${getStatusLabel(result.decision)}. The sample profile was not changed.`
        : `${fieldFixture.field.label}: ${result.reason}`,
    )
    if (result.allowed) {
      setEditingFieldId(null)
    }
  }

  function startEditing(fieldFixture: DemoFieldFixture) {
    const decision = getDecision(activeSession, fieldFixture.field.id)
    const existingValue = isApproved(decision) ? decision.value : undefined
    const resolvedValue = getResolvedValue(fieldFixture)
    setEditingFieldId(fieldFixture.field.id)
    setEditDraft(existingValue ?? resolvedValue ?? '')
    setAnnouncement(`Editing ${fieldFixture.field.label} for this form only.`)
  }

  function skipField(fieldFixture: DemoFieldFixture) {
    const decision = ReviewDecisionSchema.parse({
      targetFieldId: fieldFixture.field.id,
      status: 'skipped',
      sourceFieldId:
        activeSession.selectedProfileKeys[fieldFixture.field.id],
      revisions: activeSession.document.revisions,
      reason: 'Skipped by you. The destination stays blank.',
    })
    updateDecision(fieldFixture.field.id, decision)
    if (editingFieldId === fieldFixture.field.id) {
      setEditingFieldId(null)
    }
    setAnnouncement(`${fieldFixture.field.label}: skipped; destination stays blank.`)
  }

  function undoField(fieldFixture: DemoFieldFixture) {
    const initialDecision = activeSession.initialDecisions.find(
      (decision) => decision.targetFieldId === fieldFixture.field.id,
    )
    if (initialDecision === undefined) {
      throw new Error(`Missing initial demo decision for ${fieldFixture.field.id}.`)
    }

    updateDecision(fieldFixture.field.id, initialDecision)
    updateActiveSession((session) => {
      const selectedProfileKeys = { ...session.selectedProfileKeys }
      delete selectedProfileKeys[fieldFixture.field.id]
      return { ...session, selectedProfileKeys }
    })
    if (editingFieldId === fieldFixture.field.id) {
      setEditingFieldId(null)
    }
    setAnnouncement(
      `${fieldFixture.field.label}: restored to its initial example state.`,
    )
  }

  function resetExamples() {
    localAi.reset()
    setSessions(createDemoSessions())
    setAiCandidatesByForm({
      'student-workshop': [],
      'event-registration': [],
    })
    setEditingFieldId(null)
    setEditDraft('')
    setSummaryOpen(false)
    setAnnouncement('Both fictional examples were reset to their starting state.')
  }

  function selectExample(formId: DemoFormId) {
    localAi.reset()
    setActiveFormId(formId)
    setEditingFieldId(null)
    setSummaryOpen(false)
    setAnnouncement(`${demoForms[formId].title} selected. Its sample session is separate.`)
  }

  async function runLocalAi() {
    const embeddings = await localAi.run(
      activeFieldMetadata,
      activeSession.matches,
    )
    if (embeddings === null) return

    const availableKeyNames = PROFILE_FIELD_IDS.filter(
      (fieldId) => activeSession.profile.values[fieldId] !== undefined,
    )
    const candidates = activeFieldMetadata.flatMap((field) => {
      const candidate = getLocalAiCandidate({
        fields: activeFieldMetadata,
        ruleCandidates: activeSession.matches,
        availableKeyNames,
        embeddings,
      }, field.id)
      return candidate === undefined ? [] : [candidate]
    })
    setAiCandidatesByForm((current) => ({
      ...current,
      [activeFormId]: candidates,
    }))
    setAnnouncement(
      candidates.length > 0
        ? `On-device AI suggested ${candidates.length} candidate${candidates.length === 1 ? '' : 's'}. Review every label and value; nothing was approved.`
        : 'No confident local AI suggestions were found. Continue with rules-only review.',
    )
  }

  return (
    <section
      aria-labelledby="demo-title"
      className="demo-workspace"
      id="sample-demo"
      tabIndex={-1}
    >
      <div className="demo-heading">
        <div>
          <p className="demo-eyebrow">SAMPLE MODE · FICTIONAL DATA</p>
          <h2 id="demo-title">Review a sample form</h2>
          <p className="demo-intro">
            {activeForm.description} These example sessions are isolated from
            personal profiles; changes stay in the selected sample only.
          </p>
        </div>
        <button
          className="demo-reset"
          onClick={resetExamples}
          type="button"
        >
          Reset examples
        </button>
      </div>

      <div className="demo-toolbar">
        <div
          aria-label="Choose a fictional example"
          className="demo-example-switcher"
          role="group"
        >
          {demoFormOrder.map((formId) => (
            <button
              aria-pressed={activeFormId === formId}
              className="example-choice"
              key={formId}
              onClick={() => selectExample(formId)}
              type="button"
            >
              {demoForms[formId].shortLabel}
            </button>
          ))}
        </div>
        <button
          aria-controls="review-summary"
          aria-expanded={summaryOpen}
          aria-label={`Review summary, ${approvedDecisions.length} approved`}
          className="summary-toggle"
          onClick={() => setSummaryOpen((open) => !open)}
          type="button"
        >
          Review summary
          <span aria-hidden="true" className="summary-count">
            {approvedDecisions.length}
          </span>
        </button>
      </div>

      <p aria-atomic="true" aria-live="polite" className="demo-announcement" role="status">
        {announcement}
      </p>

      {eligibleAiFieldCount > 0 && (
        <div className="local-ai-controls">
          <div>
            <p className="local-ai-note" id="sample-ai-note">
              Optional CPU matching for safe, unresolved English labels. The
              first use loads about 39 MB (37 MiB) of same-origin model and
              runtime files. Only normalized labels and fixed key descriptions
              enter
              the worker; profile values and the sample profile stay out of AI.
            </p>
            {localAi.state.message && (
              <p aria-live="polite" className="local-ai-status" role="status">
                {localAi.state.message}
              </p>
            )}
          </div>
          <div className="local-ai-actions">
            <button
              aria-describedby="sample-ai-note"
              className="action-button"
              disabled={
                localAi.state.phase === 'loading' ||
                localAi.state.phase === 'unavailable'
              }
              onClick={() => void runLocalAi()}
              type="button"
            >
              {localAi.state.phase === 'error'
                ? 'Retry on-device AI'
                : 'Use on-device AI'}
            </button>
            {localAi.state.phase === 'loading' && (
              <button
                className="action-button"
                onClick={localAi.cancel}
                type="button"
              >
                Cancel AI matching
              </button>
            )}
          </div>
        </div>
      )}

      <div className="demo-overview">
        <section aria-labelledby="source-facts-title" className="source-facts">
          <div className="demo-section-heading">
            <div>
              <p className="demo-section-kicker">SOURCE</p>
              <h3 id="source-facts-title">Sample profile</h3>
            </div>
            <span className="fictional-tag">Fictional</span>
          </div>
          <dl className="source-facts-list">
            {(
              ['fullName', 'email', 'institution', 'phone'] as const
            ).map((fieldId) => (
              <div key={fieldId}>
                <dt>{PROFILE_FIELD_LABELS[fieldId]}</dt>
                <dd>
                  {activeSession.profile.values[fieldId] ?? 'Not provided'}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section
          aria-labelledby="form-preview-title"
          className="form-preview-card"
          role="region"
        >
          <div className="demo-section-heading">
            <div>
              <p className="demo-section-kicker">DESTINATION</p>
              <h3 id="form-preview-title">Form preview</h3>
            </div>
            <span className="draft-tag">Local draft</span>
          </div>
          <p className="form-preview-title">{activeForm.title}</p>
          <dl className="form-preview-list">
            {activeForm.fields.map(({ field }) => {
              const decision = getDecision(activeSession, field.id)
              const approvedValue = isApproved(decision)
                ? decision.value
                : undefined
              const placeholder =
                decision.status === 'blocked'
                  ? 'Left blank (blocked)'
                  : decision.status === 'skipped'
                    ? 'Skipped by you'
                    : 'Blank until approved'
              return (
                <div key={field.id}>
                  <dt>{field.label}</dt>
                  <dd className={approvedValue ? 'preview-value' : 'preview-empty'}>
                    {approvedValue ?? placeholder}
                  </dd>
                </div>
              )
            })}
          </dl>
          <p className="preview-safety-note">
            Only reviewed values appear here. There is no submit or download action.
          </p>
        </section>
      </div>

      <section aria-labelledby="review-queue-title" className="review-queue">
        <div className="review-queue-heading">
          <div>
            <p className="demo-section-kicker">YOUR CHOICE</p>
            <h3 id="review-queue-title">Review each suggestion</h3>
          </div>
          <span className="review-progress">
            {approvedDecisions.length} approved · {unapprovedFields.length} still blank
          </span>
        </div>
        <ol className="review-list">
          {activeForm.fields.map((fieldFixture) => (
            <li key={fieldFixture.field.id}>
              <ReviewRow
                decision={getDecision(activeSession, fieldFixture.field.id)}
                editDraft={editDraft}
                editing={editingFieldId === fieldFixture.field.id}
                fieldFixture={fieldFixture}
                match={getMatch(fieldFixture.field.id)}
                onSelectKey={() => selectCandidateKey(fieldFixture)}
                onApprove={() => applyReview(fieldFixture.field.id, { type: 'approve' })}
                onCancel={() => {
                  setEditingFieldId(null)
                  setAnnouncement(`Edit cancelled for ${fieldFixture.field.label}.`)
                }}
                onDraftChange={setEditDraft}
                onEdit={() => startEditing(fieldFixture)}
                onSave={(event) => {
                  event.preventDefault()
                  applyReview(fieldFixture.field.id, {
                    type: 'edit-and-approve',
                    value: editDraft,
                  })
                }}
                onSkip={() => skipField(fieldFixture)}
                onUndo={() => undoField(fieldFixture)}
                resolvedValue={getResolvedValue(fieldFixture)}
                selectedKey={
                  activeSession.selectedProfileKeys[fieldFixture.field.id]
                }
              />
            </li>
          ))}
        </ol>
      </section>

      <aside
        aria-labelledby="review-summary-title"
        className="review-summary"
        hidden={!summaryOpen}
        id="review-summary"
        role="region"
      >
        <div className="summary-heading">
          <div>
            <p className="demo-section-kicker">CURRENT SAMPLE ONLY</p>
            <h3 id="review-summary-title">Review summary</h3>
          </div>
        </div>
        <div className="summary-columns">
          <section aria-labelledby="approved-items-title">
            <h4 id="approved-items-title">
              Approved items ({approvedDecisions.length})
            </h4>
            {approvedDecisions.length === 0 ? (
              <p className="summary-empty">No items approved yet.</p>
            ) : (
              <ul>
                {approvedDecisions.map((decision) => {
                  const field = activeSession.document.fields.find(
                    (item) => item.id === decision.targetFieldId,
                  )
                  if (field === undefined) {
                    throw new Error(
                      `Missing demo field ${decision.targetFieldId}.`,
                    )
                  }
                  return (
                    <li key={decision.targetFieldId}>
                      <strong>{field.label}</strong>
                      <span>{decision.value}</span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
          <section
            aria-labelledby="blank-items-title"
            className="summary-missing"
          >
            <h4 id="blank-items-title">
              Fields still blank ({unapprovedFields.length})
            </h4>
            {unapprovedFields.length === 0 ? (
              <p className="summary-empty">Every example field is approved.</p>
            ) : (
              <ul>
                {unapprovedFields.map((fieldFixture) => {
                  const decision = getDecision(
                    activeSession,
                    fieldFixture.field.id,
                  )
                  return (
                    <li key={fieldFixture.field.id}>
                      <strong>{fieldFixture.field.label}</strong>
                      <span>
                        {decision.status === 'blocked'
                          ? decision.reason
                          : decision.status === 'skipped'
                            ? 'Skipped by you; destination remains blank.'
                            : getMatch(fieldFixture.field.id).state ===
                                'missing-value'
                              ? getMatch(fieldFixture.field.id).reason
                              : getMatch(fieldFixture.field.id).state ===
                                  'unmatched-label'
                                ? getMatch(fieldFixture.field.id).reason
                                : 'Not approved yet; destination remains blank.'}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      </aside>
    </section>
  )
}

export default DemoWorkspace
