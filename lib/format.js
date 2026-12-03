// Shared currency formatting — lifted out of AwsUsageDialog.js so the
// revenue dashboard (and anything else) doesn't redeclare it.
export function formatInr(amount) {
  return `₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
