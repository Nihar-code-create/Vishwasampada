import {
  getCareerPlannerHistoryApi,
  getCareerPlannerPendingGiftApi,
  getCareerPlannerStatusApi,
  getGeminiQuotaApi,
  patchGeminiQuotaApi,
  postCareerPlannerCreditsPlayOrder,
  postCareerPlannerCreditsPlayVerify,
  postCareerPlannerGenerate,
  postCareerPlannerGift,
  postClaimCareerPlannerGift,
} from './api';

export async function fetchCareerPlannerStatus() {
  try {
    const status = await getCareerPlannerStatusApi();
    return { status, error: null };
  } catch (error) {
    return { status: null, error };
  }
}

export async function generateCareerPlan(payload) {
  try {
    const generation = await postCareerPlannerGenerate(payload);
    return { generation, error: null };
  } catch (error) {
    return { generation: null, error };
  }
}

export async function fetchCareerPlannerHistory() {
  try {
    const { generations } = await getCareerPlannerHistoryApi();
    return { generations, error: null };
  } catch (error) {
    return { generations: [], error };
  }
}

// Google Play Billing equivalents, used by the Android app. `rupees` must
// be one of CREDIT_PACKS — Play can only sell the fixed packs published
// to it, unlike Razorpay which could charge any typed-in amount. The
// server rejects anything off that list, and derives the credits it
// grants from the price Play actually charged rather than from `rupees`.
export async function createCareerPlannerCreditsPlayOrder(rupees) {
  try {
    const order = await postCareerPlannerCreditsPlayOrder({ rupees });
    return { order, error: null };
  } catch (error) {
    return { order: null, error };
  }
}

export async function verifyCareerPlannerCreditsPlayPurchase(rupees, payload) {
  try {
    const result = await postCareerPlannerCreditsPlayVerify({ ...payload, rupees });
    return { result, error: null };
  } catch (error) {
    return { result: null, error };
  }
}

export async function sendCareerPlannerGift(payload) {
  try {
    await postCareerPlannerGift(payload);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function fetchPendingCareerPlannerGift() {
  try {
    const { gift } = await getCareerPlannerPendingGiftApi();
    return { gift, error: null };
  } catch (error) {
    return { gift: null, error };
  }
}

export async function claimCareerPlannerGift(id) {
  try {
    const result = await postClaimCareerPlannerGift(id);
    return { result, error: null };
  } catch (error) {
    return { result: null, error };
  }
}

export async function fetchGeminiQuota() {
  try {
    const quota = await getGeminiQuotaApi();
    return { quota, error: null };
  } catch (error) {
    return { quota: null, error };
  }
}

export async function updateGeminiQuota(dailyQuota) {
  try {
    await patchGeminiQuotaApi(dailyQuota);
    return { error: null };
  } catch (error) {
    return { error };
  }
}
