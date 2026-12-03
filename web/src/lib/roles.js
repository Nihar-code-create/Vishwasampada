// Mirrors constants/roles.js in the app so a role reads the same, and in
// the same colour, in both places. Kept as its own module rather than
// inlined in the Users page because the colour is what the directory
// uses to make a mod findable at a glance.
export const ROLES = [
  { key: 'member', label: 'Member', color: '#64748b' },
  { key: 'team_member', label: 'Team Member', color: '#0ea5e9' },
  { key: 'mod', label: 'Mod', color: '#d4af37' },
  { key: 'teacher', label: 'Teacher', color: '#2563eb' },
  { key: 'student', label: 'Student', color: '#16a34a' },
  { key: 'cap_tutor', label: 'CAP Educator', color: '#9333ea' },
];

export function normalizeRole(role) {
  return String(role || '').trim().toLowerCase();
}

export function roleInfo(role) {
  const key = normalizeRole(role);
  return ROLES.find((r) => r.key === key) ?? { key, label: role || 'Member', color: '#64748b' };
}
