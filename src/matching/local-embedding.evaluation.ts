import type { FieldSectionContext, ProfileFieldId } from '../domain/schema'

export interface LocalEmbeddingEvaluationCase {
  id: string
  split: 'tuning' | 'held-out'
  label: string
  sectionContext: FieldSectionContext
  expectedKey?: ProfileFieldId
  protected: boolean
}

export const localEmbeddingTuningCases: readonly LocalEmbeddingEvaluationCase[] = [
  { id: 'ai-t-01', split: 'tuning', label: 'Preferred e-mail for correspondence', sectionContext: 'contact', expectedKey: 'email', protected: false },
  { id: 'ai-t-02', split: 'tuning', label: 'Where I attend classes', sectionContext: 'education', expectedKey: 'institution', protected: false },
  { id: 'ai-t-03', split: 'tuning', label: 'Course I am enrolled on', sectionContext: 'education', expectedKey: 'programme', protected: false },
  { id: 'ai-t-04', split: 'tuning', label: 'How to contact me by electronic mail', sectionContext: 'contact', expectedKey: 'email', protected: false },
  { id: 'ai-t-05', split: 'tuning', label: 'School I currently attend', sectionContext: 'education', expectedKey: 'institution', protected: false },
  { id: 'ai-t-06', split: 'tuning', label: 'Educational course of study', sectionContext: 'education', expectedKey: 'programme', protected: false },
  { id: 'ai-t-07', split: 'tuning', label: 'Preferred address for correspondence', sectionContext: 'address', protected: false },
  { id: 'ai-t-08', split: 'tuning', label: 'Contact preference', sectionContext: 'contact', protected: false },
  { id: 'ai-t-09', split: 'tuning', label: 'Current position in the process', sectionContext: 'application', protected: false },
  { id: 'ai-t-10', split: 'tuning', label: 'Organization', sectionContext: 'business', protected: false },
]

export const localEmbeddingHeldOutCases: readonly LocalEmbeddingEvaluationCase[] = [
  { id: 'ai-h-01', split: 'held-out', label: 'Where do you study', sectionContext: 'education', expectedKey: 'institution', protected: false },
  { id: 'ai-h-02', split: 'held-out', label: 'Which course are you taking', sectionContext: 'education', expectedKey: 'programme', protected: false },
  { id: 'ai-h-03', split: 'held-out', label: 'Email for workshop updates', sectionContext: 'contact', expectedKey: 'email', protected: false },
]
