import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

// expo-file-system's Directory/File/Paths classes have no web implementation
// (Paths.document throws there) — local career plans are a native-only,
// on-device cache, so every function below short-circuits on web instead of
// touching them.
const SUPPORTED = Platform.OS !== 'web';

// Plans live in the app's own Documents folder — never the shared photo
// gallery — so a plan is never auto-added to gallery. Only the explicit
// "Download flow chart" button (FlowChartView) writes to the gallery.
// Built lazily (not at module scope) so importing this file is safe even
// where SUPPORTED is false.
let _plansDir = null;
function getPlansDir() {
  if (!_plansDir) _plansDir = new Directory(Paths.document, 'CareerPlans');
  return _plansDir;
}

function ensureDir() {
  if (!SUPPORTED) return;
  getPlansDir().create({ idempotent: true, intermediates: true });
}

function makeId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function saveCareerPlanLocally({ title, input, result }) {
  const id = makeId();
  const now = new Date().toISOString();
  const plan = { id, title, input, result, createdAt: now, updatedAt: now };
  if (!SUPPORTED) return plan;
  ensureDir();
  const file = new File(getPlansDir(), `plan-${id}.json`);
  file.create({ overwrite: true });
  file.write(JSON.stringify(plan));
  return plan;
}

export function listLocalCareerPlans() {
  if (!SUPPORTED) return [];
  ensureDir();
  const plans = [];
  for (const entry of getPlansDir().list()) {
    if (!(entry instanceof File) || !entry.name.endsWith('.json')) continue;
    try {
      plans.push(JSON.parse(entry.textSync()));
    } catch {
      // Skip a corrupt/partially-written file rather than fail the whole list.
    }
  }
  plans.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return plans;
}

export function renameLocalCareerPlan(id, newTitle) {
  if (!SUPPORTED) return null;
  const file = new File(getPlansDir(), `plan-${id}.json`);
  if (!file.exists) return null;
  const plan = JSON.parse(file.textSync());
  plan.title = newTitle;
  plan.updatedAt = new Date().toISOString();
  file.write(JSON.stringify(plan));
  return plan;
}

export function deleteLocalCareerPlan(id) {
  if (!SUPPORTED) return;
  const file = new File(getPlansDir(), `plan-${id}.json`);
  if (file.exists) file.delete();
}

export function getLocalCareerPlanStorageStats() {
  if (!SUPPORTED) return { count: 0, totalBytes: 0 };
  ensureDir();
  let count = 0;
  let totalBytes = 0;
  for (const entry of getPlansDir().list()) {
    if (!(entry instanceof File) || !entry.name.endsWith('.json')) continue;
    count += 1;
    totalBytes += entry.info().size || 0;
  }
  return { count, totalBytes };
}

export function clearLocalCareerPlans() {
  if (!SUPPORTED) return;
  for (const entry of getPlansDir().list()) {
    if (entry instanceof File && entry.name.endsWith('.json')) entry.delete();
  }
}
