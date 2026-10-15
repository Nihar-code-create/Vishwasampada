import { getConsultRequestsApi, postClearConsultRequest, postConsultRequest } from './api';

export async function sendConsultRequest({ fullName, mobileNumber, problem }) {
  try {
    await postConsultRequest({ fullName, mobileNumber, problem });
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function fetchConsultRequests() {
  try {
    const { requests } = await getConsultRequestsApi();
    return { requests, error: null };
  } catch (error) {
    return { requests: [], error };
  }
}

export async function clearConsultRequest(id) {
  try {
    await postClearConsultRequest(id);
    return { error: null };
  } catch (error) {
    return { error };
  }
}
