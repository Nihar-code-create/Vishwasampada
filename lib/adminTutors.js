import { getTutorRequests, patchTutorRequest } from './api';

export async function fetchTutorRequests() {
  try {
    const { requests } = await getTutorRequests();
    return { requests, error: null };
  } catch (error) {
    return { requests: [], error };
  }
}

export async function reviewTutorRequest(id, action) {
  try {
    await patchTutorRequest(id, action);
    return { error: null };
  } catch (error) {
    return { error };
  }
}
