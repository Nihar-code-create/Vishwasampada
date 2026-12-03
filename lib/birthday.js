export function calculateAge(dateOfBirthISO) {
  if (!dateOfBirthISO) return null;
  const dob = new Date(`${dateOfBirthISO}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const hasHadBirthdayThisYear =
    today.getMonth() > dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() >= dob.getDate());
  if (!hasHadBirthdayThisYear) age -= 1;
  return age;
}

export function formatBirthday(dateOfBirthISO) {
  if (!dateOfBirthISO) return '';
  const dob = new Date(`${dateOfBirthISO}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return '';
  return dob.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

export function toISODate({ day, month, year }) {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export function fromISODate(dateOfBirthISO) {
  if (!dateOfBirthISO) return null;
  const [year, month, day] = dateOfBirthISO.split('-').map(Number);
  if (!year || !month || !day) return null;
  return { day, month: month - 1, year };
}
