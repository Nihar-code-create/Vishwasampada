// A book's `category` is free text with no lookup table behind it (see
// listBookCategories in the Lambda), so until a book exists under a name
// there is nothing to offer a mod but a blank field — which is how the
// same shelf ended up spelled three different ways.
//
// These are the starting vocabulary: the Foundation's own programmes, as
// listed on the Home page (Children Awareness, Study Skills, Friendly
// Teacher, Art of Parenting, Helping the Poor) and the subjects its
// trainers teach. They are only suggestions — the picker always lets a
// mod type something new, and a category stops being hypothetical the
// moment a book is saved under it.
export const DEFAULT_BOOK_CATEGORIES = [
  'Parenting',
  'Children',
  'Students',
  'Teachers',
  'Study Skills',
  'Personality Development',
  'Emotional Wellness',
  'Moral Values',
  'Life Skills',
  'Vedic Maths',
  'Memory & Mind Mapping',
  'Yoga & Meditation',
  'Spirituality',
  'Health & Wellbeing',
  'Social Service',
];
