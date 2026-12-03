// Single source of truth for the three Career Planner model tiers — the
// backend (aws/lambda/index.mjs) has its own matching CAREER_PLANNER_MODEL_
// COSTS map and is the authoritative one for actually charging credits;
// this is only for display (dropdown, compare table, cost-next-to-Generate).
export const CAREER_PLANNER_MODELS = [
  { id: 'vs_basic', label: 'Vs Basic', cost: 100 },
  { id: 'vs_pro', label: 'Vs Pro', cost: 500 },
  { id: 'vs_max', label: 'Vs Max', cost: 1000 },
];

export function careerPlannerModelInfo(id) {
  return CAREER_PLANNER_MODELS.find((m) => m.id === id) ?? CAREER_PLANNER_MODELS[0];
}

// ₹100 buys 250 credits.
export const CREDITS_PER_RUPEE = 2.5;

// The packs credits are sold in. Google Play can only sell products that
// were defined on Play ahead of time, so the app's free-text "how many
// credits?" box became a pack picker — Razorpay could charge whatever
// number was typed, Play cannot. The rate is unchanged, so the same money
// still buys the same credits.
//
// Kept in step by hand with CREDIT_PACK_RUPEES in aws/lambda/index.mjs,
// which is the authoritative list: the server refuses any amount not on
// it, and derives the credits granted from the price Play actually
// charged rather than from anything the app sends.
export const CREDIT_PACKS = [50, 100, 250, 500].map((rupees) => ({
  rupees,
  credits: Math.round(rupees * CREDITS_PER_RUPEE),
  // Matches the Play product the server publishes for this pack.
  productId: `credits_${rupees}`,
}));
