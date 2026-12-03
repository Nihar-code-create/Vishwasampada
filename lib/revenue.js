import { getRevenueDetailApi, getRevenueSummaryApi } from './api';

export async function fetchRevenueSummary() {
  try {
    const summary = await getRevenueSummaryApi();
    return { summary, error: null };
  } catch (error) {
    return { summary: null, error };
  }
}

export async function fetchRevenueDetail(category) {
  try {
    const { items } = await getRevenueDetailApi(category);
    return { items, error: null };
  } catch (error) {
    return { items: null, error };
  }
}
