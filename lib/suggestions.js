import { getSuggestionsApi, postClearSuggestion, postSuggestionApi } from './api';

export async function sendSuggestion(message) {
  try {
    await postSuggestionApi({ message });
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function fetchSuggestions() {
  try {
    const { suggestions } = await getSuggestionsApi();
    return { suggestions, error: null };
  } catch (error) {
    return { suggestions: [], error };
  }
}

export async function clearSuggestion(id) {
  try {
    await postClearSuggestion(id);
    return { error: null };
  } catch (error) {
    return { error };
  }
}
