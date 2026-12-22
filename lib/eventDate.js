// Default deadline shown when a mod opens Create Event: 7 days out, not
// "today" (gives a sane starting point for a form meant to run at least a
// few days), and not any birth-year-style fixed offset (see
// DEFAULT_BIRTHDAY_YEAR in AccountPage.js/AuthModal.js — that pattern is
// for a past birthdate, not a future deadline, so it isn't reused here).
// toISODate/fromISODate are imported directly from lib/birthday.js
// elsewhere — they're already fully generic, nothing birthday-specific.
export function defaultDeadlineParts() {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return { day: d.getDate(), month: d.getMonth(), year: d.getFullYear() };
}
