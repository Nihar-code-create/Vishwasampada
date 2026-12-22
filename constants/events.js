// The four field types a mod can add to an event's dynamic form, stored in
// each entry of events.fields[].type.
export const EVENT_FIELD_TYPES = [
  { key: 'text', label: 'Short Text' },
  { key: 'number', label: 'Number' },
  { key: 'email', label: 'Email' },
  { key: 'paragraph', label: 'Long Answer' },
  { key: 'school', label: 'School' },
];

export function eventFieldTypeLabel(key) {
  return EVENT_FIELD_TYPES.find((t) => t.key === key)?.label ?? key;
}

export const DEFAULT_EVENT_BUTTON_LABEL = 'Participate';

// The five event types a mod can create. 'custom' is the original
// mod-built form above; the other four are described in
// aws/migrations/2026-12-20-events-v2.sql's header comment.
export const EVENT_TYPES = [
  { key: 'custom', label: 'Custom Form' },
  { key: 'quiz', label: 'Quiz' },
  { key: 'survey', label: 'Survey' },
  { key: 'competition', label: 'Competition' },
  { key: 'project_display', label: 'Project Display' },
];

export function eventTypeLabel(key) {
  return EVENT_TYPES.find((t) => t.key === key)?.label ?? key;
}

export const QUIZ_QUESTION_KINDS = [
  { key: 'choice', label: 'Multiple Choice' },
  { key: 'blank', label: 'Fill in the Blank' },
];

export const SURVEY_QUESTION_KINDS = [
  { key: 'single', label: 'Single Choice' },
  { key: 'multi', label: 'Multiple Choice' },
  { key: 'blank', label: 'Free Text' },
];

export const COMPETITION_TYPES = [
  { key: 'essay', label: 'Essay' },
  { key: 'photography', label: 'Photography' },
  { key: 'drawing', label: 'Drawing' },
];
