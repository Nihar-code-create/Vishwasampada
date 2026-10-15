export const OCCUPATIONS = [
  { key: 'teacher', label: 'Teacher' },
  { key: 'student', label: 'Student' },
  { key: 'school_staff', label: 'School Staff' },
  { key: 'cap_tutor', label: 'CAP Tutor' },
  { key: 'other', label: 'Other Occupation' },
];

export function occupationInfo(occupation) {
  const key = String(occupation || '').trim().toLowerCase();
  return OCCUPATIONS.find((o) => o.key === key) ?? null;
}

// Occupations that require a school name at sign-up.
export const REQUIRES_SCHOOL = new Set(['teacher', 'student', 'school_staff']);
