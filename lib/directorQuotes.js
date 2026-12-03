import {
  deleteDirectorQuoteApi,
  getMyDirectorQuotesApi,
  getQuoteOfDayApi,
  patchDirectorQuote,
  postDirectorQuote,
} from './api';

// Public (any signed-in user): today's director-deployed quote, if the
// rotation has one scheduled — null means no director has ever deployed a
// quote, so the caller should fall back to the static list (constants/quotes.js).
export async function fetchQuoteOfDay() {
  try {
    const { quote } = await getQuoteOfDayApi();
    return { quote, error: null };
  } catch (error) {
    return { quote: null, error };
  }
}

// Director-only: every quote this director has ever deployed, each with
// daysUntilShown (0 = showing today).
export async function fetchMyDirectorQuotes() {
  try {
    const { quotes } = await getMyDirectorQuotesApi();
    return { quotes, error: null };
  } catch (error) {
    return { quotes: [], error };
  }
}

export async function deployDirectorQuote(quoteText) {
  try {
    await postDirectorQuote(quoteText);
    return { error: null };
  } catch (error) {
    return { error: new Error(error.data?.error || error.message) };
  }
}

// Director-only: edit the text of one of this director's own deployed
// quotes (including today's — its place in the queue doesn't change).
export async function editDirectorQuote(quoteId, quoteText) {
  try {
    await patchDirectorQuote(quoteId, quoteText);
    return { error: null };
  } catch (error) {
    return { error: new Error(error.data?.error || error.message) };
  }
}

// Director-only: delete one of this director's own deployed quotes. If it
// was today's quote, the next ask of fetchQuoteOfDay promotes the next one
// in the queue.
export async function deleteDirectorQuote(quoteId) {
  try {
    await deleteDirectorQuoteApi(quoteId);
    return { error: null };
  } catch (error) {
    return { error: new Error(error.data?.error || error.message) };
  }
}
