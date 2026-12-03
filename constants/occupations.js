// `labelKey` is the suffix after "occupations." in each translation
// dictionary (lib/translations/*.js) — AuthModal reads the label via
// t(`occupations.${labelKey}`) instead of a static string here.
export const OCCUPATIONS = [
  { key: 'teacher', labelKey: 'teacher' },
  { key: 'student', labelKey: 'student' },
  { key: 'school_staff', labelKey: 'schoolStaff' },
  { key: 'cap_tutor', labelKey: 'capTutor' },
  { key: 'school_director', labelKey: 'schoolDirector' },
  { key: 'other', labelKey: 'other' },
];

export function occupationInfo(occupation) {
  const key = String(occupation || '').trim().toLowerCase();
  return OCCUPATIONS.find((o) => o.key === key) ?? null;
}

// Occupations that require a school name at sign-up.
export const REQUIRES_SCHOOL = new Set(['teacher', 'student', 'school_staff', 'school_director']);
