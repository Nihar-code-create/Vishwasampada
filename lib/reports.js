import { getReportsApi, postClearReport, postReportApi } from './api';

// Reasons offered by ReportContentDialog. Kept here rather than in the
// component so the mod-facing list in NotificationsPage can render the
// same labels, and so the set stays in step with the check constraint on
// content_reports.reason — adding one means changing both.
export const REPORT_REASONS = [
  { key: 'offensive', label: 'Offensive or inappropriate' },
  { key: 'harmful', label: 'Harmful or unsafe advice' },
  { key: 'inaccurate', label: 'Inaccurate or misleading' },
  { key: 'spam', label: 'Spam or impersonation' },
  { key: 'other', label: 'Something else' },
];

export function reportReasonLabel(key) {
  return REPORT_REASONS.find((r) => r.key === key)?.label ?? key;
}

// `subjectExcerpt` is a snapshot of what the reporter was looking at. It
// matters most for AI output: a Career Planner result lives only in that
// user's history, so without the excerpt a mod reading the report later
// would have nothing to judge.
export async function sendReport({ subjectType, subjectId, reason, details, subjectExcerpt }) {
  try {
    await postReportApi({ subjectType, subjectId, reason, details, subjectExcerpt });
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function fetchReports() {
  try {
    const { reports } = await getReportsApi();
    return { reports, error: null };
  } catch (error) {
    return { reports: [], error };
  }
}

export async function clearReport(id) {
  try {
    await postClearReport(id);
    return { error: null };
  } catch (error) {
    return { error };
  }
}
