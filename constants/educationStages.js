// Stages shown in sign-up's "What are you currently studying?" dropdown
// (AuthModal/AccountPage). Nursery through 10th class is the same nationwide regardless of
// state/board; only the 11th/12th naming actually varies by state, and only
// for a handful of states am I confident of the exact local term — every
// other state falls back to the generic "11th/12th Standard". This is a
// plain data file, easy to correct or extend later.
const BASE_STAGES = [
  'Nursery',
  'LKG',
  'UKG',
  '1st Class',
  '2nd Class',
  '3rd Class',
  '4th Class',
  '5th Class',
  '6th Class',
  '7th Class',
  '8th Class',
  '9th Class',
  '10th Class',
];

const DEFAULT_SENIOR_STAGES = ['11th Standard', '12th Standard'];

const SENIOR_STAGE_OVERRIDES = {
  'Andhra Pradesh': ['Intermediate 1st Year', 'Intermediate 2nd Year'],
  Telangana: ['Intermediate 1st Year', 'Intermediate 2nd Year'],
  Karnataka: ['1st PUC', '2nd PUC'],
  Kerala: ['Plus One', 'Plus Two'],
};

// Covers someone already past school — the dropdown should still make sense
// for them, not just school-age users.
const POST_12_STAGES = [
  'Diploma',
  'Undergraduate – 1st Year',
  'Undergraduate – 2nd Year',
  'Undergraduate – 3rd Year',
  'Undergraduate – 4th Year',
  'Postgraduate – 1st Year',
  'Postgraduate – 2nd Year',
  'Other / Not currently studying',
];

export function getEducationStagesForState(stateName) {
  const senior = SENIOR_STAGE_OVERRIDES[stateName] || DEFAULT_SENIOR_STAGES;
  return [...BASE_STAGES, ...senior, ...POST_12_STAGES];
}
