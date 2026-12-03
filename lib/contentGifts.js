import { postContentGift } from './api';

// Mod gifts a book or video to a specific user — either free (grants
// access immediately) or at a discount (overrides that user's price the
// next time they buy it). See postContentGift in the Lambda for the full
// shape of `payload`: { contentType, contentId, userId, accessKind, free,
// price }.
export async function sendContentGift(payload) {
  try {
    await postContentGift(payload);
    return { error: null };
  } catch (error) {
    return { error };
  }
}
