import { getAwsUsageApi, patchAwsBudgetApi } from './api';

// Mod-only (Settings > AWS). `spendUsd` is this account's actual AWS
// spend so far this month (Cost Explorer, cached server-side up to an
// hour — see getAwsUsage in aws/lambda/index.mjs for why), `budgetUsd` is
// a mod-typed monthly ceiling, and `remainingUsd`/`remainingInr` are just
// budget minus spend — not a real AWS credit balance.
export async function fetchAwsUsage() {
  try {
    const usage = await getAwsUsageApi();
    return { usage, error: null };
  } catch (error) {
    return { usage: null, error };
  }
}

export async function updateAwsBudget(monthlyBudgetUsd) {
  try {
    await patchAwsBudgetApi(monthlyBudgetUsd);
    return { error: null };
  } catch (error) {
    return { error };
  }
}
