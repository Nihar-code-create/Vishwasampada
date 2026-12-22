import {
  deleteEventApi,
  getEventLeaderboardApi,
  getEventMyResultApi,
  getEventSubmissionsApi,
  getEventSurveyResultsApi,
  getEventsApi,
  getPublicEventsApi,
  patchEvent,
  patchEventLeaderboard,
  postEvent,
  postEventPresign,
  postEventRun,
  postEventSubmit,
} from './api';

export async function fetchEvents() {
  try {
    const { events } = await getEventsApi();
    return { events, error: null };
  } catch (error) {
    return { events: [], error };
  }
}

// Same list, reachable with no account — EventsPage uses this for a
// signed-out visitor; actually participating still requires signing in
// first.
export async function fetchPublicEvents() {
  try {
    const { events } = await getPublicEventsApi();
    return { events, error: null };
  } catch (error) {
    return { events: [], error };
  }
}

// fetch() has no upload-progress hook, so the PUT itself uses XHR — same
// approach as presignAndUploadServiceCover in lib/services.js.
function putWithProgress(url, blob, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error('Upload failed. Please try again.'));
    };
    xhr.onerror = () => reject(new Error('Upload failed. Please try again.'));
    xhr.send(blob);
  });
}

// Presigns and PUTs a local cover image straight to S3, reporting live
// progress (0..1) as it goes. Returns the resulting S3 key.
export async function presignAndUploadEventCover(uri, mimeType, onProgress) {
  const { key, uploadUrl } = await postEventPresign({ mimeType });
  const fileRes = await fetch(uri);
  const blob = await fileRes.blob();
  await putWithProgress(uploadUrl, blob, mimeType, onProgress);
  return key;
}

// Same presign->blob->PUT-with-progress flow as presignAndUploadEventCover,
// but tells the Lambda this upload is a submission photo (not a cover) so
// it uses the event-submissions/ S3 prefix and isn't gated on isAdmin —
// any signed-in user submitting a competition/project-display entry calls
// this, not just mods.
export async function presignAndUploadEventSubmissionPhoto(uri, mimeType, eventId, onProgress) {
  const { key, uploadUrl } = await postEventPresign({ mimeType, purpose: 'submission', eventId });
  const fileRes = await fetch(uri);
  const blob = await fileRes.blob();
  await putWithProgress(uploadUrl, blob, mimeType, onProgress);
  return key;
}

export async function createEvent({ title, description, deadline, buttonLabel, type, fields, config, coverKey }) {
  try {
    const { event } = await postEvent({ title, description, deadline, buttonLabel, type, fields, config, coverKey });
    return { event, error: null };
  } catch (error) {
    return { event: null, error };
  }
}

export async function updateEvent(id, { title, description, deadline, buttonLabel, type, fields, config, coverKey }) {
  try {
    const { event } = await patchEvent(id, { title, description, deadline, buttonLabel, type, fields, config, coverKey });
    return { event, error: null };
  } catch (error) {
    return { event: null, error };
  }
}

export async function deleteEvent(id) {
  try {
    await deleteEventApi(id);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

// answers' shape depends on the event's type — built by whichever
// end-user dialog (EventFormDialog/EventQuizDialog/EventSurveyDialog/
// EventCompetitionDialog/EventProjectDisplayDialog) is showing. score/
// maxScore only ever come back non-null for a quiz whose mod turned on
// "Show Results" — every other type, and a quiz with it off, gets back
// just {ok: true} from the server, so these stay undefined.
export async function submitEventForm(id, answers) {
  try {
    const result = await postEventSubmit(id, { answers });
    return { score: result.score, maxScore: result.maxScore, error: null };
  } catch (error) {
    return { error };
  }
}

export async function fetchEventSubmissions(id) {
  try {
    const { submissions, config } = await getEventSubmissionsApi(id);
    return { submissions, config: config ?? {}, error: null };
  } catch (error) {
    return { submissions: [], config: {}, error };
  }
}

export async function fetchEventSurveyResults(id) {
  try {
    const { results, respondentCount } = await getEventSurveyResultsApi(id);
    return { results, respondentCount, error: null };
  } catch (error) {
    return { results: [], respondentCount: 0, error };
  }
}

export async function runEvent(id, { message, audience, role, sourceEventId }) {
  try {
    const { notifiedCount } = await postEventRun(id, { message, audience, role, sourceEventId });
    return { notifiedCount, error: null };
  } catch (error) {
    return { notifiedCount: 0, error };
  }
}

export async function setEventLeaderboardPublished(id, published) {
  try {
    const { leaderboardPublished } = await patchEventLeaderboard(id, { published });
    return { leaderboardPublished, error: null };
  } catch (error) {
    return { leaderboardPublished: null, error };
  }
}

export async function fetchEventLeaderboard(id) {
  try {
    const { entries, leaderboardPublished } = await getEventLeaderboardApi(id);
    return { entries, leaderboardPublished, error: null };
  } catch (error) {
    return { entries: [], leaderboardPublished: false, error };
  }
}

export async function fetchMyEventResult(id) {
  try {
    const { score, maxScore, answers, questions } = await getEventMyResultApi(id);
    return { score, maxScore, answers, questions, error: null };
  } catch (error) {
    return { score: null, maxScore: null, answers: {}, questions: [], error };
  }
}
