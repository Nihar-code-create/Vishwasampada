import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { query, queryOne } from './db.mjs';
import {
  playConfigured,
  playProductId,
  playPurchaseOptionId,
  obfuscatedAccountId,
  ensurePlayPurchaseOption,
  getPlayPurchase,
  acknowledgePlayPurchase,
} from './play.mjs';
import {
  CognitoIdentityProviderClient,
  AdminInitiateAuthCommand,
  AdminRespondToAuthChallengeCommand,
  AdminDeleteUserCommand,
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { CostExplorerClient, GetCostAndUsageCommand } from '@aws-sdk/client-cost-explorer';

const cognito = new CognitoIdentityProviderClient({});
const s3 = new S3Client({});
// Cost Explorer is only reachable via its us-east-1 endpoint regardless of
// which region the rest of this stack runs in — that's an AWS platform
// restriction, not a choice made here.
const costExplorer = new CostExplorerClient({ region: 'us-east-1' });
const TUTOR_ID_BUCKET = process.env.TUTOR_ID_BUCKET;
const GALLERY_BUCKET = process.env.GALLERY_BUCKET;
const BOOKS_BUCKET = process.env.BOOKS_BUCKET;
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID;
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;
const EMAILJS_SERVICE_ID = process.env.EMAILJS_SERVICE_ID;
const EMAILJS_TEMPLATE_ID = process.env.EMAILJS_TEMPLATE_ID;
const EMAILJS_PUBLIC_KEY = process.env.EMAILJS_PUBLIC_KEY;
const EMAILJS_PRIVATE_KEY = process.env.EMAILJS_PRIVATE_KEY;
// Supports multiple Gemini API keys (e.g. from separate Google accounts,
// for more combined free-tier quota) — set GEMINI_API_KEY for the first one
// and GEMINI_API_KEY_2, GEMINI_API_KEY_3, etc. for the rest; any count
// works, no code change needed to add more. callGeminiForLifePlan tries
// them in this order and falls through to the next on failure.
const GEMINI_API_KEYS = Object.keys(process.env)
  .filter((k) => /^GEMINI_API_KEY(_\d+)?$/.test(k))
  .sort()
  .map((k) => process.env[k])
  .filter(Boolean);
// gemini-2.5-flash was retired for new callers; its suggested replacement,
// gemini-3.8-flash, turned out to be unstable (confirmed directly against
// Google's API: most calls either hung for 20-35s with no response at all,
// or returned a 503 "high demand" error — not something retries fix). It was
// swapped for gemini-3.5-flash, which worked for a while but started showing
// the exact same "high demand" 503s/hangs on 2026-11-28 (confirmed in
// CloudWatch across many of the configured keys at once, which rules out a
// per-key quota problem — 503 is Google's shared model-capacity error, not
// a quota one). Moved to the Flash-Lite tier instead of another plain Flash
// model: it's a separate, lighter capacity pool from the thing that's
// actually been saturated twice now, and Google's own docs recommend it
// specifically for structured JSON output like this one task does.
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
// ₹100 buys 250 credits — kept in sync with constants/careerPlannerModels.js
// on the client (which is display-only; this is the one place that actually
// charges and credits anything).
const CREDITS_PER_RUPEE = 2.5;
const MIN_TOPUP_CREDITS = 25;
const CAREER_PLANNER_MODEL_COSTS = { vs_basic: 100, vs_pro: 500, vs_max: 1000 };
const CAREER_PLANNER_SIGNUP_CREDITS = 250;

// Stands in for the caller in the per-user joins of the public content
// lists below when nobody is signed in. A real uuid rather than null so
// the Data API still sends a UUID-typed parameter (an untyped NULL makes
// Postgres refuse to infer the type); it matches no row, so every
// has_access/gift column comes back false — exactly right for a visitor.
const ANON_USER_ID = '00000000-0000-0000-0000-000000000000';

const ASSIGNABLE_ROLES = ['member', 'mod', 'teacher', 'student', 'cap_tutor', 'team_member', 'special'];
const OCCUPATIONS = ['teacher', 'student', 'school_staff', 'cap_tutor', 'school_director', 'other'];

function json(status, body) {
  return { statusCode: status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

function html(status, body) {
  return { statusCode: status, headers: { 'Content-Type': 'text/html; charset=utf-8' }, body };
}

// Served publicly (no auth) at GET /privacy-policy — this is the URL given
// to Play Console's App content > Privacy policy field. aws/lambda/
// privacy-policy.html is a deploy-time copy of the repo-root one (not the
// canonical source — re-copy it here before zipping whenever the root one
// changes) so the content isn't duplicated inline in this file.
const PRIVACY_POLICY_PATH = fileURLToPath(new URL('./privacy-policy.html', import.meta.url));
let cachedPrivacyPolicyHtml;
function getPrivacyPolicyHtml() {
  if (cachedPrivacyPolicyHtml === undefined) {
    cachedPrivacyPolicyHtml = fs.readFileSync(PRIVACY_POLICY_PATH, 'utf8');
  }
  return cachedPrivacyPolicyHtml;
}

// Mirrors getPrivacyPolicyHtml exactly — served at GET /terms-and-conditions,
// the URL given to Play Console's App content > Terms of Service field (and
// linked from the app's sign-up screen). aws/lambda/terms-and-conditions.html
// is likewise a deploy-time copy of the repo-root one.
const TERMS_PATH = fileURLToPath(new URL('./terms-and-conditions.html', import.meta.url));
let cachedTermsHtml;
function getTermsHtml() {
  if (cachedTermsHtml === undefined) {
    cachedTermsHtml = fs.readFileSync(TERMS_PATH, 'utf8');
  }
  return cachedTermsHtml;
}

// Cognito already verified this token when it issued it, so this just reads
// the sub claim back out — no signature check needed for that.
function decodeJwtSub(token) {
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString('utf8'));
  return payload.sub;
}

// Null means "not restricted"; otherwise a user-facing message for why
// sign-in/refresh is being refused.
async function checkAccountRestriction(userId) {
  const row = await queryOne('select blocked, suspended_until from profiles where id = :userId', { userId });
  if (!row) return null;
  if (row.blocked) return 'Your account has been blocked. Contact support if you think this is a mistake.';
  if (row.suspended_until && new Date(row.suspended_until) > new Date()) {
    return `Your account is suspended until ${new Date(row.suspended_until).toLocaleString()}.`;
  }
  return null;
}

function todayLocalISODate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function daysBetween(fromISODate, toISODate) {
  const from = new Date(`${fromISODate}T00:00:00Z`);
  const to = new Date(`${toISODate}T00:00:00Z`);
  return Math.round((to - from) / 86400000);
}

async function isAdmin(userId) {
  const row = await queryOne('select role from profiles where id = :id', { id: userId });
  return !!row && String(row.role).toLowerCase() === 'mod';
}

// Roles that never pay for content. 'mod' has always been exempt; 'special'
// is a role a mod hands out from the Users page to someone who should have
// the whole library — reading, downloading, videos, bundles, the book cart
// and the shop — without ever reaching a payment sheet.
//
// Deliberately NOT folded into isAdmin: isAdmin answers "may this person
// moderate", and a Special user may not. Every purchase/access path below
// asks this instead, so the two can never drift into each other.
const FREE_ACCESS_ROLES = ['mod', 'special'];

async function hasFreeAccess(userId) {
  if (!userId) return false;
  const row = await queryOne('select role from profiles where id = :id', { id: userId });
  return !!row && FREE_ACCESS_ROLES.includes(String(row.role).toLowerCase());
}

// Mods and team members both handle Consult Psychologist requests; a team
// member otherwise has the same features as a plain member.
async function isTeamMemberOrMod(userId) {
  const row = await queryOne('select role from profiles where id = :id', { id: userId });
  if (!row) return false;
  const role = String(row.role).toLowerCase();
  return role === 'mod' || role === 'team_member';
}

// Mods and CAP educators (role 'cap_tutor') both read Suggestions.
async function isModOrCapTutor(userId) {
  const row = await queryOne('select role from profiles where id = :id', { id: userId });
  if (!row) return false;
  const role = String(row.role).toLowerCase();
  return role === 'mod' || role === 'cap_tutor';
}

// The Users directory (browsing only — actually editing a role/restriction
// or deleting an account still requires isAdmin, checked separately in
// those handlers below) is open to every role except student.
async function canBrowseUsers(userId) {
  const row = await queryOne('select role from profiles where id = :id', { id: userId });
  if (!row) return false;
  return String(row.role).toLowerCase() !== 'student';
}

// ---- route handlers -------------------------------------------------

// Opportunistic "happy birthday" — there's no scheduled job on this backend
// (see NotificationsContext's own comment on why notifications are polled,
// not pushed), so this just checks on every profile load: if today is this
// user's birthday and they haven't already been wished this year, send the
// notification now. Means it lands whenever they next open the app on/after
// their birthday, not necessarily at midnight — see AGENTS discussion.
async function maybeWishBirthday(userId, row) {
  if (!row.date_of_birth) return;
  const today = new Date();
  const dob = new Date(`${row.date_of_birth}T00:00:00Z`);
  if (dob.getUTCMonth() !== today.getUTCMonth() || dob.getUTCDate() !== today.getUTCDate()) return;
  const currentYear = today.getUTCFullYear();
  if (row.last_birthday_wished_year === currentYear) return;

  await query(
    'insert into notifications (sender_id, recipient_id, message) values (:id, :id, :message)',
    { id: userId, message: "🎉 Happy birthday! Wishing you a wonderful day." }
  );
  await query('update profiles set last_birthday_wished_year = :y where id = :id', { y: currentYear, id: userId });
}

async function getProfile(userId) {
  const row = await queryOne(
    `select id, full_name, role, pfp_number, pfp_key, mobile_number, country, state, city, strict_mode_enabled,
            occupation, school_id, school_name, school_area, school_class, roll_number, tutor_status, is_public,
            date_of_birth, last_birthday_wished_year, username, director_display_name, director_school_name
     from profiles where id = :id`,
    { id: userId }
  );
  if (!row) return json(404, { error: 'Profile not found' });
  await maybeWishBirthday(userId, row);
  const pfp_url = row.pfp_key
    ? await getSignedUrl(s3, new GetObjectCommand({ Bucket: GALLERY_BUCKET, Key: row.pfp_key }), { expiresIn: 3600 })
    : null;
  return json(200, { ...row, pfp_url });
}

// Tappable anywhere an Avatar represents another user — full details only
// if that profile is public, the viewer is the owner, or the viewer is a
// mod; otherwise just enough to render an Avatar + name.
async function getUserProfile(userId, targetId) {
  const row = await queryOne(
    `select id, full_name, role, pfp_number, pfp_key, mobile_number, country, state, city, school_name, is_public
     from profiles where id = :id`,
    { id: targetId }
  );
  if (!row) return json(404, { error: 'Profile not found' });
  const pfpUrl = row.pfp_key
    ? await getSignedUrl(s3, new GetObjectCommand({ Bucket: GALLERY_BUCKET, Key: row.pfp_key }), { expiresIn: 3600 })
    : null;

  // Making a profile "public" was never meant to publish a phone number,
  // but this used to hand `mobileNumber` to any signed-in viewer — and
  // is_public defaults to true, so that was everyone's number by default.
  // Only the owner and mods see it now; the public/private switch still
  // governs the rest.
  const isSelf = targetId === userId;
  const isMod = await isAdmin(userId);
  const canSeeContact = isSelf || isMod;
  const canSeeFull = row.is_public || canSeeContact;
  if (!canSeeFull) {
    return json(200, { profile: { id: row.id, fullName: row.full_name, pfpNumber: row.pfp_number, pfpUrl, isPublic: false } });
  }
  return json(200, {
    profile: {
      id: row.id,
      fullName: row.full_name,
      pfpNumber: row.pfp_number,
      pfpUrl,
      mobileNumber: canSeeContact ? row.mobile_number : null,
      country: row.country,
      state: row.state,
      city: row.city,
      schoolName: row.school_name,
      role: row.role,
      isPublic: row.is_public,
    },
  });
}

async function createProfile(userId, email, body) {
  await query('insert into users (id, email) values (:id, :email) on conflict (id) do nothing', { id: userId, email });
  await query(
    `insert into profiles (id, full_name, mobile_number, country, state, city, role)
     values (:id, :fullName, :mobileNumber, :country, :state, :city, 'member')
     on conflict (id) do nothing`,
    {
      id: userId,
      fullName: body.fullName ?? null,
      mobileNumber: body.mobileNumber ?? null,
      country: body.country ?? null,
      state: body.state ?? null,
      city: body.city ?? null,
    }
  );
  return json(201, { ok: true });
}

// Case-insensitive uniqueness is also enforced at the DB level (a unique
// index on lower(username)), but checked here first so a taken username
// comes back as a clean 409 with a real message instead of a raw
// constraint-violation error bubbling out of the update below.
async function validateUsername(userId, rawUsername) {
  const username = String(rawUsername || '').trim();
  if (!username) return { error: json(400, { error: 'Username is required' }) };
  if (/\s/.test(username)) return { error: json(400, { error: "Username can't contain spaces" }) };
  if (username.length > 32) return { error: json(400, { error: 'Username must be 32 characters or fewer' }) };
  const existing = await queryOne(
    'select id from profiles where lower(username) = lower(:username) and id != :id',
    { username, id: userId }
  );
  if (existing) return { error: json(409, { error: 'That username is already taken' }) };
  return { username };
}

async function patchProfile(userId, body) {
  if ('username' in body) {
    const { username, error } = await validateUsername(userId, body.username);
    if (error) return error;
    body = { ...body, username };
  }

  const sets = [];
  const params = { id: userId };
  const map = {
    fullName: 'full_name',
    mobileNumber: 'mobile_number',
    country: 'country',
    state: 'state',
    city: 'city',
    pfpNumber: 'pfp_number',
    strictModeEnabled: 'strict_mode_enabled',
    schoolId: 'school_id',
    schoolName: 'school_name',
    schoolArea: 'school_area',
    schoolClass: 'school_class',
    rollNumber: 'roll_number',
    isPublic: 'is_public',
    dateOfBirth: 'date_of_birth',
    username: 'username',
    directorDisplayName: 'director_display_name',
    directorSchoolName: 'director_school_name',
  };
  for (const [key, column] of Object.entries(map)) {
    if (key in body) {
      sets.push(`${column} = :${key}`);
      params[key] = body[key];
    }
  }
  // Picking a numbered preset always drops a previously-uploaded custom
  // photo, so the two stay mutually exclusive (see uploadProfilePhoto).
  if ('pfpNumber' in body) sets.push('pfp_key = null');
  if (sets.length === 0) return json(400, { error: 'No fields to update' });
  await query(`update profiles set ${sets.join(', ')} where id = :id`, params);
  return json(200, { ok: true });
}

async function getStreak(userId) {
  const row = await queryOne('select current_streak, last_streak_date from profiles where id = :id', { id: userId });
  if (!row) return json(404, { error: 'Profile not found' });
  const today = todayLocalISODate();
  if (!row.last_streak_date) return json(200, { streak: 0 });
  const gap = daysBetween(row.last_streak_date, today);
  if (gap > 1) return json(200, { streak: 0 });
  return json(200, { streak: row.current_streak ?? 0 });
}

async function recordWin(userId) {
  const today = todayLocalISODate();
  const row = await queryOne('select current_streak, last_streak_date from profiles where id = :id', { id: userId });
  if (!row) return json(404, { error: 'Profile not found' });
  if (row.last_streak_date === today) {
    return json(200, { streak: row.current_streak ?? 0, alreadyWonToday: true });
  }
  const nextStreak = row.last_streak_date && daysBetween(row.last_streak_date, today) === 1
    ? (row.current_streak ?? 0) + 1
    : 1;
  await query('update profiles set current_streak = :s, last_streak_date = :d where id = :id', {
    s: nextStreak, d: today, id: userId,
  });
  return json(200, { streak: nextStreak, alreadyWonToday: false });
}

async function getStrictModeApps(userId) {
  const { rows } = await query(
    `select id, package_name, app_label, daily_limit_minutes, restricted from strict_mode_apps
     where user_id = :id order by created_at asc`,
    { id: userId }
  );
  return json(200, { data: rows });
}

async function addStrictModeApp(userId, body) {
  const row = await queryOne(
    `insert into strict_mode_apps (user_id, package_name, app_label, daily_limit_minutes)
     values (:userId, :packageName, :appLabel, :dailyLimitMinutes)
     on conflict (user_id, package_name) do update set
       app_label = excluded.app_label, daily_limit_minutes = excluded.daily_limit_minutes, restricted = false
     returning id, package_name, app_label, daily_limit_minutes, restricted`,
    { userId, packageName: body.packageName, appLabel: body.appLabel, dailyLimitMinutes: body.dailyLimitMinutes }
  );
  return json(201, { data: row });
}

async function updateStrictModeApp(userId, id, body) {
  // Setting a restricted flag and setting a daily limit are mutually
  // exclusive actions from the UI (picking a time always means "not fully
  // blocked"), so which key is present in the body picks the branch.
  if ('restricted' in body) {
    await query('update strict_mode_apps set restricted = :r where id = :id and user_id = :userId', {
      r: !!body.restricted, id, userId,
    });
    return json(200, { ok: true });
  }
  await query(
    'update strict_mode_apps set daily_limit_minutes = :m, restricted = false where id = :id and user_id = :userId',
    { m: body.dailyLimitMinutes, id, userId }
  );
  return json(200, { ok: true });
}

async function deleteStrictModeApp(userId, id) {
  await query('delete from strict_mode_apps where id = :id and user_id = :userId', { id, userId });
  return json(200, { ok: true });
}

async function getStrictModePin(userId) {
  const row = await queryOne('select strict_mode_pin from profiles where id = :id', { id: userId });
  return json(200, { hasPin: !!row?.strict_mode_pin });
}

async function setStrictModePin(userId, pin) {
  await query('update profiles set strict_mode_pin = :pin where id = :id', { pin, id: userId });
  return json(200, { ok: true });
}

async function verifyStrictModePin(userId, pin) {
  const row = await queryOne('select strict_mode_pin from profiles where id = :id', { id: userId });
  const valid = !!row?.strict_mode_pin && row.strict_mode_pin === pin;
  return json(200, { valid });
}

// Resolves pfp_key -> pfp_url only for the rows that actually have one set
// (most won't), rather than an S3 call per row regardless.
async function withPfpUrls(rows) {
  return Promise.all(rows.map(async (r) => {
    const { pfp_key, ...rest } = r;
    return {
      ...rest,
      pfp_url: pfp_key
        ? await getSignedUrl(s3, new GetObjectCommand({ Bucket: GALLERY_BUCKET, Key: pfp_key }), { expiresIn: 3600 })
        : null,
    };
  }));
}

async function listUsers(qs) {
  const search = (qs?.query || '').trim();
  const { rows } = search
    ? await query(
        `select id, full_name, pfp_number, pfp_key from profiles where full_name ilike :q order by full_name asc limit 50`,
        { q: `%${search}%` }
      )
    : await query(`select id, full_name, pfp_number, pfp_key from profiles order by full_name asc limit 50`);
  return json(200, { users: await withPfpUrls(rows) });
}

async function listAdminUsers(userId, qs) {
  if (!(await canBrowseUsers(userId))) return json(403, { error: 'Forbidden' });
  const mod = await isAdmin(userId);
  const search = (qs?.query || '').trim();
  // Searching by email is mod-only: for everyone else it would be an
  // account-enumeration oracle ("is this address registered?") against a
  // field they are not even allowed to read back.
  const matchClause = mod
    ? 'p.full_name ilike :q or u.email ilike :q or p.username ilike :q'
    : 'p.full_name ilike :q or p.username ilike :q';
  const columns = `u.id, u.email, p.full_name, p.username, p.role, p.pfp_number, p.pfp_key, p.mobile_number,
                   p.country, p.state, p.city, p.is_public, p.blocked, p.suspended_until`;
  const { rows } = search
    ? await query(
        `select ${columns}
         from users u join profiles p on p.id = u.id
         where ${matchClause}
         order by p.full_name asc limit 500`,
        { q: `%${search}%` }
      )
    : await query(
        `select ${columns}
         from users u join profiles p on p.id = u.id
         order by p.full_name asc limit 500`
      );
  // What a non-mod is allowed to take away from the directory. Previously
  // only `email` was withheld, which meant any signed-in account — the
  // default role is 'member', so in practice every account — could page
  // through 500 rows of other people's phone numbers and home cities. That
  // is an unauthorised disclosure of personal contact data under Play's
  // User Data policy, and it leaked regardless of the profile-visibility
  // toggle the Account page offers.
  //
  // Now: mobile numbers never leave the server for anyone but a mod (no
  // feature in the app needs another member's phone number), and the
  // coarse location fields follow the same `is_public` switch that
  // getUserProfile already honours, instead of ignoring it.
  const scrubbed = mod
    ? rows
    : rows.map(({ is_public, ...r }) => ({
        ...r,
        email: null,
        mobile_number: null,
        country: is_public ? r.country : null,
        state: is_public ? r.state : null,
        city: is_public ? r.city : null,
      }));
  return json(200, { users: await withPfpUrls(scrubbed) });
}

async function updateUserRole(userId, targetId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const role = String(body.role || '').trim().toLowerCase();
  if (!ASSIGNABLE_ROLES.includes(role)) return json(400, { error: 'Invalid role' });
  await query('update profiles set role = :role where id = :id', { role, id: targetId });
  return json(200, { ok: true });
}

const MAX_SUSPEND_HOURS = 24 * 365; // a sanity ceiling, not a real limit a mod would hit

// type 'none' lifts whatever restriction is active; 'block' is permanent;
// 'suspend' needs a positive `hours` and just lapses on its own once that
// time passes — see checkAccountRestriction, which is the only place that
// actually reads these two columns back.
async function updateUserRestriction(userId, targetId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  if (targetId === userId) return json(400, { error: 'You cannot restrict your own account' });

  const type = String(body.type || '').trim().toLowerCase();
  if (!['none', 'block', 'suspend'].includes(type)) return json(400, { error: 'Invalid restriction type' });

  const target = await queryOne('select 1 from users where id = :id', { id: targetId });
  if (!target) return json(404, { error: 'User not found' });

  if (type === 'none') {
    await query('update profiles set blocked = false, suspended_until = null where id = :id', { id: targetId });
    return json(200, { ok: true });
  }
  if (type === 'block') {
    await query('update profiles set blocked = true, suspended_until = null where id = :id', { id: targetId });
    return json(200, { ok: true });
  }

  const hours = Number(body.hours);
  if (!Number.isFinite(hours) || hours <= 0 || hours > MAX_SUSPEND_HOURS) {
    return json(400, { error: 'Enter a valid number of hours to suspend for' });
  }
  const suspendedUntil = new Date(Date.now() + hours * 3600 * 1000).toISOString();
  await query(
    'update profiles set blocked = false, suspended_until = :suspendedUntil::timestamptz where id = :id',
    { suspendedUntil, id: targetId }
  );
  return json(200, { ok: true, suspendedUntil });
}

async function deleteAdminUser(userId, targetId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  if (targetId === userId) return json(400, { error: 'Use Account settings to delete your own account' });

  const target = await queryOne('select email from users where id = :id', { id: targetId });
  if (!target) return json(404, { error: 'User not found' });

  // profiles/notifications/strict_mode_apps all cascade from users, but we
  // delete profiles explicitly first (same pattern as the self-service
  // deleteAccount flow) so a Cognito failure below can't leave a profile
  // pointing at a users row that's about to disappear anyway.
  await query('delete from profiles where id = :id', { id: targetId });
  await query('delete from users where id = :id', { id: targetId });
  try {
    await cognito.send(new AdminDeleteUserCommand({
      UserPoolId: process.env.COGNITO_USER_POOL_ID,
      Username: target.email,
    }));
  } catch (err) {
    if (err.name !== 'UserNotFoundException') throw err;
  }
  return json(200, { ok: true });
}

async function listTutorRequests(userId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const { rows } = await query(
    `select u.id, u.email, p.full_name, p.mobile_number, p.school_name, p.tutor_status,
            p.tutor_id_photo_key, p.tutor_requested_at
     from profiles p join users u on u.id = p.id
     where p.tutor_status is not null
     order by p.tutor_requested_at desc nulls last limit 200`
  );
  const requests = await Promise.all(rows.map(async (r) => ({
    id: r.id,
    email: r.email,
    fullName: r.full_name,
    mobileNumber: r.mobile_number,
    schoolName: r.school_name,
    status: r.tutor_status,
    requestedAt: r.tutor_requested_at,
    idPhotoUrl: r.tutor_id_photo_key
      ? await getSignedUrl(s3, new GetObjectCommand({ Bucket: TUTOR_ID_BUCKET, Key: r.tutor_id_photo_key }), { expiresIn: 900 })
      : null,
  })));
  return json(200, { requests });
}

async function reviewTutorRequest(userId, targetId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const action = String(body.action || '').trim().toLowerCase();
  if (!['verify', 'deny'].includes(action)) return json(400, { error: 'Invalid action' });

  const row = await queryOne('select tutor_status from profiles where id = :id', { id: targetId });
  if (!row || row.tutor_status === null) return json(404, { error: 'Tutor request not found' });

  if (action === 'verify') {
    await query(
      `update profiles set tutor_status = 'verified', role = 'cap_tutor' where id = :id`,
      { id: targetId }
    );
  } else {
    await query(`update profiles set tutor_status = 'denied' where id = :id`, { id: targetId });
  }
  return json(200, { ok: true });
}

async function listNotifications(userId) {
  // A broadcast (recipient_id is null) only reaches this viewer if neither
  // filter column is set, or each set filter matches their own profile —
  // see the migration comment on notifications.target_occupation/
  // target_school_id for what null vs. set means on each side.
  const self = await queryOne('select occupation, school_id from profiles where id = :id', { id: userId });
  const { rows: notifications } = await query(
    `select id, message, created_at, recipient_id, sender_id from notifications
     where recipient_id = :id
        or (
          recipient_id is null
          and (target_occupation is null or target_occupation = :occupation)
          and (target_school_id is null or target_school_id = :schoolId)
        )
     order by created_at desc limit 100`,
    { id: userId, occupation: self?.occupation ?? null, schoolId: self?.school_id ?? null }
  );
  const { rows: reads } = await query('select notification_id from notification_reads where user_id = :id', { id: userId });
  const readIds = new Set(reads.map((r) => r.notification_id));
  return json(200, { notifications: notifications.map((n) => ({ ...n, read: readIds.has(n.id) })) });
}

// Direct (non-broadcast) notifications this admin has personally sent to a
// specific user — broadcasts already show up in their own inbox via
// listNotifications (recipient_id is null matches everyone), so this is
// deliberately scoped to recipient_id is not null rather than "everything
// this admin ever sent."
async function listSentNotifications(userId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const { rows: notifications } = await query(
    `select n.id, n.message, n.created_at, n.recipient_id, n.sender_id, p.full_name as recipient_name
     from notifications n
     left join profiles p on p.id = n.recipient_id
     where n.sender_id = :id and n.recipient_id is not null
     order by n.created_at desc limit 100`,
    { id: userId }
  );
  return json(200, { notifications });
}

async function sendNotification(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const targetOccupation = body.targetOccupation ? String(body.targetOccupation).trim().toLowerCase() : null;
  if (targetOccupation && !OCCUPATIONS.includes(targetOccupation)) {
    return json(400, { error: 'Invalid target occupation' });
  }
  // A specific recipient is always exactly that one person — the
  // occupation/school filters only ever narrow a broadcast, so they're
  // dropped rather than silently ignored when recipientId is set.
  const recipientId = body.recipientId ?? null;
  const targetSchoolId = recipientId ? null : (body.targetSchoolId ?? null);

  await query(
    `insert into notifications (sender_id, recipient_id, message, target_occupation, target_school_id)
     values (:sender, :recipient, :message, :targetOccupation, :targetSchoolId)`,
    {
      sender: userId,
      recipient: recipientId,
      message: body.message,
      targetOccupation: recipientId ? null : targetOccupation,
      targetSchoolId,
    }
  );
  return json(201, { ok: true });
}

async function markNotificationRead(userId, id) {
  await query(
    `insert into notification_reads (notification_id, user_id) values (:id, :userId)
     on conflict (notification_id, user_id) do nothing`,
    { id, userId }
  );
  return json(200, { ok: true });
}

async function updateNotification(userId, id, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  await query('update notifications set message = :message where id = :id', { message: body.message, id });
  return json(200, { ok: true });
}

async function deleteNotification(userId, id) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  await query('delete from notifications where id = :id', { id });
  return json(200, { ok: true });
}

async function clearAllNotifications(userId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  await query('delete from notifications', {});
  return json(200, { ok: true });
}

// Any signed-in user can send a Consult Psychologist request — the
// requester's own account identifies who it's from (for the avatar shown
// to team members/mods), while the form fields are who actually needs the
// consultation, which isn't necessarily the requester themselves.
async function createConsultRequest(userId, body) {
  const fullName = String(body.fullName || '').trim();
  const mobileNumber = String(body.mobileNumber || '').trim();
  const problem = String(body.problem || '').trim();
  if (!fullName || !mobileNumber || !problem) return json(400, { error: 'Name, mobile number and problem are required' });

  await query(
    `insert into consult_requests (requested_by, full_name, mobile_number, problem)
     values (:userId, :fullName, :mobileNumber, :problem)`,
    { userId, fullName, mobileNumber, problem }
  );
  return json(201, { ok: true });
}

// Every team member and mod sees every request until they personally clear
// it — clearing (consult_request_clears) only removes it from that one
// recipient's own list.
async function listConsultRequests(userId) {
  if (!(await isTeamMemberOrMod(userId))) return json(403, { error: 'Forbidden' });
  const { rows } = await query(
    `select c.id, c.requested_by, c.full_name, c.mobile_number, c.problem, c.created_at,
            p.pfp_number, p.pfp_key
     from consult_requests c
     join profiles p on p.id = c.requested_by
     where not exists (
       select 1 from consult_request_clears x where x.request_id = c.id and x.user_id = :userId
     )
     order by c.created_at desc
     limit 200`,
    { userId }
  );
  return json(200, { requests: await withPfpUrls(rows) });
}

async function clearConsultRequest(userId, id) {
  if (!(await isTeamMemberOrMod(userId))) return json(403, { error: 'Forbidden' });
  await query(
    `insert into consult_request_clears (request_id, user_id) values (:id, :userId)
     on conflict (request_id, user_id) do nothing`,
    { id, userId }
  );
  return json(200, { ok: true });
}

// Any signed-in user can submit a suggestion; only mods and CAP educators
// can read the list (see isModOrCapTutor). Every mod/educator sees every
// suggestion until they personally clear it — same per-recipient
// dismissal pattern as consult_request_clears, not a delete.
async function createSuggestion(userId, body) {
  const message = String(body.message || '').trim();
  if (!message) return json(400, { error: 'A message is required' });
  await query('insert into suggestions (user_id, message) values (:userId, :message)', { userId, message });
  return json(201, { ok: true });
}

async function listSuggestions(userId) {
  if (!(await isModOrCapTutor(userId))) return json(403, { error: 'Forbidden' });
  const { rows } = await query(
    `select s.id, s.message, s.created_at, p.full_name
     from suggestions s
     join profiles p on p.id = s.user_id
     where not exists (
       select 1 from suggestion_clears x where x.suggestion_id = s.id and x.user_id = :userId
     )
     order by s.created_at desc
     limit 200`,
    { userId }
  );
  return json(200, { suggestions: rows });
}

// ---- content reports ----------------------------------------------
//
// The in-app "report this" channel behind ReportContentDialog. Play's
// generative-AI policy requires an in-app way to flag offensive
// AI-generated output (the Career Planner renders whatever Gemini
// returns), and its user-generated-content rules expect the same for
// profiles one user can see of another. Both land here.
//
// Modelled on suggestions above: mods see everything until they
// personally clear it, and clearing never deletes the row.

const REPORT_SUBJECT_TYPES = ['career_plan', 'user'];
const REPORT_REASONS = ['offensive', 'harmful', 'inaccurate', 'spam', 'other'];
const REPORT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function createReport(userId, body) {
  const subjectType = String(body.subjectType || '').trim();
  if (!REPORT_SUBJECT_TYPES.includes(subjectType)) {
    return json(400, { error: 'Unknown report subject' });
  }
  const reason = String(body.reason || '').trim();
  if (!REPORT_REASONS.includes(reason)) {
    return json(400, { error: 'Please choose a reason for this report' });
  }
  // subject_id is a uuid column, so anything that is not one has to
  // become null rather than be handed to the Data API as a bad cast.
  // A report with no id is still worth keeping: the excerpt below is
  // what a mod actually reads.
  const rawSubjectId = String(body.subjectId || '').trim();
  const subjectId = REPORT_UUID_RE.test(rawSubjectId) ? rawSubjectId : null;
  const details = String(body.details || '').trim().slice(0, 2000) || null;
  const subjectExcerpt = String(body.subjectExcerpt || '').trim().slice(0, 4000) || null;

  await query(
    `insert into content_reports (reporter_id, subject_type, subject_id, reason, details, subject_excerpt)
     values (:reporterId, :subjectType, :subjectId, :reason, :details, :subjectExcerpt)`,
    { reporterId: userId, subjectType, subjectId, reason, details, subjectExcerpt }
  );
  return json(201, { ok: true });
}

async function listReports(userId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const { rows } = await query(
    `select r.id, r.subject_type, r.subject_id, r.reason, r.details, r.subject_excerpt, r.created_at,
            p.full_name
     from content_reports r
     join profiles p on p.id = r.reporter_id
     where not exists (
       select 1 from content_report_clears x where x.report_id = r.id and x.user_id = :userId
     )
     order by r.created_at desc
     limit 200`,
    { userId }
  );
  return json(200, { reports: rows });
}

async function clearReport(userId, id) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  await query(
    `insert into content_report_clears (report_id, user_id) values (:id, :userId)
     on conflict (report_id, user_id) do nothing`,
    { id, userId }
  );
  return json(200, { ok: true });
}

async function clearSuggestion(userId, id) {
  if (!(await isModOrCapTutor(userId))) return json(403, { error: 'Forbidden' });
  await query(
    `insert into suggestion_clears (suggestion_id, user_id) values (:id, :userId)
     on conflict (suggestion_id, user_id) do nothing`,
    { id, userId }
  );
  return json(200, { ok: true });
}

// Any signed-in user can view the gallery; only a mod can add to, remove
// from, or reorder it (see isAdmin — mods are the only role that gate holds
// true for).
async function listGalleryPhotos() {
  const { rows } = await query(
    `select id, s3_key, uploaded_by, created_at from gallery_photos order by position asc, created_at desc limit 200`
  );
  const photos = await Promise.all(rows.map(async (r) => ({
    id: r.id,
    uploadedBy: r.uploaded_by,
    createdAt: r.created_at,
    url: await getSignedUrl(s3, new GetObjectCommand({ Bucket: GALLERY_BUCKET, Key: r.s3_key }), { expiresIn: 3600 }),
  })));
  return json(200, { photos });
}

async function uploadGalleryPhoto(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  if (!body.imageBase64) return json(400, { error: 'imageBase64 is required' });

  const key = await uploadGalleryImage(userId, body.imageBase64, body.mimeType);
  // One below the current front of the list, so a freshly uploaded photo —
  // or each photo in a multi-select batch, uploaded one request at a time —
  // always lands at the very front, newest last.
  const { min } = await queryOne('select coalesce(min(position), 0) as min from gallery_photos');
  const row = await queryOne(
    `insert into gallery_photos (s3_key, uploaded_by, position) values (:key, :userId, :position)
     returning id, s3_key, uploaded_by, created_at`,
    { key, userId, position: min - 1 }
  );
  const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: GALLERY_BUCKET, Key: row.s3_key }), { expiresIn: 3600 });
  return json(201, { photo: { id: row.id, uploadedBy: row.uploaded_by, createdAt: row.created_at, url } });
}

// Mod drags photos into a new order in the Gallery tab's grid (see
// GalleryPage's long-press reorder). Mirrors reorderServices: the full set
// of ids must match exactly, or the client's view is stale and should
// refetch before retrying.
async function reorderGalleryPhotos(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const orderedIds = Array.isArray(body.orderedIds) ? body.orderedIds.map(String) : [];
  if (orderedIds.length === 0) return json(400, { error: 'orderedIds is required' });

  const { rows } = await query('select id from gallery_photos');
  const existingIds = new Set(rows.map((r) => r.id));
  const isExactMatch = orderedIds.length === existingIds.size && orderedIds.every((id) => existingIds.has(id));
  if (!isExactMatch) return json(409, { error: 'The gallery changed — reload and try again.' });

  await Promise.all(
    orderedIds.map((id, index) => query('update gallery_photos set position = :position where id = :id', { position: index, id }))
  );
  return json(200, { ok: true });
}

async function deleteGalleryPhoto(userId, photoId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const row = await queryOne('select s3_key from gallery_photos where id = :id', { id: photoId });
  if (!row) return json(404, { error: 'Photo not found' });

  await query('delete from gallery_photos where id = :id', { id: photoId });
  try {
    await s3.send(new DeleteObjectCommand({ Bucket: GALLERY_BUCKET, Key: row.s3_key }));
  } catch (err) {
    // The DB row is the source of truth for listing — an S3 object that
    // fails to delete (or is already gone) just leaks storage, harmlessly.
    console.error('deleteGalleryPhoto: failed to delete S3 object', err);
  }
  return json(200, { ok: true });
}

// ---- home banner ----------------------------------------------------
// A single mod-managed banner shown below the streak chip on Home to every
// signed-in user while now() is inside [starts_at, ends_at). Uploading a
// new one always replaces whatever's currently stored, so at most one row
// ever exists — see deleteExistingHomeBanner.

async function uploadHomeBannerImage(base64, mimeType) {
  if (!GALLERY_BUCKET) throw new Error('GALLERY_BUCKET is not configured');
  const ext = mimeType?.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
  const key = `home-banners/${Date.now()}.${ext}`;
  await s3.send(new PutObjectCommand({
    Bucket: GALLERY_BUCKET,
    Key: key,
    Body: Buffer.from(base64, 'base64'),
    ContentType: mimeType || 'image/jpeg',
  }));
  return key;
}

async function deleteExistingHomeBanner() {
  const existing = await queryOne('select id, s3_key from home_banner limit 1');
  if (!existing) return;
  await query('delete from home_banner where id = :id', { id: existing.id });
  try {
    await s3.send(new DeleteObjectCommand({ Bucket: GALLERY_BUCKET, Key: existing.s3_key }));
  } catch (err) {
    console.error('deleteExistingHomeBanner: failed to delete S3 object', err);
  }
}

// 12h/24h always start counting from now; only 'custom' accepts a
// days/hours/minutes duration and (optionally) a specific startAt to
// schedule the counter rather than starting it immediately.
function computeBannerWindow(body) {
  const mode = String(body.durationMode || '').trim();
  let durationMs;
  let startsAt = new Date();

  if (mode === '12h') {
    durationMs = 12 * 60 * 60 * 1000;
  } else if (mode === '24h') {
    durationMs = 24 * 60 * 60 * 1000;
  } else if (mode === 'custom') {
    const days = Number(body.days) || 0;
    const hours = Number(body.hours) || 0;
    const minutes = Number(body.minutes) || 0;
    durationMs = ((days * 24 + hours) * 60 + minutes) * 60 * 1000;
    if (body.startAt) {
      startsAt = new Date(body.startAt);
      if (Number.isNaN(startsAt.getTime())) return { error: 'Invalid start time' };
    }
  } else {
    return { error: 'Invalid duration mode' };
  }

  if (!Number.isFinite(durationMs) || durationMs <= 0) return { error: 'Choose a duration greater than zero' };
  return { startsAt, endsAt: new Date(startsAt.getTime() + durationMs) };
}

// Any signed-in user — only returns a banner currently inside its display
// window; a scheduled-for-later or already-expired row stays invisible
// here (see getHomeBannerAdmin, which the mod's dialog uses instead).
async function getHomeBanner() {
  const row = await queryOne(
    `select id, s3_key, starts_at, ends_at from home_banner
     where now() >= starts_at and now() < ends_at
     limit 1`
  );
  if (!row) return json(200, { banner: null });
  const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: GALLERY_BUCKET, Key: row.s3_key }), { expiresIn: 3600 });
  return json(200, { banner: { id: row.id, url, startsAt: row.starts_at, endsAt: row.ends_at } });
}

// Mod-only — returns the current row regardless of its time window, so the
// Give an Update dialog can show (and let the mod replace/delete) one
// that's scheduled for later or has quietly already expired.
async function getHomeBannerAdmin(userId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const row = await queryOne('select id, s3_key, starts_at, ends_at, created_at from home_banner limit 1');
  if (!row) return json(200, { banner: null });
  const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: GALLERY_BUCKET, Key: row.s3_key }), { expiresIn: 3600 });
  return json(200, { banner: { id: row.id, url, startsAt: row.starts_at, endsAt: row.ends_at, createdAt: row.created_at } });
}

async function createHomeBanner(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  if (!body.imageBase64) return json(400, { error: 'An image is required' });

  const { startsAt, endsAt, error } = computeBannerWindow(body);
  if (error) return json(400, { error });

  const key = await uploadHomeBannerImage(body.imageBase64, body.mimeType);
  await deleteExistingHomeBanner();
  const row = await queryOne(
    `insert into home_banner (s3_key, starts_at, ends_at, created_by)
     values (:key, :startsAt::timestamptz, :endsAt::timestamptz, :userId)
     returning id, s3_key, starts_at, ends_at, created_at`,
    { key, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), userId }
  );
  const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: GALLERY_BUCKET, Key: row.s3_key }), { expiresIn: 3600 });
  return json(201, { banner: { id: row.id, url, startsAt: row.starts_at, endsAt: row.ends_at, createdAt: row.created_at } });
}

async function deleteHomeBanner(userId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  await deleteExistingHomeBanner();
  return json(200, { ok: true });
}

// ---- director quotes --------------------------------------------------
// School directors (occupation = 'school_director', self-declared at
// sign-up like teacher/school_staff — no mod approval needed) can deploy a
// quotation into a shared FIFO queue; one gets promoted to "today's quote"
// per calendar day, oldest submission first. A quote only ever gets one
// turn: once its day is over, it's deleted from the database and the next
// one in the queue is pushed up to take its place. A director can also
// edit or delete any of their own queued quotes (including today's) before
// that happens. See the schema.sql comment on
// director_quotes/director_quote_schedule for the full shape.

async function isDirector(userId) {
  const row = await queryOne('select occupation from profiles where id = :id', { id: userId });
  return !!row && String(row.occupation).toLowerCase() === 'school_director';
}

// The only writer of director_quote_schedule. Idempotent and safe under
// concurrent callers: it only ever inserts today's row once (ON CONFLICT DO
// NOTHING), so two requests racing to be "first to ask today" both end up
// agreeing on whichever one actually won the insert.
//
// Each quote gets exactly one turn: the first time anyone asks on a new
// calendar day (no schedule row for `today` yet), whichever quote was
// showing most recently has now finished its day, so it's deleted from
// director_quotes — cascading to its own director_quote_schedule row —
// before the next quote in the queue is picked to take its place.
async function getOrAssignTodaysDirectorQuote() {
  const today = todayLocalISODate();
  const existing = await queryOne(
    `select dq.id, dq.display_name, dq.school_name, dq.quote_text
     from director_quote_schedule s join director_quotes dq on dq.id = s.quote_id
     where s.shown_date = :today`,
    { today }
  );
  if (existing) return existing;

  const { rows: queue } = await query(
    `select id, display_name, school_name, quote_text from director_quotes order by submitted_at asc`
  );

  const last = await queryOne('select quote_id from director_quote_schedule order by shown_date desc limit 1');
  let lastIndex = -1;
  if (last) {
    lastIndex = queue.findIndex((q) => q.id === last.quote_id);
    await query('delete from director_quotes where id = :id', { id: last.quote_id });
    if (lastIndex !== -1) queue.splice(lastIndex, 1);
  }
  if (queue.length === 0) return null;

  const chosen = queue[lastIndex === -1 ? 0 : lastIndex % queue.length];

  await query(
    `insert into director_quote_schedule (shown_date, quote_id) values (:today, :quoteId)
     on conflict (shown_date) do nothing`,
    { today, quoteId: chosen.id }
  );
  return await queryOne(
    `select dq.id, dq.display_name, dq.school_name, dq.quote_text
     from director_quote_schedule s join director_quotes dq on dq.id = s.quote_id
     where s.shown_date = :today`,
    { today }
  );
}

// Any signed-in user — the Home quote card falls back to the static
// rotation (constants/quotes.js) client-side whenever this comes back null.
async function getQuoteOfDay() {
  const quote = await getOrAssignTodaysDirectorQuote();
  if (!quote) return json(200, { quote: null });
  return json(200, { quote: { text: quote.quote_text, displayName: quote.display_name, schoolName: quote.school_name } });
}

// A director's own queue: every quote they've ever deployed, each with how
// many days until its next turn (0 = showing today). Resolves today's slot
// first so currentIndex below is always valid whenever the queue isn't empty.
async function listMyDirectorQuotes(userId) {
  if (!(await isDirector(userId))) return json(403, { error: 'Forbidden' });

  const todays = await getOrAssignTodaysDirectorQuote();
  const { rows: queue } = await query('select id from director_quotes order by submitted_at asc');
  const n = queue.length;
  const currentIndex = todays ? queue.findIndex((q) => q.id === todays.id) : -1;

  const { rows: mine } = await query(
    'select id, quote_text, submitted_at from director_quotes where user_id = :userId order by submitted_at asc',
    { userId }
  );
  const quotes = mine.map((q) => {
    const myIndex = queue.findIndex((x) => x.id === q.id);
    let daysUntilShown = null;
    if (currentIndex !== -1) {
      daysUntilShown = myIndex >= currentIndex ? myIndex - currentIndex : n - currentIndex + myIndex;
    }
    return { id: q.id, quoteText: q.quote_text, submittedAt: q.submitted_at, daysUntilShown };
  });
  return json(200, { quotes });
}

async function createDirectorQuote(userId, body) {
  const self = await queryOne(
    'select occupation, director_display_name, director_school_name from profiles where id = :id',
    { id: userId }
  );
  if (!self || String(self.occupation).toLowerCase() !== 'school_director') return json(403, { error: 'Forbidden' });
  if (!self.director_display_name || !self.director_school_name) {
    return json(400, { error: 'Save your display name and school first' });
  }
  const quoteText = String(body.quoteText || '').trim();
  if (!quoteText) return json(400, { error: 'Quotation text is required' });
  if (quoteText.length > 500) return json(400, { error: 'Keep the quotation under 500 characters' });

  await query(
    `insert into director_quotes (user_id, display_name, school_name, quote_text)
     values (:userId, :displayName, :schoolName, :quoteText)`,
    { userId, displayName: self.director_display_name, schoolName: self.director_school_name, quoteText }
  );
  return json(201, { ok: true });
}

// A director can edit the text of any quote they themselves deployed,
// including today's — the queue/rotation position is untouched.
async function updateDirectorQuote(userId, quoteId, body) {
  const existing = await queryOne(
    'select id from director_quotes where id = :id and user_id = :userId',
    { id: quoteId, userId }
  );
  if (!existing) return json(404, { error: 'Quotation not found' });

  const quoteText = String(body.quoteText || '').trim();
  if (!quoteText) return json(400, { error: 'Quotation text is required' });
  if (quoteText.length > 500) return json(400, { error: 'Keep the quotation under 500 characters' });

  await query('update director_quotes set quote_text = :quoteText where id = :id', { id: quoteId, quoteText });
  return json(200, { ok: true });
}

// A director can delete any quote they themselves deployed, including
// today's — on delete cascade also drops its director_quote_schedule row,
// so the next ask of /quote-of-day just picks up the next one in the queue.
async function deleteDirectorQuote(userId, quoteId) {
  const existing = await queryOne(
    'select id from director_quotes where id = :id and user_id = :userId',
    { id: quoteId, userId }
  );
  if (!existing) return json(404, { error: 'Quotation not found' });

  await query('delete from director_quotes where id = :id', { id: quoteId });
  return json(200, { ok: true });
}

// Any signed-in user can browse books; only a mod can upload one (see
// isAdmin). access_count/has_access are derived from book_access so every
// user sees how many people bought/read a book, and whether they themselves
// already have access to it.
// Every category currently in use, derived straight from books.category —
// there's no separate lookup table, so a brand-new category typed on
// upload (see uploadBook) appears here the moment that book is saved.
async function listBookCategories() {
  const { rows } = await query('select distinct category from books order by category');
  return json(200, { categories: rows.map((r) => r.category) });
}

// Renames a category across every book that uses it — or, if `to` is
// already an existing category, merges `from` into it (every book just
// moves to that name, same as a rename). Mod-only, since this reshapes
// what every reader sees on the Books page.
async function renameBookCategory(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const from = String(body.from || '').trim();
  const to = String(body.to || '').trim();
  if (!from || !to) return json(400, { error: 'Both the old and new category names are required' });
  if (from === to) return json(200, { ok: true });
  const { numberOfRecordsUpdated } = await query(
    'update books set category = :to where category = :from',
    { from, to }
  );
  return json(200, { ok: true, updated: numberOfRecordsUpdated });
}

// The Data API hands json_agg back as either a parsed array or a JSON
// string depending on the column type it infers, so both are accepted. A
// book with no edition rows at all (impossible after the backfill, but not
// worth crashing over) is reported as its own single edition.
function parseEditions(raw, book) {
  let list = raw;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch { list = null; }
  }
  if (!Array.isArray(list) || !list.length) {
    return [{ language: book.language, description: book.description ?? null, coverKey: book.cover_key }];
  }
  return list.map((e) => ({
    language: e.language,
    description: e.description ?? book.description ?? null,
    // Each edition was uploaded with its own cover (book_editions.cover_key
    // is NOT NULL), so a translation can show its own artwork instead of
    // the primary language's. Older rows written before that column existed
    // fall back to the book's cover rather than signing a null key.
    coverKey: e.cover_key ?? book.cover_key,
  }));
}

// Turns parseEditions' cover *keys* into signed URLs, which is the shape
// every client renders. Kept separate because signing is async and the
// parse above is used to derive `languages` too, where the URLs are waste.
async function signEditions(editions) {
  return await Promise.all(
    editions.map(async ({ coverKey, ...edition }) => ({
      ...edition,
      coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: coverKey }), {
        expiresIn: 3600,
      }),
    }))
  );
}

async function listBooks(userId) {
  const freeForMod = await hasFreeAccess(userId);
  const { rows } = await query(
    `select b.id, b.title, b.description, b.language, b.category, b.is_free, b.price, b.download_price, b.delivery_cost, b.cover_key, b.created_at, b.uploaded_by,
            count(ba.user_id) as access_count,
            bool_or(ba.user_id = :userId) as has_access,
            bool_or(bd.user_id = :userId) as has_download_access,
            exists (
              select 1 from book_bundle_items bi
              join book_bundles bb on bb.id = bi.bundle_id
              where bi.book_id = b.id and bb.download_price is not null
            ) as has_bundle_download,
            max(cgr.override_price) as gift_price,
            max(cgd.override_price) as gift_download_price,
            -- Which languages this book exists in. A correlated subquery
            -- rather than another join: book_access above already
            -- multiplies the row set, and a join here would multiply it
            -- again and inflate access_count.
            --
            -- string_agg, not array_agg, because this comes back through
            -- the Data API's JSON formatter and a delimited string is
            -- unambiguous there. The labels are a fixed list
            -- (constants/languages.js) with no '|' in any of them.
            (select json_agg(json_build_object('language', be.language,
                                                'description', be.description,
                                                'cover_key', be.cover_key)
                              order by be.created_at)
               from book_editions be where be.book_id = b.id) as editions
     from books b
     left join book_access ba on ba.book_id = b.id
     left join book_downloads bd on bd.book_id = b.id and bd.user_id = :userId
     left join content_gifts cgr on cgr.content_type = 'book' and cgr.access_kind = 'read'
       and cgr.content_id = b.id and cgr.user_id = :userId
     left join content_gifts cgd on cgd.content_type = 'book' and cgd.access_kind = 'download'
       and cgd.content_id = b.id and cgd.user_id = :userId
     group by b.id
     -- The mod-set order wins; created_at only breaks ties between books
     -- that have never been dragged (the backfill in schema.sql seeded
     -- position newest-first, and uploadBook puts a new book below the
     -- current minimum, so an untouched library still reads newest-first).
     order by b.position asc, b.created_at desc
     limit 500`,
    { userId: userId ?? ANON_USER_ID }
  );
  const books = await Promise.all(rows.map(async (r) => {
    const editions = parseEditions(r.editions, r);
    return {
      id: r.id,
      title: r.title,
      description: r.description,
      language: r.language,
      // Every language this book can be read in, the primary one included.
      // Older clients ignore this and keep using `language` above, which
      // still names the primary edition — which is also the one `coverUrl`
      // shows and the one openBook serves when asked for no language in
      // particular.
      languages: editions.map((e) => e.language),
      // Paired with `languages`: each edition's own blurb and its own cover,
      // both falling back to the book's when a translation never got one of
      // its own. The website swaps both as soon as a language is picked.
      editions: await signEditions(editions),
      category: r.category,
      isFree: r.is_free,
      price: r.price == null ? null : Number(r.price),
      downloadPrice: r.download_price == null ? null : Number(r.download_price),
      // Null means a mod hasn't offered this book for physical delivery at
      // all (see the book-cart-order functions below) — same convention as
      // downloadPrice.
      deliveryCost: r.delivery_cost == null ? null : Number(r.delivery_cost),
      // A mod-gifted discount on this user's next purchase — only
      // meaningful while hasAccess/hasDownloadAccess (respectively) is
      // still false; see content_gifts' own comment in schema.sql.
      giftPrice: r.gift_price == null ? null : Number(r.gift_price),
      giftDownloadPrice: r.gift_download_price == null ? null : Number(r.gift_download_price),
      coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: r.cover_key }), { expiresIn: 3600 }),
      createdAt: r.created_at,
      uploadedBy: r.uploaded_by,
      accessCount: Number(r.access_count) || 0,
      freeForMod,
      hasAccess: freeForMod || !!r.has_access,
      hasDownloadAccess: (freeForMod && (r.download_price != null || r.has_bundle_download)) || !!r.has_download_access,
    };
  }));
  return json(200, { books });
}

// Mod drags books into a new order in the Read E Books grid (see
// BooksPage's long-press reorder). Mirrors reorderGalleryPhotos exactly.
async function reorderBooks(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const orderedIds = Array.isArray(body.orderedIds) ? body.orderedIds.map(String) : [];
  if (orderedIds.length === 0) return json(400, { error: 'orderedIds is required' });

  const { rows } = await query('select id from books');
  const existingIds = new Set(rows.map((r) => r.id));
  const isExactMatch = orderedIds.length === existingIds.size && orderedIds.every((id) => existingIds.has(id));
  if (!isExactMatch) return json(409, { error: 'The book list changed — reload and try again.' });

  await Promise.all(
    orderedIds.map((id, index) => query('update books set position = :position where id = :id', { position: index, id }))
  );
  return json(200, { ok: true });
}

// Neither the PDF (no size cap — mods can upload a book of any size) nor
// the cover image ever pass through Lambda — well past the ~6 MB
// synchronous Lambda payload limit for the PDF, and just for consistency
// for the cover — the client PUTs both straight to S3 using these
// presigned URLs, then calls uploadBook with the resulting keys to create
// the DB row.
async function presignBookUpload(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  if (!BOOKS_BUCKET) throw new Error('BOOKS_BUCKET is not configured');

  const isCover = body.kind === 'cover';
  const contentType = isCover ? (body.mimeType || 'image/jpeg') : 'application/pdf';
  const ext = isCover ? (contentType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg') : 'pdf';
  const prefix = isCover ? 'book-covers' : 'books';
  const key = `${prefix}/${userId}-${Date.now()}.${ext}`;
  // Covers are small and quick, same 5-minute expiry as before. PDFs have
  // no size cap any more, so a big one on a slow connection gets the same
  // longer expiry presignVideoUpload gives large clips, rather than risking
  // the signed URL expiring mid-upload.
  const expiresIn = isCover ? 300 : 1800;
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket: BOOKS_BUCKET, Key: key, ContentType: contentType }),
    { expiresIn }
  );
  return json(200, { key, uploadUrl });
}

// Validates the optional `editions` array an upload/edit may carry — the
// extra languages of the same book, each with its own PDF and cover.
// Returns a clean array, or an error string for the caller to 400 with
// (rather than throwing, so the message reaches the form that caused it).
//
// `primaryLanguage` is the book's own language: it is already an edition,
// so listing it again would collide on the (book_id, language) unique key.
// Catching it here turns a 500 into a sentence the uploader can act on.
function parseBookEditions(raw, primaryLanguage) {
  if (raw == null) return [];
  if (!Array.isArray(raw)) return 'editions must be a list';

  const out = [];
  const seen = new Set([primaryLanguage]);
  for (const e of raw) {
    const language = String(e?.language || '').trim();
    const s3Key = String(e?.s3Key || '').trim();
    const coverKey = String(e?.coverKey || '').trim();
    // Optional: a translation usually wants its blurb in its own language,
    // but an edition with none falls back to the book's own description
    // rather than showing an empty panel.
    const description = String(e?.description || '').trim();
    if (!language) return 'Choose a language for every added edition';
    if (!s3Key) return `Add a PDF for the ${language} edition`;
    if (!coverKey) return `Add a cover for the ${language} edition`;
    if (seen.has(language)) return `This book already has a ${language} edition`;
    seen.add(language);
    out.push({ language, s3Key, coverKey, description: description || null });
  }
  return out;
}

// Written one statement at a time rather than as a single multi-row insert:
// the RDS Data API takes named parameters, not arrays, so a variable-length
// VALUES list would have to be built by string concatenation. A handful of
// round trips for a handful of editions is the cheaper trade.
async function insertBookEditions(bookId, editions) {
  for (const e of editions) {
    await query(
      `insert into book_editions (book_id, language, s3_key, cover_key, description)
       values (:bookId, :language, :s3Key, :coverKey, :description)
       on conflict (book_id, language) do nothing`,
      { bookId, language: e.language, s3Key: e.s3Key, coverKey: e.coverKey, description: e.description ?? null }
    );
  }
}

async function uploadBook(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const language = String(body.language || '').trim();
  const category = String(body.category || '').trim() || 'Uncategorized';
  const isFree = !!body.isFree;
  const price = isFree ? null : Number(body.price);
  // Independent of isFree/price — gates downloading the PDF, not reading
  // it. Left blank (null) means the mod isn't offering this book for
  // download at all.
  const downloadPrice = body.downloadPrice == null || body.downloadPrice === '' ? null : Number(body.downloadPrice);
  // Independent of isFree/price/downloadPrice too — gates ordering a
  // physical copy for delivery. Left blank (null) means not offered.
  const deliveryCost = body.deliveryCost == null || body.deliveryCost === '' ? null : Number(body.deliveryCost);
  const key = String(body.s3Key || '').trim();
  const coverKey = String(body.coverKey || '').trim();

  if (!title) return json(400, { error: 'Title is required' });
  if (!language) return json(400, { error: 'Language is required' });
  if (!isFree && (!Number.isFinite(price) || price <= 0)) return json(400, { error: 'Enter a valid price' });
  if (downloadPrice != null && (!Number.isFinite(downloadPrice) || downloadPrice <= 0)) {
    return json(400, { error: 'Enter a valid download price, or leave it blank' });
  }
  if (deliveryCost != null && (!Number.isFinite(deliveryCost) || deliveryCost < 0)) {
    return json(400, { error: 'Enter a valid delivery cost, or leave it blank' });
  }
  if (!key) return json(400, { error: 'A PDF file is required' });
  if (!coverKey) return json(400, { error: 'A cover image is required' });

  // Further languages of the same book, each with its own PDF and cover.
  // Optional: a body with no `editions` is an ordinary single-language
  // upload, which is what every older client sends.
  const extraEditions = parseBookEditions(body.editions, language);
  if (typeof extraEditions === 'string') return json(400, { error: extraEditions });

  // One below the current front of the grid, so a freshly uploaded book
  // always lands at the very front — same reasoning as uploadGalleryPhoto.
  const { min } = await queryOne('select coalesce(min(position), 0) as min from books');
  const row = await queryOne(
    `insert into books (title, description, language, category, is_free, price, download_price, delivery_cost, s3_key, cover_key, uploaded_by, position)
     values (:title, :description, :language, :category, :isFree, :price, :downloadPrice, :deliveryCost, :key, :coverKey, :userId, :position)
     returning id, title, description, language, category, is_free, price, download_price, delivery_cost, cover_key, created_at, uploaded_by`,
    { title, description: description || null, language, category, isFree, price, downloadPrice, deliveryCost, key, coverKey, userId, position: min - 1 }
  );

  // The book's own language/s3_key/cover_key are the primary edition, and
  // it gets a row here too so every edition lives in one place and nothing
  // downstream has to special-case "the first one". `extraEditions` is
  // whatever further languages the upload form collected, if any.
  await insertBookEditions(row.id, [{ language, s3Key: key, coverKey, description: description || null }, ...extraEditions]);

  await syncPlayCatalog(playCatalogForBook(row));

  // Built from what was just inserted rather than read back, so the book
  // the uploader is handed carries the same per-language covers/blurbs a
  // listing would give it and the grid needs no refetch to show them.
  const editions = await signEditions([
    { language, description: description || null, coverKey },
    ...extraEditions.map((e) => ({
      language: e.language,
      description: e.description ?? description ?? null,
      coverKey: e.coverKey,
    })),
  ]);

  return json(201, {
    book: {
      id: row.id,
      title: row.title,
      description: row.description,
      language: row.language,
      languages: editions.map((e) => e.language),
      editions,
      category: row.category,
      isFree: row.is_free,
      price: row.price == null ? null : Number(row.price),
      downloadPrice: row.download_price == null ? null : Number(row.download_price),
      deliveryCost: row.delivery_cost == null ? null : Number(row.delivery_cost),
      giftPrice: null,
      giftDownloadPrice: null,
      coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: row.cover_key }), { expiresIn: 3600 }),
      createdAt: row.created_at,
      uploadedBy: row.uploaded_by,
      accessCount: 0,
      hasAccess: false,
      hasDownloadAccess: false,
    },
  });
}

// Edits a book's metadata (title, description, language, price, cover) —
// the PDF itself isn't replaceable here, only re-uploading a new book
// would change that. Requires the full set of fields, same validation as
// uploadBook, rather than a partial patch.
async function updateBook(userId, bookId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const existing = await queryOne('select cover_key from books where id = :id', { id: bookId });
  if (!existing) return json(404, { error: 'Book not found' });

  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const language = String(body.language || '').trim();
  const category = String(body.category || '').trim() || 'Uncategorized';
  const isFree = !!body.isFree;
  const price = isFree ? null : Number(body.price);
  const downloadPrice = body.downloadPrice == null || body.downloadPrice === '' ? null : Number(body.downloadPrice);
  const deliveryCost = body.deliveryCost == null || body.deliveryCost === '' ? null : Number(body.deliveryCost);
  const coverKey = String(body.coverKey || existing.cover_key).trim();

  if (!title) return json(400, { error: 'Title is required' });
  if (!language) return json(400, { error: 'Language is required' });
  if (!isFree && (!Number.isFinite(price) || price <= 0)) return json(400, { error: 'Enter a valid price' });
  if (downloadPrice != null && (!Number.isFinite(downloadPrice) || downloadPrice <= 0)) {
    return json(400, { error: 'Enter a valid download price, or leave it blank' });
  }
  if (deliveryCost != null && (!Number.isFinite(deliveryCost) || deliveryCost < 0)) {
    return json(400, { error: 'Enter a valid delivery cost, or leave it blank' });
  }

  // Languages being added by this edit. Checked against the book's existing
  // editions as well as its primary language, so re-sending one the book
  // already has is rejected with a sentence rather than silently ignored.
  const addedEditions = parseBookEditions(body.editions, language);
  if (typeof addedEditions === 'string') return json(400, { error: addedEditions });
  if (addedEditions.length) {
    const { rows: have } = await query(
      'select language from book_editions where book_id = :bookId', { bookId }
    );
    const existingLanguages = new Set(have.map((r) => r.language));
    const clash = addedEditions.find((e) => existingLanguages.has(e.language));
    if (clash) return json(400, { error: `This book already has a ${clash.language} edition` });
  }

  const row = await queryOne(
    `update books set title = :title, description = :description, language = :language, category = :category,
       is_free = :isFree, price = :price, download_price = :downloadPrice, delivery_cost = :deliveryCost, cover_key = :coverKey
     where id = :id
     returning id, title, description, language, category, is_free, price, download_price, delivery_cost, cover_key, created_at, uploaded_by`,
    { title, description: description || null, language, category, isFree, price, downloadPrice, deliveryCost, coverKey, id: bookId }
  );

  await syncPlayCatalog(playCatalogForBook(row));

  if (coverKey !== existing.cover_key) {
    // Best-effort — an orphaned old cover just leaks storage, same as the
    // tolerance elsewhere (deleteGalleryPhoto, deleteBook/deleteVideo below).
    s3.send(new DeleteObjectCommand({ Bucket: BOOKS_BUCKET, Key: existing.cover_key })).catch((err) => {
      console.error('updateBook: failed to delete old cover', err);
    });
  }

  // An edit can add languages the book did not have. It cannot replace an
  // existing edition's PDF, for the same reason it cannot replace the
  // primary one: re-upload the book instead. ON CONFLICT DO NOTHING in
  // insertBookEditions makes re-sending an existing language a no-op.
  //
  // The primary edition's own row is kept in step with the metadata above,
  // since editing a book can change its language, and leaving the old row
  // behind would offer a language whose PDF is now filed under another.
  await query(
    `update book_editions set language = :language
      where book_id = :bookId and s3_key = (select s3_key from books where id = :bookId)`,
    { bookId, language }
  );
  await insertBookEditions(bookId, addedEditions);

  const { rows: editionRows } = await query(
    'select language, description, cover_key from book_editions where book_id = :bookId order by created_at',
    { bookId }
  );
  const editions = await signEditions(
    editionRows.length
      ? editionRows.map((e) => ({
          language: e.language,
          description: e.description ?? row.description ?? null,
          coverKey: e.cover_key,
        }))
      : [{ language: row.language, description: row.description ?? null, coverKey: row.cover_key }]
  );

  return json(200, {
    book: {
      id: row.id,
      title: row.title,
      description: row.description,
      language: row.language,
      languages: editions.map((e) => e.language),
      // Returned alongside `languages` so a book that just gained an
      // edition shows that edition's cover straight away, without the
      // grid having to refetch the whole list first.
      editions,
      category: row.category,
      isFree: row.is_free,
      price: row.price == null ? null : Number(row.price),
      downloadPrice: row.download_price == null ? null : Number(row.download_price),
      deliveryCost: row.delivery_cost == null ? null : Number(row.delivery_cost),
      coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: row.cover_key }), { expiresIn: 3600 }),
      createdAt: row.created_at,
      uploadedBy: row.uploaded_by,
    },
  });
}

// Deletes a book entirely — the row (cascading to book_access via FK) plus
// its S3 objects (PDF + cover). Mirrors deleteVideo/deleteGalleryPhoto: the
// DB delete is authoritative and happens first; S3 cleanup is best-effort
// after.
async function deleteBook(userId, bookId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const book = await queryOne('select s3_key, cover_key from books where id = :id', { id: bookId });
  if (!book) return json(404, { error: 'Book not found' });

  // Read before the delete: book_editions cascades off books, so after the
  // row is gone there is nothing left to tell us which files to clean up,
  // and every extra language's PDF and cover would sit in the bucket
  // forever. The primary edition's keys appear here too (it has its own
  // row), hence the Set.
  const { rows: editions } = await query(
    'select s3_key, cover_key from book_editions where book_id = :bookId', { bookId }
  );

  await query('delete from books where id = :id', { id: bookId });

  const keys = new Set([book.s3_key, book.cover_key]);
  for (const e of editions) {
    keys.add(e.s3_key);
    keys.add(e.cover_key);
  }

  await Promise.all(
    [...keys].map((key) =>
      s3.send(new DeleteObjectCommand({ Bucket: BOOKS_BUCKET, Key: key })).catch((err) => {
        console.error('deleteBook: failed to delete S3 object', key, err);
      })
    )
  );
  return json(200, { ok: true });
}

// A mod-gifted discount (content_gifts — see its comment in schema.sql)
// active for this exact user/content/access combo, if any. Used instead of
// the content's own list price when starting a Razorpay order; "free"
// gifts never go through here at all since they grant access directly
// (see postContentGift) without the user ever paying anything.
async function getActiveGiftPrice(contentType, contentId, accessKind, userId) {
  const row = await queryOne(
    `select override_price from content_gifts
     where content_type = :contentType and content_id = :contentId and access_kind = :accessKind and user_id = :userId`,
    { contentType, contentId, accessKind, userId }
  );
  return row ? Number(row.override_price) : null;
}

// A gifted discount is spent the moment it's actually used to complete a
// purchase — called right after granting access in each verify* function
// below, so the same discount can't be reused for a second purchase (moot
// for a permanent unlock, but keeps content_gifts from accumulating stale
// rows forever).
async function clearContentGift(contentType, contentId, accessKind, userId) {
  await query(
    'delete from content_gifts where content_type = :contentType and content_id = :contentId and access_kind = :accessKind and user_id = :userId',
    { contentType, contentId, accessKind, userId }
  );
}

// Logs every Razorpay order the moment it's created (status 'pending') so
// the mod revenue dashboard can report pending/failed attempts — nothing
// tracked those before this table existed. `amountPaise` is whatever was
// just sent to Razorpay's own orders API, so it's stored back in rupees.
async function recordPaymentOrder(userId, category, referenceId, amountPaise, razorpayOrderId) {
  await query(
    `insert into payment_orders (user_id, category, reference_id, amount, razorpay_order_id)
     values (:userId, :category, :referenceId, :amount, :razorpayOrderId)`,
    { userId, category, referenceId: referenceId ?? null, amount: amountPaise / 100, razorpayOrderId }
  );
}

// Called from each verify* function once Razorpay's own order status is
// known to be genuinely final — 'paid' right before granting access, or
// 'failed' when Razorpay reports the order as anything but paid. Never
// called on a signature mismatch alone (that only proves a malformed/
// forged request, not that a real order actually failed).
async function markPaymentOrderStatus(razorpayOrderId, status) {
  await query(
    `update payment_orders set status = :status, updated_at = now() where razorpay_order_id = :razorpayOrderId`,
    { status, razorpayOrderId }
  );
}

// =====================================================================
// GOOGLE PLAY BILLING
//
// Google Play requires its own billing system for digital content bought
// inside the Android app, so books, book downloads, videos and Career
// Planner credits each gained a play-order/play-verify pair alongside the
// Razorpay pair above. The Razorpay routes stay exactly as they were —
// the web app still uses them, as do the flows Play's policy exempts (and
// in the case of the physical book cart and shop, actively forbids from
// using Play Billing): delivery, donations and consultations.
//
// The shape deliberately mirrors the Razorpay flow so the two read the
// same way:
//   createXOrder  -> startPlayOrder     (what may be bought, and for how much)
//   verifyX       -> completePlayPurchase (what was actually paid, per Play)
// =====================================================================

// Fixed rupee amounts the Career Planner credit packs are sold at. Play
// cannot charge an arbitrary typed-in amount the way Razorpay could, so
// the free-text credits box became a pack picker; this list is the
// server-side copy of CREDIT_PACKS in constants/careerPlannerModels.js.
const CREDIT_PACK_RUPEES = [50, 100, 250, 500];

// Resolves a priced item to its Play product, creating or updating that
// product on Play if the price mods typed in isn't published yet, and
// recording what Play was last told so an unchanged price costs no API
// call (Play caps modifications at 7,200/hour across the whole app).
async function ensurePlayProduct({ category, referenceId, productId, rupees, title, description }) {
  const paise = Math.round(Number(rupees) * 100);
  if (!Number.isFinite(paise) || paise <= 0) return { error: 'This item is not priced' };

  const purchaseOptionId = playPurchaseOptionId(paise);
  const known = await queryOne(
    'select 1 from play_products where product_id = :productId and purchase_option_id = :purchaseOptionId',
    { productId, purchaseOptionId }
  );

  if (!known) {
    try {
      await ensurePlayPurchaseOption({ productId, paise, title, description });
    } catch (error) {
      console.error('Play catalog sync failed:', error.message);
      return { error: 'This price is not available to buy yet — please try again shortly.' };
    }
    await query(
      `insert into play_products (product_id, purchase_option_id, category, reference_id, amount)
       values (:productId, :purchaseOptionId, :category, :referenceId, :amount)
       on conflict (product_id, purchase_option_id) do update set amount = :amount, synced_at = now()`,
      { productId, purchaseOptionId, category, referenceId: referenceId ?? null, amount: paise / 100 }
    );
  }

  return { productId, purchaseOptionId, amount: paise / 100 };
}

// Publishes a book's or video's current prices to Play as soon as a mod
// sets them, rather than waiting for the first person to try to buy it.
// Play takes a few minutes to propagate a new product to devices, so
// doing this at upload/edit time is what makes "type a price, people buy
// it" actually work — startPlayOrder would otherwise turn the first
// purchase attempt into a "not available yet".
//
// Best-effort on purpose: Play being unreachable must not stop a mod
// saving their edit, and startPlayOrder re-ensures the product anyway.
// Run with a few in flight at once rather than one at a time — a full
// catalog sync is dozens of entries, each needing a read-then-patch round
// trip to Play, and run strictly sequentially that comfortably outlasts
// both the Lambda's own timeout and API Gateway's fixed 29s integration
// cap. Capped (rather than Promise.all on everything) to stay well clear
// of Play's per-second burst limits.
async function withConcurrency(items, limit, fn) {
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

async function syncPlayCatalog(entries) {
  if (!playConfigured()) return;

  const toSync = entries.filter((entry) => entry.rupees != null && Number(entry.rupees) > 0);

  await withConcurrency(toSync, 5, async (entry) => {
    try {
      // ensurePlayProduct reports a Play-side failure by returning an
      // error rather than throwing — it's the same shape startPlayOrder
      // turns into a 503 — so the result has to be checked, not just the
      // call wrapped. The catch is for the unexpected (a database error).
      const { error } = await ensurePlayProduct(entry);
      if (error) console.error(`Play catalog sync failed for ${entry.productId}: ${error}`);
    } catch (error) {
      console.error(`Play catalog sync failed for ${entry.productId}:`, error.message);
    }
  });
}

// The Play products a book needs: one for reading it, one for downloading
// the PDF, each only when that price is actually set. The physical
// delivery price is deliberately absent — delivery is a physical good,
// which Play's payments policy forbids from using Play Billing at all.
function playCatalogForBook(book) {
  return [
    {
      category: 'book_purchase',
      referenceId: book.id,
      productId: playProductId('book', book.id),
      rupees: book.is_free ? null : book.price,
      title: book.title,
      description: `Read "${book.title}" in the Vishwasampada app.`,
    },
    {
      category: 'book_download',
      referenceId: book.id,
      productId: playProductId('bookdl', book.id),
      rupees: book.download_price,
      title: `${book.title} (download)`,
      description: `Download the PDF of "${book.title}" to your device.`,
    },
  ];
}

// The four fixed credit packs. Unlike books and videos these have no
// upload step to hang a sync off, and they never change, so the only
// thing that publishes them is syncPlayCatalogAll below.
function playCatalogForCreditPacks() {
  return CREDIT_PACK_RUPEES.map((rupees) => {
    const credits = Math.round(rupees * CREDITS_PER_RUPEE);
    return {
      category: 'career_credits',
      referenceId: null,
      productId: `credits_${rupees}`,
      rupees,
      title: `${credits} Career Planner credits`,
      description: `Adds ${credits} credits to your Vishwasampada Career Planner balance.`,
    };
  });
}

// Publishes the whole catalog to Play in one pass — the credit packs, and
// every book/video already priced before Play Billing existed (which have
// no product until someone happens to edit them). Run once after deploying
// Play Billing, and again any time Play and the database drift apart.
//
// Play caps catalog modifications at 7,200/hour; a catalog large enough to
// approach that would need batching, which this deliberately doesn't do.
async function syncPlayCatalogAll(userId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  if (!playConfigured()) {
    return json(503, { error: 'Google Play credentials are not configured.' });
  }

  const { rows: books } = await query(
    'select id, title, is_free, price, download_price from books where (not is_free and price > 0) or download_price > 0'
  );
  const { rows: videos } = await query(
    'select id, title, is_free, price from videos where not is_free and price > 0'
  );
  const { rows: bundles } = await query('select id, title, price, download_price from book_bundles');

  const entries = [
    ...playCatalogForCreditPacks(),
    ...books.flatMap(playCatalogForBook),
    ...videos.flatMap(playCatalogForVideo),
    ...bundles.flatMap(playCatalogForBundle),
  ].filter((entry) => entry.rupees != null && Number(entry.rupees) > 0);

  await syncPlayCatalog(entries);

  // Reports what actually landed, per this server's own record of what
  // Play accepted. syncPlayCatalog only logs its failures, so without this
  // a partial sync would look identical to a complete one.
  const published = [];
  for (const entry of entries) {
    const row = await queryOne(
      'select 1 from play_products where product_id = :productId and purchase_option_id = :purchaseOptionId',
      { productId: entry.productId, purchaseOptionId: playPurchaseOptionId(Math.round(Number(entry.rupees) * 100)) }
    );
    if (row) published.push(entry.productId);
  }

  return json(200, {
    attempted: entries.length,
    published: published.length,
    failed: entries.filter((e) => !published.includes(e.productId)).map((e) => e.productId),
  });
}

function playCatalogForVideo(video) {
  return [
    {
      category: 'video_purchase',
      referenceId: video.id,
      productId: playProductId('video', video.id),
      rupees: video.is_free ? null : video.price,
      title: video.title,
      description: `Watch "${video.title}" in the Vishwasampada app.`,
    },
  ];
}

// A bundle has no is_free flag (createBundle requires price > 0), unlike
// books/videos — only the download side is ever optional.
function playCatalogForBundle(bundle) {
  return [
    {
      category: 'bundle_purchase',
      referenceId: bundle.id,
      productId: playProductId('bundle', bundle.id),
      rupees: bundle.price,
      title: bundle.title,
      description: `Every book in the "${bundle.title}" bundle, in the Vishwasampada app.`,
    },
    {
      category: 'bundle_download',
      referenceId: bundle.id,
      productId: playProductId('bundledl', bundle.id),
      rupees: bundle.download_price,
      title: `${bundle.title} (download all)`,
      description: `Download every book in the "${bundle.title}" bundle to your device.`,
    },
  ];
}

// What the client needs to open the Play sheet. Unlike Razorpay there is
// no server-side order to create — Play mints the purchase itself — so
// nothing is written to payment_orders yet; a Play checkout the user
// abandons leaves no trace to clean up, and the paid row is written by
// completePlayPurchase below.
async function startPlayOrder({ userId, category, referenceId, productId, rupees, title, description }) {
  if (!playConfigured()) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }

  const product = await ensurePlayProduct({ category, referenceId, productId, rupees, title, description });
  if (product.error) return json(503, { error: product.error });

  return json(200, {
    productId: product.productId,
    purchaseOptionId: product.purchaseOptionId,
    obfuscatedAccountId: obfuscatedAccountId(userId),
    amount: product.amount,
  });
}

// The counterpart to each verify* function's signature check. A Play
// purchaseToken is handed straight back to Google rather than verified
// locally, and every claim the client could lie about is re-read from
// that response: which product was bought, which price option, and whose
// account bought it.
//
// `grant` runs only once per token. Play keeps handing the same token to
// the client until it's consumed, so without the play_purchases primary
// key a replayed token would re-run the grant — harmless for a permanent
// unlock, but it would credit a Career Planner top-up over and over.
async function completePlayPurchase({ userId, category, referenceId, productId, purchaseToken, grant }) {
  if (!playConfigured()) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }
  if (!purchaseToken) return json(400, { error: 'Missing payment details' });

  let purchase;
  try {
    purchase = await getPlayPurchase(purchaseToken);
  } catch (error) {
    console.error('Play purchase lookup failed:', error.message);
    return json(502, { error: 'Could not verify payment' });
  }
  if (!purchase) return json(400, { error: 'Payment verification failed' });

  // A payment the user has to finish elsewhere (a UPI mandate, cash at a
  // kiosk) lands here as PENDING. It isn't fraud and it isn't a failure —
  // Play hands the token back once it settles — but it is emphatically
  // not a completed purchase, so nothing is granted and nothing is
  // recorded as paid.
  //
  // Deliberately *not* a 2xx: the app treats any 2xx as "verified" and
  // would finish the transaction, consuming a purchase the user hasn't
  // actually paid for yet and never granting them the content. Left
  // unfinished instead, so recoverUnfinishedPlayPurchases picks it up on
  // a later launch once Play reports it as PURCHASED.
  if (purchase.state === 'PENDING') {
    return json(409, {
      pending: true,
      error: 'Google Play is still confirming this payment. You will get access as soon as it clears.',
    });
  }
  if (purchase.state !== 'PURCHASED') return json(400, { error: 'Payment not completed' });

  // The token proves *a* purchase happened, not which one or by whom —
  // exactly the replay hole the Razorpay verify functions close by
  // re-reading the order's notes. Without the productId check a token
  // from a ₹10 book could be posted against a ₹500 one.
  if (purchase.productId !== productId) return json(400, { error: 'Payment verification failed' });
  if (purchase.accountId !== obfuscatedAccountId(userId)) {
    return json(400, { error: 'Payment verification failed' });
  }

  // Which of the product's prices was actually charged. This decides what
  // gets recorded as revenue — and, for a credit pack, how many credits
  // are granted — so it's read from Play's answer rather than the request.
  //
  // Not a security boundary: the productId and account checks above are
  // what stop a token being spent on something it didn't pay for, and
  // every option on a product belongs to that one item anyway. So a
  // purchase Play reports without a purchase option (which the
  // legacy-compatible buying path can do) falls back to the product's
  // own published price rather than being rejected — rejecting it would
  // mean taking the user's money and refusing them the content.
  const priced = purchase.purchaseOptionId
    ? await queryOne(
        `select amount from play_products
         where product_id = :productId and purchase_option_id = :purchaseOptionId`,
        { productId, purchaseOptionId: purchase.purchaseOptionId }
      )
    : await queryOne(
        `select amount from play_products where product_id = :productId
         order by synced_at desc limit 1`,
        { productId }
      );

  // Nothing published for this product at all: the client named a product
  // this server never put on Play, so there is no price to trust.
  if (!priced) return json(400, { error: 'Payment verification failed' });

  const claimed = await queryOne(
    `insert into play_purchases (purchase_token, user_id, product_id, category, reference_id, amount, play_order_id)
     values (:purchaseToken, :userId, :productId, :category, :referenceId, :amount, :playOrderId)
     on conflict (purchase_token) do nothing
     returning purchase_token`,
    {
      purchaseToken,
      userId,
      productId,
      category,
      referenceId: referenceId ?? null,
      amount: Number(priced.amount),
      playOrderId: purchase.orderId ?? null,
    }
  );

  if (claimed) {
    await grant(Number(priced.amount));
    await query(
      `insert into payment_orders (user_id, category, reference_id, amount, provider, play_purchase_token, status)
       values (:userId, :category, :referenceId, :amount, 'play', :purchaseToken, 'paid')`,
      { userId, category, referenceId: referenceId ?? null, amount: Number(priced.amount), purchaseToken }
    );
  }

  // Attempted on every call, not just the first: if the acknowledgement
  // failed last time, a retry is the only chance to fix it before
  // Google's three-day auto-refund revokes the purchase.
  let acknowledged = purchase.acknowledged;
  if (!acknowledged) {
    try {
      await acknowledgePlayPurchase(productId, purchaseToken);
      acknowledged = true;
    } catch (error) {
      // The user has paid and has their content; losing the
      // acknowledgement is a problem for us, not something to fail their
      // purchase over. The row stays flagged unacknowledged so
      // idx_play_purchases_unacked can find it.
      console.error('Play acknowledgement failed:', error.message);
    }
  }
  if (acknowledged) {
    await query('update play_purchases set acknowledged = true where purchase_token = :purchaseToken', { purchaseToken });
  }

  return json(200, { ok: true, amount: Number(priced.amount) });
}

// Starts a Razorpay checkout for a priced book. The 503 guard stays even
// now that RAZORPAY_KEY_ID/SECRET are set, so this fails with a clear
// message instead of the client silently failing to open checkout if the
// env vars are ever unset (e.g. a fresh environment/stage without them).
async function createBookOrder(userId, bookId) {
  if (await hasFreeAccess(userId)) return json(400, { error: 'This book is already included in your account' });
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }

  const book = await queryOne('select is_free, price from books where id = :id', { id: bookId });
  if (!book) return json(404, { error: 'Book not found' });
  if (book.is_free) return json(400, { error: 'This book is free' });

  const owned = await queryOne(
    `select 1 from book_access where book_id = :bookId and user_id = :userId and kind = 'purchase'`,
    { bookId, userId }
  );
  if (owned) return json(400, { error: 'You already own this book' });

  const giftPrice = await getActiveGiftPrice('book', bookId, 'read', userId);
  const amount = Math.round((giftPrice ?? Number(book.price)) * 100); // Razorpay wants paise
  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
    body: JSON.stringify({
      amount,
      currency: 'INR',
      receipt: `book_${bookId}_${userId}`.slice(0, 40),
      notes: { bookId, userId },
    }),
  });
  const order = await res.json();
  if (!res.ok) return json(502, { error: order?.error?.description || 'Could not start payment' });
  await recordPaymentOrder(userId, 'book_purchase', bookId, amount, order.id);

  return json(200, { orderId: order.id, amount: order.amount, currency: order.currency, keyId: RAZORPAY_KEY_ID });
}

// The client reports what Razorpay's checkout returned, but that report
// can't be trusted on its own — the signature is recomputed here with the
// key secret and compared, and only a match ever grants purchase access.
async function verifyBookPurchase(userId, bookId, body) {
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }

  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = body;
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return json(400, { error: 'Missing payment details' });
  }

  const expected = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  if (expected !== razorpaySignature) return json(400, { error: 'Payment verification failed' });

  // The signature only proves Razorpay genuinely produced this exact
  // orderId+paymentId pair — it says nothing about which book/user the
  // order was actually for. Without this check, a signature from paying
  // for one (cheap) book could be replayed against any other bookId here
  // to unlock it for free. Fetching the order back and matching it against
  // the notes createBookOrder stored (plus requiring it be fully paid)
  // closes that off.
  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const orderRes = await fetch(`https://api.razorpay.com/v1/orders/${razorpayOrderId}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  const order = await orderRes.json();
  if (!orderRes.ok) return json(502, { error: 'Could not verify payment' });
  if (order.notes?.bookId !== bookId || order.notes?.userId !== userId) {
    return json(400, { error: 'Payment verification failed' });
  }
  if (order.status !== 'paid') {
    await markPaymentOrderStatus(razorpayOrderId, 'failed');
    return json(400, { error: 'Payment not completed' });
  }

  await markPaymentOrderStatus(razorpayOrderId, 'paid');
  await query(
    `insert into book_access (book_id, user_id, kind) values (:bookId, :userId, 'purchase')
     on conflict (book_id, user_id) do nothing`,
    { bookId, userId }
  );
  await clearContentGift('book', bookId, 'read', userId);
  return json(200, { ok: true });
}

// The Play Billing equivalent of createBookOrder — same eligibility
// checks (not a mod, not free, not already owned, gift price wins over
// the list price), but it publishes that price to Play and hands back a
// product to open the Play sheet against instead of a Razorpay order.
async function createBookPlayOrder(userId, bookId) {
  if (await hasFreeAccess(userId)) return json(400, { error: 'This book is already included in your account' });

  const book = await queryOne('select title, is_free, price from books where id = :id', { id: bookId });
  if (!book) return json(404, { error: 'Book not found' });
  if (book.is_free) return json(400, { error: 'This book is free' });

  const owned = await queryOne(
    `select 1 from book_access where book_id = :bookId and user_id = :userId and kind = 'purchase'`,
    { bookId, userId }
  );
  if (owned) return json(400, { error: 'You already own this book' });

  const giftPrice = await getActiveGiftPrice('book', bookId, 'read', userId);
  return await startPlayOrder({
    userId,
    category: 'book_purchase',
    referenceId: bookId,
    productId: playProductId('book', bookId),
    rupees: giftPrice ?? Number(book.price),
    title: book.title,
    description: `Read "${book.title}" in the Vishwasampada app.`,
  });
}

// The Play Billing equivalent of verifyBookPurchase. Every anti-replay
// check lives in completePlayPurchase; all that's left here is the grant.
async function verifyBookPlayPurchase(userId, bookId, body) {
  return await completePlayPurchase({
    userId,
    category: 'book_purchase',
    referenceId: bookId,
    productId: playProductId('book', bookId),
    purchaseToken: body?.purchaseToken,
    grant: async () => {
      await query(
        `insert into book_access (book_id, user_id, kind) values (:bookId, :userId, 'purchase')
         on conflict (book_id, user_id) do nothing`,
        { bookId, userId }
      );
      await clearContentGift('book', bookId, 'read', userId);
    },
  });
}

// Checks a redeem code without consuming it — called from
// createBookCartOrder, where the discount actually gets applied; the
// redemption itself (use_count bump + redeem_code_redemptions row) only
// happens in verifyBookCartOrder once Razorpay confirms payment, so an
// abandoned checkout never burns the code.
async function checkRedeemCode(rawCode, userId) {
  const code = String(rawCode || '').trim();
  if (!code) return { discountAmount: 0, redeemCodeId: null, code: null };

  const row = await queryOne('select id, discount_amount, max_uses, use_count, is_active from redeem_codes where lower(code) = lower(:code)', { code });
  if (!row || !row.is_active) return { error: 'Invalid or inactive redeem code' };
  if (row.max_uses != null && row.use_count >= row.max_uses) return { error: 'This redeem code has reached its use limit' };

  const already = await queryOne(
    'select 1 from redeem_code_redemptions where redeem_code_id = :id and user_id = :userId',
    { id: row.id, userId }
  );
  if (already) return { error: 'You have already used this redeem code' };

  return { discountAmount: Number(row.discount_amount), redeemCodeId: row.id, code };
}

// Starts a Razorpay checkout for a whole cart of books at once — unlike
// createBookOrder above (one book, one payment), this charges a single
// payment for every item in the cart and requires a delivery address the
// same way the old Shop checkout did (see placeOrder). A book can be in
// the cart even if it's free to read, as long as it (or the order, after
// an optional redeem code) still costs something — covering its delivery
// cost, if the mod set one. verifyBookCartOrder grants access to every
// book in the order once Razorpay confirms payment. Snapshots each item's
// title/price into book_cart_order_items so a later catalog edit never
// changes a past order's total, same reasoning as shop_order_items.
async function createBookCartOrder(userId, body) {
  const freeForMod = await hasFreeAccess(userId);
  if (!freeForMod && (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET)) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }

  const addressId = String(body.addressId || '');
  const items = Array.isArray(body.items) ? body.items : [];
  if (!addressId) return json(400, { error: 'addressId is required' });
  if (items.length === 0) return json(400, { error: 'Your cart is empty' });

  const address = await queryOne('select id from addresses where id = :id and user_id = :userId', { id: addressId, userId });
  if (!address) return json(400, { error: 'Delivery address not found' });

  const orderItems = [];
  for (const item of items) {
    const quantity = Math.trunc(Number(item.quantity));
    if (!item.bookId || !Number.isFinite(quantity) || quantity <= 0) {
      return json(400, { error: 'Each item needs a bookId and a positive quantity' });
    }
    const book = await queryOne('select id, title, is_free, price, delivery_cost from books where id = :id', { id: item.bookId });
    if (!book) return json(400, { error: 'A book in your cart no longer exists' });
    const unitPrice = Number(book.price || 0) + Number(book.delivery_cost || 0);
    if (unitPrice <= 0) return json(400, { error: `"${book.title}" isn't available for delivery` });
    orderItems.push({ bookId: book.id, title: book.title, unitPrice: freeForMod ? 0 : unitPrice, quantity });
  }

  const redeem = await checkRedeemCode(freeForMod ? null : body.redeemCode, userId);
  if (redeem.error) return json(400, { error: redeem.error });

  const subtotal = orderItems.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const totalAmount = Math.max(0, subtotal - redeem.discountAmount);

  const cartOrder = await queryOne(
    `insert into book_cart_orders (user_id, address_id, total_amount, discount_amount, redeem_code, redeem_code_id)
     values (:userId, :addressId, :totalAmount, :discountAmount, :redeemCode, :redeemCodeId)
     returning id`,
    { userId, addressId, totalAmount, discountAmount: redeem.discountAmount, redeemCode: redeem.code, redeemCodeId: redeem.redeemCodeId }
  );
  await Promise.all(
    orderItems.map((i) => query(
      `insert into book_cart_order_items (order_id, book_id, title, unit_price, quantity)
       values (:orderId, :bookId, :title, :unitPrice, :quantity)`,
      { orderId: cartOrder.id, ...i }
    ))
  );

  // A redeem code can zero out the whole bill — Razorpay can't open a ₹0
  // checkout, so this case skips it entirely: mark paid, grant access and
  // record the redemption right here instead of waiting on verify.
  if (totalAmount === 0) {
    await query(`update book_cart_orders set status = 'paid' where id = :id`, { id: cartOrder.id });
    if (!freeForMod) await grantBookCartAccess(cartOrder.id, userId);
    if (redeem.redeemCodeId) await recordRedemption(redeem.redeemCodeId, userId, cartOrder.id);
    return json(200, { bookCartOrderId: cartOrder.id, amount: 0, free: true, freeForMod, discountAmount: redeem.discountAmount });
  }

  const amount = Math.round(totalAmount * 100); // Razorpay wants paise
  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
    body: JSON.stringify({
      amount,
      currency: 'INR',
      receipt: `bookcart_${cartOrder.id}`.slice(0, 40),
      notes: { bookCartOrderId: cartOrder.id, userId },
    }),
  });
  const razorpayOrder = await res.json();
  if (!res.ok) return json(502, { error: razorpayOrder?.error?.description || 'Could not start payment' });

  await query('update book_cart_orders set razorpay_order_id = :rzpId where id = :id', { rzpId: razorpayOrder.id, id: cartOrder.id });
  await recordPaymentOrder(userId, 'book_cart', cartOrder.id, amount, razorpayOrder.id);

  return json(200, {
    bookCartOrderId: cartOrder.id,
    orderId: razorpayOrder.id,
    amount: razorpayOrder.amount,
    currency: razorpayOrder.currency,
    keyId: RAZORPAY_KEY_ID,
    discountAmount: redeem.discountAmount,
  });
}

// Shared by createBookCartOrder's ₹0 short-circuit and verifyBookCartOrder
// — grants read access for every book_id the order covers. Harmless no-op
// for a book that already has a 'read' access row from being free (the
// conflict target is (book_id, user_id), not kind).
async function grantBookCartAccess(bookCartOrderId, userId) {
  const { rows: items } = await query(
    'select book_id from book_cart_order_items where order_id = :orderId',
    { orderId: bookCartOrderId }
  );
  await Promise.all(
    items.map((i) => query(
      `insert into book_access (book_id, user_id, kind) values (:bookId, :userId, 'purchase')
       on conflict (book_id, user_id) do nothing`,
      { bookId: i.book_id, userId }
    ))
  );
}

// Mod-only — creates a flat-₹-off code shoppers can optionally enter at
// book-cart checkout (see checkRedeemCode above).
async function createRedeemCode(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const code = String(body.code || '').trim();
  const discountAmount = Number(body.discountAmount);
  const maxUses = body.maxUses == null || body.maxUses === '' ? null : Math.trunc(Number(body.maxUses));

  if (!code) return json(400, { error: 'Code is required' });
  if (!Number.isFinite(discountAmount) || discountAmount <= 0) return json(400, { error: 'Enter a valid discount amount' });
  if (maxUses != null && (!Number.isFinite(maxUses) || maxUses <= 0)) {
    return json(400, { error: 'Enter a valid max uses, or leave it blank for unlimited' });
  }

  const existing = await queryOne('select 1 from redeem_codes where lower(code) = lower(:code)', { code });
  if (existing) return json(409, { error: 'That code already exists' });

  const row = await queryOne(
    `insert into redeem_codes (code, discount_amount, max_uses, created_by) values (:code, :discountAmount, :maxUses, :userId)
     returning id, code, discount_amount, max_uses, use_count, is_active, created_at`,
    { code, discountAmount, maxUses, userId }
  );
  return json(201, {
    redeemCode: {
      id: row.id,
      code: row.code,
      discountAmount: Number(row.discount_amount),
      maxUses: row.max_uses,
      useCount: row.use_count,
      isActive: row.is_active,
      createdAt: row.created_at,
    },
  });
}

async function recordRedemption(redeemCodeId, userId, bookCartOrderId) {
  await query(
    `insert into redeem_code_redemptions (redeem_code_id, user_id, book_cart_order_id) values (:redeemCodeId, :userId, :bookCartOrderId)
     on conflict (redeem_code_id, user_id) do nothing`,
    { redeemCodeId, userId, bookCartOrderId }
  );
  await query('update redeem_codes set use_count = use_count + 1 where id = :id', { id: redeemCodeId });
}

// Mirrors verifyBookPurchase's signature + notes re-check, but grants
// access to every book_id in the cart's items instead of just one.
async function verifyBookCartOrder(userId, body) {
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }

  const { bookCartOrderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = body;
  if (!bookCartOrderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return json(400, { error: 'Missing payment details' });
  }

  const cartOrder = await queryOne(
    'select id, user_id, razorpay_order_id, redeem_code_id from book_cart_orders where id = :id',
    { id: bookCartOrderId }
  );
  if (!cartOrder || cartOrder.user_id !== userId) return json(404, { error: 'Order not found' });
  if (cartOrder.razorpay_order_id !== razorpayOrderId) return json(400, { error: 'Payment verification failed' });

  const expected = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  if (expected !== razorpaySignature) return json(400, { error: 'Payment verification failed' });

  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const orderRes = await fetch(`https://api.razorpay.com/v1/orders/${razorpayOrderId}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  const razorpayOrder = await orderRes.json();
  if (!orderRes.ok) return json(502, { error: 'Could not verify payment' });
  if (razorpayOrder.notes?.bookCartOrderId !== bookCartOrderId || razorpayOrder.notes?.userId !== userId) {
    return json(400, { error: 'Payment verification failed' });
  }
  if (razorpayOrder.status !== 'paid') {
    await markPaymentOrderStatus(razorpayOrderId, 'failed');
    return json(400, { error: 'Payment not completed' });
  }

  await markPaymentOrderStatus(razorpayOrderId, 'paid');
  await query(`update book_cart_orders set status = 'paid' where id = :id`, { id: bookCartOrderId });
  await grantBookCartAccess(bookCartOrderId, userId);
  if (cartOrder.redeem_code_id) await recordRedemption(cartOrder.redeem_code_id, userId, bookCartOrderId);
  return json(200, { ok: true });
}

// Lists a user's paid book-cart orders (and their line items) for the
// website's "My orders" / receipt page — mirrors listMyOrders exactly,
// against book_cart_orders/book_cart_order_items instead of
// shop_orders/shop_order_items. Only ever shows 'paid' orders — a
// 'pending' one means checkout was abandoned before Razorpay confirmed,
// and nothing was actually bought.
async function listMyBookCartOrders(userId) {
  const { rows: orders } = await query(
    `select o.id, o.status, o.total_amount, o.discount_amount, o.redeem_code, o.created_at,
            a.full_name, a.phone, a.line1, a.line2, a.city, a.state, a.postal_code, a.country
     from book_cart_orders o join addresses a on a.id = o.address_id
     where o.user_id = :userId and o.status = 'paid' order by o.created_at desc limit 200`,
    { userId }
  );
  const { rows: items } = orders.length
    ? await query(
        `select order_id, title, unit_price, quantity from book_cart_order_items
         where order_id in (select id from book_cart_orders where user_id = :userId)`,
        { userId }
      )
    : { rows: [] };
  return json(200, {
    orders: orders.map((o) => ({
      id: o.id,
      status: o.status,
      totalAmount: Number(o.total_amount),
      discountAmount: Number(o.discount_amount) || 0,
      redeemCode: o.redeem_code,
      createdAt: o.created_at,
      address: {
        fullName: o.full_name, phone: o.phone, line1: o.line1, line2: o.line2,
        city: o.city, state: o.state, postalCode: o.postal_code, country: o.country,
      },
      items: items.filter((i) => i.order_id === o.id).map((i) => ({
        title: i.title, unitPrice: Number(i.unit_price), quantity: i.quantity,
      })),
    })),
  });
}

// Opening a free book records the read (first time only); opening a priced
// book requires an existing 'purchase' access row (created by
// verifyBookPurchase above once Razorpay confirms payment).
async function openBook(userId, bookId, body = {}) {
  const book = await queryOne('select is_free, s3_key, language from books where id = :id', { id: bookId });
  if (!book) return json(404, { error: 'Book not found' });

  if (book.is_free) {
    await query(
      `insert into book_access (book_id, user_id, kind) values (:bookId, :userId, 'read')
       on conflict (book_id, user_id) do nothing`,
      { bookId, userId }
    );
  } else if (!(await hasFreeAccess(userId))) {
    const access = await queryOne(
      `select 1 from book_access where book_id = :bookId and user_id = :userId and kind = 'purchase'`,
      { bookId, userId }
    );
    if (!access) return json(403, { error: 'Purchase required' });
  }

  // Which edition to hand back. No language asked for (every older client,
  // and the first open from a new one) means the primary, which is what
  // books.s3_key already points at.
  //
  // Access was decided above, for the book as a whole: whoever may read one
  // edition may read all of them. Switching language mid-read must not look
  // like a fresh purchase decision, and buying a book is buying the book,
  // not one translation of it.
  const wanted = String(body.language || '').trim();
  let s3Key = book.s3_key;
  if (wanted && wanted !== book.language) {
    const edition = await queryOne(
      'select s3_key from book_editions where book_id = :bookId and language = :language',
      { bookId, language: wanted }
    );
    // A language that is not published falls back to the primary rather
    // than erroring: the alternative is a reader stuck on a blank page
    // because a mod removed an edition while it was open.
    if (edition) s3Key = edition.s3_key;
  }

  const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: s3Key }), { expiresIn: 3600 });
  return json(200, { url });
}

// Starts a Razorpay checkout for *downloading* a book's PDF — independent
// of createBookOrder/verifyBookPurchase above, which only gate reading it
// in-app. A book can charge for this even if it's free (or already
// purchased) to read; book_downloads (not book_access) tracks who's paid,
// since a book_access row is one-per-(book,user) and can't represent read
// access and download access at once for the same book.
async function createBookDownloadOrder(userId, bookId) {
  if (await hasFreeAccess(userId)) return json(400, { error: 'This download is already included in your account' });
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }

  const book = await queryOne('select download_price from books where id = :id', { id: bookId });
  if (!book) return json(404, { error: 'Book not found' });
  if (book.download_price == null) return json(400, { error: 'This book is not available for download' });

  const owned = await queryOne(
    `select 1 from book_downloads where book_id = :bookId and user_id = :userId`,
    { bookId, userId }
  );
  if (owned) return json(400, { error: 'You already purchased the download' });

  const giftPrice = await getActiveGiftPrice('book', bookId, 'download', userId);
  const amount = Math.round((giftPrice ?? Number(book.download_price)) * 100); // Razorpay wants paise
  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
    body: JSON.stringify({
      amount,
      currency: 'INR',
      receipt: `bookdl_${bookId}_${userId}`.slice(0, 40),
      notes: { bookId, userId, kind: 'download' },
    }),
  });
  const order = await res.json();
  if (!res.ok) return json(502, { error: order?.error?.description || 'Could not start payment' });
  await recordPaymentOrder(userId, 'book_download', bookId, amount, order.id);

  return json(200, { orderId: order.id, amount: order.amount, currency: order.currency, keyId: RAZORPAY_KEY_ID });
}

// Mirrors verifyBookPurchase exactly, but records a book_downloads row —
// the notes' `kind` is checked alongside bookId/userId so a signature from
// paying to *read* a (cheap) book can't be replayed here to unlock a
// download for free, or vice versa.
async function verifyBookDownload(userId, bookId, body) {
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }

  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = body;
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return json(400, { error: 'Missing payment details' });
  }

  const expected = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  if (expected !== razorpaySignature) return json(400, { error: 'Payment verification failed' });

  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const orderRes = await fetch(`https://api.razorpay.com/v1/orders/${razorpayOrderId}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  const order = await orderRes.json();
  if (!orderRes.ok) return json(502, { error: 'Could not verify payment' });
  if (order.notes?.bookId !== bookId || order.notes?.userId !== userId || order.notes?.kind !== 'download') {
    return json(400, { error: 'Payment verification failed' });
  }
  if (order.status !== 'paid') {
    await markPaymentOrderStatus(razorpayOrderId, 'failed');
    return json(400, { error: 'Payment not completed' });
  }

  await markPaymentOrderStatus(razorpayOrderId, 'paid');
  await query(
    `insert into book_downloads (book_id, user_id) values (:bookId, :userId)
     on conflict (book_id, user_id) do nothing`,
    { bookId, userId }
  );
  await clearContentGift('book', bookId, 'download', userId);
  return json(200, { ok: true });
}

// Play Billing equivalent of createBookDownloadOrder. Downloading has its
// own price and its own Play product ('bookdl_' rather than 'book_'), so
// a token from paying to read a book can't be posted here to unlock the
// download — the same separation the Razorpay flow gets from checking
// notes.kind.
async function createBookDownloadPlayOrder(userId, bookId) {
  if (await hasFreeAccess(userId)) return json(400, { error: 'This download is already included in your account' });

  const book = await queryOne('select title, download_price from books where id = :id', { id: bookId });
  if (!book) return json(404, { error: 'Book not found' });
  if (book.download_price == null) return json(400, { error: 'This book is not available for download' });

  const owned = await queryOne(
    'select 1 from book_downloads where book_id = :bookId and user_id = :userId',
    { bookId, userId }
  );
  if (owned) return json(400, { error: 'You already purchased the download' });

  const giftPrice = await getActiveGiftPrice('book', bookId, 'download', userId);
  return await startPlayOrder({
    userId,
    category: 'book_download',
    referenceId: bookId,
    productId: playProductId('bookdl', bookId),
    rupees: giftPrice ?? Number(book.download_price),
    title: `${book.title} (download)`,
    description: `Download the PDF of "${book.title}" to your device.`,
  });
}

async function verifyBookDownloadPlayPurchase(userId, bookId, body) {
  return await completePlayPurchase({
    userId,
    category: 'book_download',
    referenceId: bookId,
    productId: playProductId('bookdl', bookId),
    purchaseToken: body?.purchaseToken,
    grant: async () => {
      await query(
        `insert into book_downloads (book_id, user_id) values (:bookId, :userId)
         on conflict (book_id, user_id) do nothing`,
        { bookId, userId }
      );
      await clearContentGift('book', bookId, 'download', userId);
    },
  });
}

// Returns a short-lived signed URL to the raw PDF for an actual device
// download — unlike openBook's URL (handed to the in-app, screen-capture-
// guarded PDF viewer only), this one is meant to be opened directly so the
// OS downloads the file. Requires a download_price to be set and a
// verified book_downloads row; there's no free download path, even for a
// free-to-read book.
//
// The book_downloads row is a permanent entitlement, not a credit: it is
// checked, never spent, so someone who paid can come back and fetch the
// file as often as they like — and `body.language` lets each of those
// fetches be a different edition, on the same reasoning openBook uses.
// Paying for the download buys the book, not one translation of it.
async function downloadBook(userId, bookId, body = {}) {
  const book = await queryOne('select download_price, s3_key, language from books where id = :id', { id: bookId });
  if (!book) return json(404, { error: 'Book not found' });
  const freeForMod = await hasFreeAccess(userId);
  if (book.download_price == null) {
    const bundleDownload = freeForMod && await queryOne(
      `select 1 from book_bundle_items bi
       join book_bundles bb on bb.id = bi.bundle_id
       where bi.book_id = :bookId and bb.download_price is not null
       limit 1`,
      { bookId }
    );
    if (!bundleDownload) return json(400, { error: 'This book is not available for download' });
  }

  if (!freeForMod) {
    const owned = await queryOne(
      `select 1 from book_downloads where book_id = :bookId and user_id = :userId`,
      { bookId, userId }
    );
    if (!owned) return json(403, { error: 'Purchase required' });
  }

  // Which edition's PDF to hand over. No language asked for (the Android
  // app, and any older web build) means the primary, which is what
  // books.s3_key points at. An unpublished language falls back to the
  // primary rather than erroring, same as openBook.
  const wanted = String(body.language || '').trim();
  let s3Key = book.s3_key;
  if (wanted && wanted !== book.language) {
    const edition = await queryOne(
      'select s3_key from book_editions where book_id = :bookId and language = :language',
      { bookId, language: wanted }
    );
    if (edition) s3Key = edition.s3_key;
  }

  const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: s3Key }), { expiresIn: 3600 });
  return json(200, { url });
}

// ---- book bundles ---------------------------------------------------
// A bundle is a mod-assembled grouping over existing books sold for one
// discounted price (see book_bundles in schema.sql). It owns no files, so
// everything it renders — covers, titles, descriptions — comes from the
// books it contains.

// Shared by listBundles and createBundle so a freshly created bundle comes
// back in exactly the shape the shelf already renders.
async function bundleItemsFor(bundleIds) {
  if (bundleIds.length === 0) return new Map();
  const { rows } = await query(
    `select bi.bundle_id, bi.is_cover, bi.position,
            b.id, b.title, b.description, b.language, b.price, b.is_free, b.cover_key
     from book_bundle_items bi
     join books b on b.id = bi.book_id
     where bi.bundle_id in (${bundleIds.map((_, i) => `:id${i}`).join(', ')})
     order by bi.position asc, b.title asc`,
    Object.fromEntries(bundleIds.map((id, i) => [`id${i}`, id]))
  );
  const byBundle = new Map(bundleIds.map((id) => [id, []]));
  // Sequential rather than Promise.all: each row needs its own signed
  // cover URL, and a bundle shelf is a handful of rows, not hundreds.
  for (const r of rows) {
    byBundle.get(r.bundle_id)?.push({
      id: r.id,
      title: r.title,
      description: r.description,
      language: r.language,
      isFree: r.is_free,
      price: r.price == null ? null : Number(r.price),
      isCover: r.is_cover,
      coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: r.cover_key }), { expiresIn: 3600 }),
    });
  }
  return byBundle;
}

function shapeBundle(row, books, freeForMod = false) {
  const covers = books.filter((b) => b.isCover);
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    price: Number(row.price),
    originalPrice: row.original_price == null ? null : Number(row.original_price),
    downloadPrice: row.download_price == null ? null : Number(row.download_price),
    createdAt: row.created_at,
    createdBy: row.created_by,
    bookCount: books.length,
    // The mod's chosen cover books, falling back to the first three by
    // position so a bundle always has artwork to fan out.
    coverUrls: (covers.length ? covers : books).slice(0, 3).map((b) => b.coverUrl),
    books,
    freeForMod,
    hasAccess: freeForMod || !!row.has_access,
    hasDownloadAccess: (freeForMod && row.download_price != null) || !!row.has_download_access,
  };
}

async function listBundles(userId) {
  const freeForMod = await hasFreeAccess(userId);
  const { rows } = await query(
    `select bb.id, bb.title, bb.description, bb.category, bb.price, bb.original_price,
            bb.download_price, bb.created_at, bb.created_by,
            (select 1 from book_bundle_access a where a.bundle_id = bb.id and a.user_id = :userId) as has_access,
            (select 1 from book_bundle_downloads d where d.bundle_id = bb.id and d.user_id = :userId) as has_download_access
     from book_bundles bb
     order by bb.position asc, bb.created_at desc
     limit 100`,
    { userId: userId ?? ANON_USER_ID }
  );
  const items = await bundleItemsFor(rows.map((r) => r.id));
  return json(200, { bundles: rows.map((r) => shapeBundle(r, items.get(r.id) ?? [], freeForMod)) });
}

async function createBundle(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const price = Number(body.price);
  const originalPrice =
    body.originalPrice == null || body.originalPrice === '' ? null : Number(body.originalPrice);
  const downloadPrice =
    body.downloadPrice == null || body.downloadPrice === '' ? null : Number(body.downloadPrice);
  // De-duplicated: the same book twice would break the
  // (bundle_id, book_id) primary key and inflate the book count.
  const bookIds = [...new Set((Array.isArray(body.bookIds) ? body.bookIds : []).map(String))];
  const coverIds = [...new Set((Array.isArray(body.coverBookIds) ? body.coverBookIds : []).map(String))];

  if (!title) return json(400, { error: 'A bundle name is required' });
  if (bookIds.length < 2) return json(400, { error: 'Pick at least two books for the bundle' });
  if (!Number.isFinite(price) || price <= 0) return json(400, { error: 'Enter a valid bundle price' });
  if (originalPrice != null && (!Number.isFinite(originalPrice) || originalPrice <= price)) {
    return json(400, { error: 'The original price must be higher than the bundle price' });
  }
  if (downloadPrice != null && (!Number.isFinite(downloadPrice) || downloadPrice <= 0)) {
    return json(400, { error: 'Enter a valid download price, or leave it blank' });
  }
  if (coverIds.length > 3) return json(400, { error: 'Pick at most three cover books' });
  if (coverIds.some((id) => !bookIds.includes(id))) {
    return json(400, { error: 'Cover books must be part of the bundle' });
  }

  // Every id has to be a real book, or the shelf would render a bundle
  // whose count does not match what it can show.
  const { rows: found } = await query(
    `select id from books where id in (${bookIds.map((_, i) => `:id${i}`).join(', ')})`,
    Object.fromEntries(bookIds.map((id, i) => [`id${i}`, id]))
  );
  if (found.length !== bookIds.length) return json(400, { error: 'One of those books no longer exists' });

  // One below the current front, so a new bundle leads the shelf — same
  // reasoning as uploadBook/uploadGalleryPhoto.
  const { min } = await queryOne('select coalesce(min(position), 0) as min from book_bundles');
  const row = await queryOne(
    `insert into book_bundles (title, description, price, original_price, download_price, created_by, position)
     values (:title, :description, :price, :originalPrice, :downloadPrice, :userId, :position)
     returning id, title, description, category, price, original_price, download_price, created_at, created_by`,
    { title, description: description || null, price, originalPrice, downloadPrice, userId, position: min - 1 }
  );

  for (const [index, bookId] of bookIds.entries()) {
    await query(
      `insert into book_bundle_items (bundle_id, book_id, is_cover, position)
       values (:bundleId, :bookId, :isCover, :position)`,
      { bundleId: row.id, bookId, isCover: coverIds.includes(bookId), position: index }
    );
  }

  await syncPlayCatalog(playCatalogForBundle(row));

  const items = await bundleItemsFor([row.id]);
  return json(201, { bundle: shapeBundle(row, items.get(row.id) ?? []) });
}

async function deleteBundle(userId, bundleId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const row = await queryOne('select id from book_bundles where id = :id', { id: bundleId });
  if (!row) return json(404, { error: 'Bundle not found' });
  // Items and access rows cascade. Books already granted by a past
  // purchase live in book_access and are deliberately left alone —
  // someone who paid keeps what they bought.
  await query('delete from book_bundles where id = :id', { id: bundleId });
  return json(200, { ok: true });
}

// `kind` is 'purchase' (read every book in the bundle) or 'download'
// (download every book's PDF), mirroring the two independent prices a
// single book already has.
async function createBundleOrder(userId, bundleId, kind) {
  if (await hasFreeAccess(userId)) return json(400, { error: 'This bundle is already included in your account' });
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }

  const bundle = await queryOne(
    'select price, download_price from book_bundles where id = :id',
    { id: bundleId }
  );
  if (!bundle) return json(404, { error: 'Bundle not found' });

  const isDownload = kind === 'download';
  const rupees = isDownload ? bundle.download_price : bundle.price;
  if (rupees == null) return json(400, { error: 'This bundle is not available for download' });

  const table = isDownload ? 'book_bundle_downloads' : 'book_bundle_access';
  const owned = await queryOne(
    `select 1 from ${table} where bundle_id = :bundleId and user_id = :userId`,
    { bundleId, userId }
  );
  if (owned) return json(400, { error: 'You already own this bundle' });

  const amount = Math.round(Number(rupees) * 100); // Razorpay wants paise
  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
    body: JSON.stringify({
      amount,
      currency: 'INR',
      receipt: `bundle_${bundleId}_${userId}`.slice(0, 40),
      notes: { bundleId, userId, kind },
    }),
  });
  const order = await res.json();
  if (!res.ok) return json(502, { error: order?.error?.description || 'Could not start payment' });
  await recordPaymentOrder(userId, isDownload ? 'bundle_download' : 'bundle_purchase', bundleId, amount, order.id);

  return json(200, { orderId: order.id, amount: order.amount, currency: order.currency, keyId: RAZORPAY_KEY_ID });
}

// Mirrors verifyBookDownload: the signature is checked, then the order is
// re-read from Razorpay and its notes matched on bundleId/userId/kind, so
// a signature from one bundle — or from the cheaper of a bundle's two
// prices — cannot be replayed to unlock another.
async function verifyBundleOrder(userId, bundleId, kind, body) {
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }

  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = body;
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return json(400, { error: 'Missing payment details' });
  }

  const expected = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  if (expected !== razorpaySignature) return json(400, { error: 'Payment verification failed' });

  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const orderRes = await fetch(`https://api.razorpay.com/v1/orders/${razorpayOrderId}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  const order = await orderRes.json();
  if (!orderRes.ok) return json(502, { error: 'Could not verify payment' });
  if (order.notes?.bundleId !== bundleId || order.notes?.userId !== userId || order.notes?.kind !== kind) {
    return json(400, { error: 'Payment verification failed' });
  }
  if (order.status !== 'paid') {
    await markPaymentOrderStatus(razorpayOrderId, 'failed');
    return json(400, { error: 'Payment not completed' });
  }

  await markPaymentOrderStatus(razorpayOrderId, 'paid');

  const { rows: items } = await query(
    'select book_id from book_bundle_items where bundle_id = :bundleId',
    { bundleId }
  );
  const isDownload = kind === 'download';

  // Fan the single payment out into the per-book entitlements the rest of
  // the app already understands, so no other read/download path has to
  // learn about bundles at all.
  for (const { book_id: bookId } of items) {
    if (isDownload) {
      await query(
        `insert into book_downloads (book_id, user_id) values (:bookId, :userId)
         on conflict (book_id, user_id) do nothing`,
        { bookId, userId }
      );
    } else {
      await query(
        `insert into book_access (book_id, user_id, kind) values (:bookId, :userId, 'purchase')
         on conflict (book_id, user_id) do nothing`,
        { bookId, userId }
      );
    }
  }

  await query(
    `insert into ${isDownload ? 'book_bundle_downloads' : 'book_bundle_access'} (bundle_id, user_id)
     values (:bundleId, :userId) on conflict (bundle_id, user_id) do nothing`,
    { bundleId, userId }
  );
  return json(200, { ok: true });
}

// Play Billing counterparts of createBundleOrder/verifyBundleOrder above,
// used by the Android app; the Razorpay pair stays for the web app.
async function createBundlePlayOrder(userId, bundleId, kind) {
  if (await hasFreeAccess(userId)) return json(400, { error: 'This bundle is already included in your account' });

  const bundle = await queryOne('select title, price, download_price from book_bundles where id = :id', {
    id: bundleId,
  });
  if (!bundle) return json(404, { error: 'Bundle not found' });

  const isDownload = kind === 'download';
  const rupees = isDownload ? bundle.download_price : bundle.price;
  if (rupees == null) return json(400, { error: 'This bundle is not available for download' });

  const table = isDownload ? 'book_bundle_downloads' : 'book_bundle_access';
  const owned = await queryOne(`select 1 from ${table} where bundle_id = :bundleId and user_id = :userId`, {
    bundleId,
    userId,
  });
  if (owned) return json(400, { error: 'You already own this bundle' });

  return await startPlayOrder({
    userId,
    category: isDownload ? 'bundle_download' : 'bundle_purchase',
    referenceId: bundleId,
    productId: playProductId(isDownload ? 'bundledl' : 'bundle', bundleId),
    rupees,
    title: isDownload ? `${bundle.title} (download all)` : bundle.title,
    description: isDownload
      ? `Download every book in the "${bundle.title}" bundle to your device.`
      : `Every book in the "${bundle.title}" bundle, in the Vishwasampada app.`,
  });
}

// Mirrors verifyBundleOrder: fans the single Play purchase out into the
// same per-book entitlements, so no other read/download path has to learn
// about bundles or Play at all. The anti-replay check lives in
// completePlayPurchase; all that's left here is the grant.
async function verifyBundlePlayPurchase(userId, bundleId, kind, body) {
  const isDownload = kind === 'download';
  return await completePlayPurchase({
    userId,
    category: isDownload ? 'bundle_download' : 'bundle_purchase',
    referenceId: bundleId,
    productId: playProductId(isDownload ? 'bundledl' : 'bundle', bundleId),
    purchaseToken: body?.purchaseToken,
    grant: async () => {
      const { rows: items } = await query('select book_id from book_bundle_items where bundle_id = :bundleId', {
        bundleId,
      });
      for (const { book_id: bookId } of items) {
        if (isDownload) {
          await query(
            `insert into book_downloads (book_id, user_id) values (:bookId, :userId)
             on conflict (book_id, user_id) do nothing`,
            { bookId, userId }
          );
        } else {
          await query(
            `insert into book_access (book_id, user_id, kind) values (:bookId, :userId, 'purchase')
             on conflict (book_id, user_id) do nothing`,
            { bookId, userId }
          );
        }
      }
      await query(
        `insert into ${isDownload ? 'book_bundle_downloads' : 'book_bundle_access'} (bundle_id, user_id)
         values (:bundleId, :userId) on conflict (bundle_id, user_id) do nothing`,
        { bundleId, userId }
      );
    },
  });
}

// ---- videos ---------------------------------------------------------
// Mirrors the books flow exactly (list/presign/create/order/verify/open),
// reusing BOOKS_BUCKET under videos/, video-thumbnails/, video-covers/
// prefixes rather than standing up a dedicated bucket + IAM policy.

async function presignVideoUpload(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  if (!BOOKS_BUCKET) throw new Error('BOOKS_BUCKET is not configured');

  const isClip = body.kind === 'clip';
  const contentType = body.mimeType || (isClip ? 'video/mp4' : 'image/jpeg');
  const ext = contentType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || (isClip ? 'mp4' : 'jpg');
  const prefix = body.kind === 'cover' ? 'video-covers' : body.kind === 'thumbnail' ? 'video-thumbnails' : 'videos';
  // Random suffix, not just userId+timestamp — a course upload presigns many
  // clips/thumbnails back-to-back and two calls landing in the same
  // millisecond would otherwise collide on the same key.
  const key = `${prefix}/${userId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  // Clip uploads are large and slow — a longer presign expiry than the book
  // PDF's 5 minutes so the URL doesn't expire mid-upload.
  const expiresIn = isClip ? 1800 : 300;
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket: BOOKS_BUCKET, Key: key, ContentType: contentType }),
    { expiresIn }
  );
  return json(200, { key, uploadUrl });
}

// Any signed-in user can browse videos; only a mod can upload one. A
// 'single' video has exactly one video_clips row; a 'course' has one row
// per uploaded clip, in upload order.
// Every category currently in use, derived from videos.category — same
// shape as listBookCategories, no separate lookup table.
async function listVideoCategories() {
  const { rows } = await query('select distinct category from videos order by category');
  return json(200, { categories: rows.map((r) => r.category) });
}

// Mirrors renameBookCategory exactly — rename or merge a video category.
async function renameVideoCategory(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const from = String(body.from || '').trim();
  const to = String(body.to || '').trim();
  if (!from || !to) return json(400, { error: 'Both the old and new category names are required' });
  if (from === to) return json(200, { ok: true });
  const { numberOfRecordsUpdated } = await query(
    'update videos set category = :to where category = :from',
    { from, to }
  );
  return json(200, { ok: true, updated: numberOfRecordsUpdated });
}

async function listVideos(userId) {
  const freeForMod = await hasFreeAccess(userId);
  const { rows } = await query(
    `select v.id, v.title, v.description, v.language, v.category, v.is_free, v.price, v.kind, v.cover_key, v.created_at, v.uploaded_by,
            count(va.user_id) as access_count,
            bool_or(va.user_id = :userId) as has_access,
            (select count(*) from video_clips vc where vc.video_id = v.id) as clip_count,
            max(cg.override_price) as gift_price
     from videos v
     left join video_access va on va.video_id = v.id
     left join content_gifts cg on cg.content_type = 'video' and cg.access_kind = 'read'
       and cg.content_id = v.id and cg.user_id = :userId
     group by v.id
     order by v.created_at desc
     limit 500`,
    { userId: userId ?? ANON_USER_ID }
  );
  const videos = await Promise.all(rows.map(async (r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    language: r.language,
    category: r.category,
    isFree: r.is_free,
    price: r.price == null ? null : Number(r.price),
    // A mod-gifted discount on this user's next purchase — see
    // content_gifts' comment in schema.sql.
    giftPrice: r.gift_price == null ? null : Number(r.gift_price),
    kind: r.kind,
    coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: r.cover_key }), { expiresIn: 3600 }),
    createdAt: r.created_at,
    uploadedBy: r.uploaded_by,
    clipCount: Number(r.clip_count) || 0,
    accessCount: Number(r.access_count) || 0,
    freeForMod,
    hasAccess: freeForMod || !!r.has_access,
  })));
  return json(200, { videos });
}

async function createVideo(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const language = String(body.language || '').trim();
  const category = String(body.category || '').trim() || 'Uncategorized';
  const isFree = !!body.isFree;
  const price = isFree ? null : Number(body.price);
  const kind = body.kind === 'course' ? 'course' : 'single';
  const coverKey = String(body.coverKey || '').trim();
  const clips = Array.isArray(body.clips) ? body.clips : [];

  if (!title) return json(400, { error: 'Title is required' });
  if (!language) return json(400, { error: 'Language is required' });
  if (!isFree && (!Number.isFinite(price) || price <= 0)) return json(400, { error: 'Enter a valid price' });
  if (!coverKey) return json(400, { error: 'A cover image is required' });
  if (clips.length === 0) return json(400, { error: 'At least one video is required' });
  if (kind === 'single' && clips.length !== 1) {
    return json(400, { error: 'A single video upload takes exactly one video' });
  }
  for (const clip of clips) {
    if (!clip.s3Key || !clip.thumbnailKey) return json(400, { error: 'Every video needs a file and a thumbnail' });
  }

  const row = await queryOne(
    `insert into videos (title, description, language, category, is_free, price, kind, cover_key, uploaded_by)
     values (:title, :description, :language, :category, :isFree, :price, :kind, :coverKey, :userId)
     returning id, title, description, language, category, is_free, price, kind, cover_key, created_at, uploaded_by`,
    { title, description: description || null, language, category, isFree, price, kind, coverKey, userId }
  );

  await syncPlayCatalog(playCatalogForVideo(row));

  for (const [index, clip] of clips.entries()) {
    await query(
      `insert into video_clips (video_id, title, s3_key, thumbnail_key, position)
       values (:videoId, :title, :s3Key, :thumbnailKey, :position)`,
      {
        videoId: row.id,
        title: String(clip.title || `Part ${index + 1}`).trim() || `Part ${index + 1}`,
        s3Key: clip.s3Key,
        thumbnailKey: clip.thumbnailKey,
        position: index,
      }
    );
  }

  return json(201, {
    video: {
      id: row.id,
      title: row.title,
      description: row.description,
      language: row.language,
      category: row.category,
      isFree: row.is_free,
      price: row.price == null ? null : Number(row.price),
      kind: row.kind,
      coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: row.cover_key }), { expiresIn: 3600 }),
      createdAt: row.created_at,
      uploadedBy: row.uploaded_by,
      clipCount: clips.length,
      accessCount: 0,
      hasAccess: false,
    },
  });
}

// Any signed-in admin can fetch a video's clip list (title + thumbnail
// only, no video file URL) for the edit dialog — deliberately not gated by
// video_access/purchase, since a mod editing their own paid upload hasn't
// necessarily "bought" it themselves.
async function listVideoClipsForAdmin(userId, videoId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const video = await queryOne('select id from videos where id = :id', { id: videoId });
  if (!video) return json(404, { error: 'Video not found' });

  const { rows: clips } = await query(
    `select id, title, thumbnail_key, position from video_clips where video_id = :id order by position asc`,
    { id: videoId }
  );
  const signedClips = await Promise.all(
    clips.map(async (c) => ({
      id: c.id,
      title: c.title,
      position: c.position,
      thumbnailUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: c.thumbnail_key }), {
        expiresIn: 3600,
      }),
    }))
  );
  return json(200, { clips: signedClips });
}

// Edits a video/course's metadata (title, description, language, price,
// cover) and, optionally, renames existing clips (body.clips: [{id, title}])
// — the clip list's membership itself (adding/removing videos from a
// course) isn't editable here, only re-uploading replaces that. Metadata
// fields require the full set, same validation as createVideo, rather than
// a partial patch.
async function updateVideo(userId, videoId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const existing = await queryOne('select cover_key from videos where id = :id', { id: videoId });
  if (!existing) return json(404, { error: 'Video not found' });

  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const language = String(body.language || '').trim();
  const category = String(body.category || '').trim() || 'Uncategorized';
  const isFree = !!body.isFree;
  const price = isFree ? null : Number(body.price);
  const coverKey = String(body.coverKey || existing.cover_key).trim();

  if (!title) return json(400, { error: 'Title is required' });
  if (!language) return json(400, { error: 'Language is required' });
  if (!isFree && (!Number.isFinite(price) || price <= 0)) return json(400, { error: 'Enter a valid price' });

  const row = await queryOne(
    `update videos set title = :title, description = :description, language = :language, category = :category,
       is_free = :isFree, price = :price, cover_key = :coverKey
     where id = :id
     returning id, title, description, language, category, is_free, price, kind, cover_key, created_at, uploaded_by`,
    { title, description: description || null, language, category, isFree, price, coverKey, id: videoId }
  );

  await syncPlayCatalog(playCatalogForVideo(row));

  if (coverKey !== existing.cover_key) {
    // Best-effort — an orphaned old cover just leaks storage, same as the
    // tolerance elsewhere (deleteGalleryPhoto, deleteVideo below).
    s3.send(new DeleteObjectCommand({ Bucket: BOOKS_BUCKET, Key: existing.cover_key })).catch((err) => {
      console.error('updateVideo: failed to delete old cover', err);
    });
  }

  if (Array.isArray(body.clips)) {
    for (const clip of body.clips) {
      const clipTitle = String(clip?.title || '').trim();
      if (!clip?.id || !clipTitle) continue;
      // Scoped to this video_id too, not just the clip id, so one video's
      // edit payload can never rename a clip belonging to another video.
      await query('update video_clips set title = :title where id = :clipId and video_id = :videoId', {
        title: clipTitle,
        clipId: clip.id,
        videoId,
      });
    }
  }

  const { rows: countRows } = await query('select count(*)::int as count from video_clips where video_id = :id', {
    id: videoId,
  });

  return json(200, {
    video: {
      id: row.id,
      title: row.title,
      description: row.description,
      language: row.language,
      category: row.category,
      isFree: row.is_free,
      price: row.price == null ? null : Number(row.price),
      kind: row.kind,
      coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: row.cover_key }), { expiresIn: 3600 }),
      createdAt: row.created_at,
      uploadedBy: row.uploaded_by,
      clipCount: countRows[0].count,
    },
  });
}

// Deletes a video/course entirely — the row (cascading to video_clips and
// video_access via FK) plus every S3 object it owned (cover + each clip's
// video file and thumbnail). Mirrors deleteGalleryPhoto: the DB delete is
// authoritative and happens first; S3 cleanup is best-effort after.
async function deleteVideo(userId, videoId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const video = await queryOne('select cover_key from videos where id = :id', { id: videoId });
  if (!video) return json(404, { error: 'Video not found' });

  const { rows: clips } = await query('select s3_key, thumbnail_key from video_clips where video_id = :id', {
    id: videoId,
  });

  await query('delete from videos where id = :id', { id: videoId });

  const keysToDelete = [video.cover_key, ...clips.flatMap((c) => [c.s3_key, c.thumbnail_key])];
  await Promise.all(
    keysToDelete.map((key) =>
      s3.send(new DeleteObjectCommand({ Bucket: BOOKS_BUCKET, Key: key })).catch((err) => {
        console.error('deleteVideo: failed to delete S3 object', key, err);
      })
    )
  );
  return json(200, { ok: true });
}

// Starts a Razorpay checkout for a priced video/course — identical shape to
// createBookOrder.
async function createVideoOrder(userId, videoId) {
  if (await hasFreeAccess(userId)) return json(400, { error: 'This video is already included in your account' });
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }

  const video = await queryOne('select is_free, price from videos where id = :id', { id: videoId });
  if (!video) return json(404, { error: 'Video not found' });
  if (video.is_free) return json(400, { error: 'This video is free' });

  const owned = await queryOne(
    `select 1 from video_access where video_id = :videoId and user_id = :userId and kind = 'purchase'`,
    { videoId, userId }
  );
  if (owned) return json(400, { error: 'You already own this' });

  const giftPrice = await getActiveGiftPrice('video', videoId, 'read', userId);
  const amount = Math.round((giftPrice ?? Number(video.price)) * 100);
  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
    body: JSON.stringify({
      amount,
      currency: 'INR',
      receipt: `video_${videoId}_${userId}`.slice(0, 40),
      notes: { videoId, userId },
    }),
  });
  const order = await res.json();
  if (!res.ok) return json(502, { error: order?.error?.description || 'Could not start payment' });
  await recordPaymentOrder(userId, 'video_purchase', videoId, amount, order.id);

  return json(200, { orderId: order.id, amount: order.amount, currency: order.currency, keyId: RAZORPAY_KEY_ID });
}

// Same hardened shape as verifyBookPurchase from the start: the signature
// alone only proves Razorpay produced this orderId+paymentId pair, not
// which video/user it was for, so the order is fetched back and its notes
// (set in createVideoOrder above) plus paid status are checked before
// granting access — otherwise a signature from buying one cheap video could
// be replayed here against any other videoId to unlock it for free.
async function verifyVideoPurchase(userId, videoId, body) {
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }

  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = body;
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return json(400, { error: 'Missing payment details' });
  }

  const expected = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  if (expected !== razorpaySignature) return json(400, { error: 'Payment verification failed' });

  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const orderRes = await fetch(`https://api.razorpay.com/v1/orders/${razorpayOrderId}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  const order = await orderRes.json();
  if (!orderRes.ok) return json(502, { error: 'Could not verify payment' });
  if (order.notes?.videoId !== videoId || order.notes?.userId !== userId) {
    return json(400, { error: 'Payment verification failed' });
  }
  if (order.status !== 'paid') {
    await markPaymentOrderStatus(razorpayOrderId, 'failed');
    return json(400, { error: 'Payment not completed' });
  }

  await markPaymentOrderStatus(razorpayOrderId, 'paid');
  await query(
    `insert into video_access (video_id, user_id, kind) values (:videoId, :userId, 'purchase')
     on conflict (video_id, user_id) do nothing`,
    { videoId, userId }
  );
  await clearContentGift('video', videoId, 'read', userId);
  return json(200, { ok: true });
}

// Play Billing equivalent of createVideoOrder — identical shape to
// createBookPlayOrder, as the Razorpay pair already were to each other.
async function createVideoPlayOrder(userId, videoId) {
  if (await hasFreeAccess(userId)) return json(400, { error: 'This video is already included in your account' });

  const video = await queryOne('select title, is_free, price from videos where id = :id', { id: videoId });
  if (!video) return json(404, { error: 'Video not found' });
  if (video.is_free) return json(400, { error: 'This video is free' });

  const owned = await queryOne(
    `select 1 from video_access where video_id = :videoId and user_id = :userId and kind = 'purchase'`,
    { videoId, userId }
  );
  if (owned) return json(400, { error: 'You already own this' });

  const giftPrice = await getActiveGiftPrice('video', videoId, 'read', userId);
  return await startPlayOrder({
    userId,
    category: 'video_purchase',
    referenceId: videoId,
    productId: playProductId('video', videoId),
    rupees: giftPrice ?? Number(video.price),
    title: video.title,
    description: `Watch "${video.title}" in the Vishwasampada app.`,
  });
}

async function verifyVideoPlayPurchase(userId, videoId, body) {
  return await completePlayPurchase({
    userId,
    category: 'video_purchase',
    referenceId: videoId,
    productId: playProductId('video', videoId),
    purchaseToken: body?.purchaseToken,
    grant: async () => {
      await query(
        `insert into video_access (video_id, user_id, kind) values (:videoId, :userId, 'purchase')
         on conflict (video_id, user_id) do nothing`,
        { videoId, userId }
      );
      await clearContentGift('video', videoId, 'read', userId);
    },
  });
}

// Opening a free video records the watch (first time only); a priced video
// requires an existing 'purchase' access row. Returns every clip's signed
// URL + thumbnail at once — a course is unlocked as a whole, not per-clip.
async function openVideo(userId, videoId) {
  const video = await queryOne('select is_free from videos where id = :id', { id: videoId });
  if (!video) return json(404, { error: 'Video not found' });

  if (video.is_free) {
    await query(
      `insert into video_access (video_id, user_id, kind) values (:videoId, :userId, 'read')
       on conflict (video_id, user_id) do nothing`,
      { videoId, userId }
    );
  } else if (!(await hasFreeAccess(userId))) {
    const access = await queryOne(
      `select 1 from video_access where video_id = :videoId and user_id = :userId and kind = 'purchase'`,
      { videoId, userId }
    );
    if (!access) return json(403, { error: 'Purchase required' });
  }

  const { rows: clips } = await query(
    `select id, title, s3_key, thumbnail_key, position from video_clips where video_id = :videoId order by position asc`,
    { videoId }
  );
  const signedClips = await Promise.all(clips.map(async (c) => ({
    id: c.id,
    title: c.title,
    position: c.position,
    url: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: c.s3_key }), { expiresIn: 3600 }),
    thumbnailUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: c.thumbnail_key }), { expiresIn: 3600 }),
  })));
  return json(200, { clips: signedClips });
}

// ---- donations --------------------------------------------------------
// A gift to the foundation rather than a purchase, which makes it the
// one paid flow with no server-side price to check: the donor names the
// amount. That is handled by pinning the figure to the order row at
// creation and reading Razorpay's own record of it back at verify time,
// so a client can never claim to have given more than it actually paid.

const MIN_DONATION = 1;
const MAX_DONATION = 500000;

async function createDonationOrder(userId, body) {
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }

  const donorName = String(body?.name ?? '').trim();
  const phone = String(body?.phone ?? '').trim();
  const rupees = Number(body?.amount);

  if (donorName.length < 2) return json(400, { error: 'Please enter your name' });
  if (!/^[0-9+\-\s()]{6,20}$/.test(phone)) return json(400, { error: 'Please enter a valid phone number' });
  if (!Number.isFinite(rupees) || rupees < MIN_DONATION || rupees > MAX_DONATION) {
    return json(400, { error: `Enter an amount between ₹${MIN_DONATION} and ₹${MAX_DONATION}` });
  }

  const amount = Math.round(rupees * 100); // Razorpay wants paise
  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
    body: JSON.stringify({
      amount,
      currency: 'INR',
      receipt: `donate_${userId}_${Date.now()}`.slice(0, 40),
      notes: { userId, kind: 'donation' },
    }),
  });
  const order = await res.json();
  if (!res.ok) return json(502, { error: order?.error?.description || 'Could not start payment' });

  await query(
    `insert into donations (user_id, donor_name, phone, amount, razorpay_order_id)
     values (:userId, :donorName, :phone, :amount, :orderId)`,
    { userId, donorName, phone, amount: amount / 100, orderId: order.id }
  );
  await recordPaymentOrder(userId, 'donation', null, amount, order.id);

  return json(200, { orderId: order.id, amount: order.amount, currency: order.currency, keyId: RAZORPAY_KEY_ID });
}

async function verifyDonation(userId, body) {
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }

  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = body;
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return json(400, { error: 'Missing payment details' });
  }

  const expected = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  if (expected !== razorpaySignature) return json(400, { error: 'Payment verification failed' });

  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const orderRes = await fetch(`https://api.razorpay.com/v1/orders/${razorpayOrderId}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  const order = await orderRes.json();
  if (!orderRes.ok) return json(502, { error: 'Could not verify payment' });
  if (order.notes?.userId !== userId || order.notes?.kind !== 'donation') {
    return json(400, { error: 'Payment verification failed' });
  }
  if (order.status !== 'paid') {
    await markPaymentOrderStatus(razorpayOrderId, 'failed');
    await query(`update donations set status = 'failed' where razorpay_order_id = :orderId`, {
      orderId: razorpayOrderId,
    });
    return json(400, { error: 'Payment not completed' });
  }

  await markPaymentOrderStatus(razorpayOrderId, 'paid');
  // amount_paid is Razorpay's own figure, so the recorded gift is what
  // actually cleared rather than what the client asked for.
  await query(
    `update donations set status = 'paid', amount = :amount
     where razorpay_order_id = :orderId and user_id = :userId`,
    { amount: Number(order.amount_paid ?? order.amount) / 100, orderId: razorpayOrderId, userId }
  );
  return json(200, { ok: true });
}

// Public-facing, and deliberately thin: the running total, and — when a
// mod has published it — who gave. Never who gave how much: individual
// amounts are not in this response at all rather than merely hidden by
// the page that renders it, so there is nothing to read out of the
// network tab either.
//
// This route is registered on API Gateway without the JWT authorizer so
// a signed-out visitor can see the total. That also means no claims
// reach it even when a caller *is* signed in, which is why there is a
// separate, authenticated getDonationAdmin below rather than a `mod`
// branch in here — on this route nobody is ever identifiable.
async function listDonations() {
  const settings = await getDonationSettings();
  const total = await queryOne(
    `select coalesce(sum(amount), 0)::numeric as total, count(*)::int as cnt
     from donations where status = 'paid'`
  );

  let donors = [];
  if (settings.donorsPublic) {
    donors = await listPaidDonors();
  }

  return json(200, {
    // What the page shows. A mod's stated figure wins over the sum of
    // this table, because gifts also arrive outside it.
    totalRaised: settings.totalOverride ?? Number(total?.total ?? 0),
    donationCount: total?.cnt ?? 0,
    donors,
    donorsVisible: settings.donorsPublic,
  });
}

// The mod's view of the same page: the settings behind it, the figure
// the table actually adds up to, and the donor list even while it is
// private. Authenticated, so unlike listDonations it knows who is
// asking.
async function getDonationAdmin(userId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const settings = await getDonationSettings();
  const total = await queryOne(
    `select coalesce(sum(amount), 0)::numeric as total from donations where status = 'paid'`
  );
  return json(200, {
    ...settings,
    actualTotal: Number(total?.total ?? 0),
    donors: await listPaidDonors(),
  });
}

async function listPaidDonors() {
  const { rows } = await query(
    `select donor_name, created_at from donations
     where status = 'paid' order by created_at desc limit 200`
  );
  return rows.map((r) => ({ name: r.donor_name, at: r.created_at }));
}

async function getDonationSettings() {
  const row = await queryOne(
    'select total_override, donors_public from donation_settings where id = true'
  );
  return {
    totalOverride: row?.total_override == null ? null : Number(row.total_override),
    donorsPublic: !!row?.donors_public,
  };
}

// Mod-only. Both fields are optional so either control can be used on
// its own; sending `totalOverride: null` is how a mod goes back to
// showing whatever the donations table actually adds up to.
async function updateDonationSettings(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const patch = {};
  if ('totalOverride' in body) {
    if (body.totalOverride === null || body.totalOverride === '') {
      patch.total_override = null;
    } else {
      const value = Number(body.totalOverride);
      if (!Number.isFinite(value) || value < 0) return json(400, { error: 'Enter a valid amount' });
      patch.total_override = value;
    }
  }
  if ('donorsPublic' in body) patch.donors_public = !!body.donorsPublic;
  if (Object.keys(patch).length === 0) return json(400, { error: 'Nothing to update' });

  const sets = Object.keys(patch).map((col) => `${col} = :${col}`);
  await query(
    `update donation_settings
     set ${sets.join(', ')}, updated_at = now(), updated_by = :userId
     where id = true`,
    { ...patch, userId }
  );
  return json(200, { ...(await getDonationSettings()) });
}

// ---- services ---------------------------------------------------------
// A mod-created offering (class, consultation, etc.) shown under Services
// on Home. Unlike books/videos there's no free tier — every service has a
// cost, only *when* it's paid differs (see the services table comment in
// schema.sql). Cover-only upload, so this mirrors listBooks/presignBookUpload
// /uploadBook/updateBook/deleteBook/createBookOrder/verifyBookPurchase
// almost exactly, minus the file/open step.

async function listServices(userId) {
  const { rows } = await query(
    `select s.id, s.title, s.description, s.service_type, s.button_type, s.action_url, s.cover_key, s.created_at, s.created_by,
            count(sr.user_id) as registration_count,
            bool_or(sr.user_id = :userId) as is_registered
     from services s
     left join service_registrations sr on sr.service_id = s.id
     group by s.id
     order by s.service_type asc, s.position asc
     limit 200`,
    // Reachable without a verified token now (see /public/services below),
    // so a real :userId isn't always available — ANON_USER_ID matches no
    // real row, same convention listBooks/listVideos already use.
    { userId: userId ?? ANON_USER_ID }
  );
  const services = await Promise.all(rows.map(async (r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    serviceType: r.service_type,
    buttonType: r.button_type,
    actionUrl: r.action_url,
    coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: r.cover_key }), { expiresIn: 3600 }),
    createdAt: r.created_at,
    createdBy: r.created_by,
    registrationCount: Number(r.registration_count) || 0,
    isRegistered: !!r.is_registered,
  })));
  return json(200, { services });
}

async function presignServiceUpload(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  if (!BOOKS_BUCKET) throw new Error('BOOKS_BUCKET is not configured');

  const contentType = body.mimeType || 'image/jpeg';
  const ext = contentType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
  const key = `service-covers/${userId}-${Date.now()}.${ext}`;
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket: BOOKS_BUCKET, Key: key, ContentType: contentType }),
    { expiresIn: 300 }
  );
  return json(200, { key, uploadUrl });
}

const SERVICE_TYPES = ['live', 'available', 'unavailable'];
const SERVICE_BUTTON_TYPES = ['request', 'register', 'join_group'];

// Shared by createService/updateService — pulls and validates the fields
// common to both, leaving the caller to insert/update with them.
function parseServiceFields(body) {
  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const serviceType = String(body.serviceType || '').trim();
  const buttonType = String(body.buttonType || '').trim();
  const actionUrl = String(body.actionUrl || '').trim();

  if (!title) return { error: 'Title is required' };
  if (!SERVICE_TYPES.includes(serviceType)) return { error: 'Invalid service type' };
  if (!SERVICE_BUTTON_TYPES.includes(buttonType)) return { error: 'Invalid button type' };
  if (buttonType !== 'request' && !actionUrl) {
    return { error: buttonType === 'register' ? 'A Google Form link is required' : 'A WhatsApp group invite link is required' };
  }

  return { title, description, serviceType, buttonType, actionUrl: buttonType === 'request' ? null : actionUrl };
}

// Appends to the end of a section's display order — used both for a newly
// created service and for one a mod moves into a different section via Edit
// (its old position has no meaning in the new section).
async function nextServicePosition(serviceType) {
  const row = await queryOne(
    'select coalesce(max(position), -1) + 1 as next_position from services where service_type = :serviceType',
    { serviceType }
  );
  return row.next_position;
}

async function createService(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const fields = parseServiceFields(body);
  if (fields.error) return json(400, { error: fields.error });
  const coverKey = String(body.coverKey || '').trim();
  if (!coverKey) return json(400, { error: 'A cover image is required' });

  const position = await nextServicePosition(fields.serviceType);
  const row = await queryOne(
    `insert into services (title, description, service_type, button_type, action_url, cover_key, created_by, position)
     values (:title, :description, :serviceType, :buttonType, :actionUrl, :coverKey, :userId, :position)
     returning id, title, description, service_type, button_type, action_url, cover_key, created_at, created_by`,
    { ...fields, description: fields.description || null, coverKey, userId, position }
  );
  return json(201, {
    service: {
      id: row.id,
      title: row.title,
      description: row.description,
      serviceType: row.service_type,
      buttonType: row.button_type,
      actionUrl: row.action_url,
      coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: row.cover_key }), { expiresIn: 3600 }),
      createdAt: row.created_at,
      createdBy: row.created_by,
      registrationCount: 0,
      isRegistered: false,
    },
  });
}

// Edits a service's metadata (title/description/serviceType/buttonType/
// actionUrl/cover) — same "full replace, cover optional" shape as updateBook.
async function updateService(userId, serviceId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const existing = await queryOne('select cover_key, service_type, position from services where id = :id', { id: serviceId });
  if (!existing) return json(404, { error: 'Service not found' });

  const fields = parseServiceFields(body);
  if (fields.error) return json(400, { error: fields.error });
  const coverKey = String(body.coverKey || existing.cover_key).trim();
  // Moving a service into a different section puts it at the end of that
  // section's order — its old position was only meaningful among its old
  // section-mates.
  const position = fields.serviceType === existing.service_type ? existing.position : await nextServicePosition(fields.serviceType);

  const row = await queryOne(
    `update services set title = :title, description = :description, service_type = :serviceType,
       button_type = :buttonType, action_url = :actionUrl, cover_key = :coverKey, position = :position
     where id = :id
     returning id, title, description, service_type, button_type, action_url, cover_key, created_at, created_by`,
    { ...fields, description: fields.description || null, coverKey, position, id: serviceId }
  );

  if (coverKey !== existing.cover_key) {
    s3.send(new DeleteObjectCommand({ Bucket: BOOKS_BUCKET, Key: existing.cover_key })).catch((err) => {
      console.error('updateService: failed to delete old cover', err);
    });
  }

  return json(200, {
    service: {
      id: row.id,
      title: row.title,
      description: row.description,
      serviceType: row.service_type,
      buttonType: row.button_type,
      actionUrl: row.action_url,
      coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: row.cover_key }), { expiresIn: 3600 }),
      createdAt: row.created_at,
      createdBy: row.created_by,
    },
  });
}

async function deleteService(userId, serviceId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const service = await queryOne('select cover_key from services where id = :id', { id: serviceId });
  if (!service) return json(404, { error: 'Service not found' });

  await query('delete from services where id = :id', { id: serviceId });

  await s3.send(new DeleteObjectCommand({ Bucket: BOOKS_BUCKET, Key: service.cover_key })).catch((err) => {
    console.error('deleteService: failed to delete S3 object', service.cover_key, err);
  });
  return json(200, { ok: true });
}

// Persists a mod's drag-to-reorder of one section ("arrange mode" in
// ServiceArrangeDialog) — orderedIds is every service currently in
// serviceType, top to bottom. Rejected unless it's an exact match for that
// section's existing ids, so a stale/concurrent edit can't silently drop or
// duplicate a service's position.
async function reorderServices(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const serviceType = String(body.serviceType || '').trim();
  if (!SERVICE_TYPES.includes(serviceType)) return json(400, { error: 'Invalid service type' });

  const orderedIds = Array.isArray(body.orderedIds) ? body.orderedIds.map(String) : [];
  if (orderedIds.length === 0) return json(400, { error: 'orderedIds is required' });

  const { rows } = await query('select id from services where service_type = :serviceType', { serviceType });
  const existingIds = new Set(rows.map((r) => r.id));
  const isExactMatch = orderedIds.length === existingIds.size && orderedIds.every((id) => existingIds.has(id));
  if (!isExactMatch) return json(409, { error: 'This section changed — reopen Arrange and try again.' });

  await Promise.all(
    orderedIds.map((id, index) => query('update services set position = :position where id = :id', { position: index, id }))
  );

  return json(200, { ok: true });
}

// The in-app path for button_type 'request' — records that this user tapped
// Request Service. 'register'/'join_group' services never call this; the
// client just opens their action_url directly (a Google Form / WhatsApp
// invite link), nothing to track server-side for those.
async function registerForService(userId, serviceId) {
  const service = await queryOne('select button_type from services where id = :id', { id: serviceId });
  if (!service) return json(404, { error: 'Service not found' });
  if (service.button_type !== 'request') return json(400, { error: 'This service is not requestable' });

  await query(
    `insert into service_registrations (service_id, user_id) values (:serviceId, :userId)
     on conflict (service_id, user_id) do nothing`,
    { serviceId, userId }
  );
  return json(200, { ok: true });
}

// Lets anyone abort a request they made — tapping "Requested" again.
async function unregisterFromService(userId, serviceId) {
  await query('delete from service_registrations where service_id = :serviceId and user_id = :userId', { serviceId, userId });
  return json(200, { ok: true });
}

// Mod-only: who has requested a service, newest first, with enough of each
// requester's profile to render Avatar + name (mirrors listAdminUsers'
// shape, scoped to one service's requesters instead of every user).
async function listServiceRegistrations(userId, serviceId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const { rows } = await query(
    `select p.id, p.full_name, p.pfp_number, p.pfp_key, sr.created_at
     from service_registrations sr
     join profiles p on p.id = sr.user_id
     where sr.service_id = :serviceId
     order by sr.created_at desc`,
    { serviceId }
  );
  const registrations = await Promise.all(rows.map(async (r) => ({
    id: r.id,
    fullName: r.full_name,
    pfpNumber: r.pfp_number,
    pfpUrl: r.pfp_key
      ? await getSignedUrl(s3, new GetObjectCommand({ Bucket: GALLERY_BUCKET, Key: r.pfp_key }), { expiresIn: 3600 })
      : null,
    registeredAt: r.created_at,
  })));
  return json(200, { registrations });
}

// ---- events ------------------------------------------------------------
// A mod-created time-boxed call to action with a mod-defined dynamic form.
// Cover-only upload (like services), plus a JSONB field schema and a
// one-submission-per-user child table — see events/event_submissions in
// aws/migrations/2026-12-20-events.sql for the shape and the reasoning.

const EVENT_FIELD_TYPES = ['text', 'number', 'email', 'paragraph', 'school'];
const EVENT_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EVENT_TYPES = ['custom', 'quiz', 'survey', 'competition', 'project_display'];
const COMPETITION_TYPES = ['essay', 'photography', 'drawing'];
// Mirrors constants/roles.js's ROLES keys — Run Event's role audience
// targets profiles.role directly, never profiles.occupation (the existing
// notification broadcast's target_occupation is a different, unrelated
// column — do not conflate them).
const EVENT_RUN_ROLE_KEYS = ['member', 'team_member', 'mod', 'teacher', 'student', 'cap_tutor', 'special'];

// The RDS Data API sometimes hands back a jsonb column's value as an
// already-parsed object/array and sometimes as its raw JSON string
// (depends on the query shape) — same quirk already worked around for
// school_aliases (see the `aliases` mapping elsewhere in this file). Every
// read of events.fields / event_submissions.answers goes through this.
function parseJsonColumn(value, fallback) {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return value ?? fallback;
}

// Validates and normalizes the mod-authored field schema from the request
// body. Trusts client-supplied field ids (this is mod-authored content
// behind isAdmin, not arbitrary user input) but defensively regenerates any
// missing/duplicate id with crypto.randomUUID() so every stored field
// always has one — event_submissions.answers is keyed by these ids, so
// they must never collide or be empty.
function parseEventFieldsSchema(rawFields) {
  if (!Array.isArray(rawFields) || rawFields.length === 0) {
    return { error: 'Add at least one form field.' };
  }
  const seenIds = new Set();
  const fields = [];
  for (const raw of rawFields) {
    const label = String(raw?.label || '').trim();
    const type = String(raw?.type || '').trim();
    if (!label) return { error: 'Every field needs a label.' };
    if (!EVENT_FIELD_TYPES.includes(type)) return { error: 'Invalid field type.' };
    let id = String(raw?.id || '').trim();
    if (!id || seenIds.has(id)) id = crypto.randomUUID();
    seenIds.add(id);
    fields.push({ id, label, type });
  }
  return { fields };
}

// Same trust model as parseEventFieldsSchema: mod-authored content behind
// isAdmin, client ids trusted, missing/duplicate ids regenerated with
// crypto.randomUUID(). Every question needs a stable id since submissions
// reference questions by id, exactly like event_submissions.answers
// already references custom fields by id.
function parseQuizConfig(rawConfig) {
  const rawQuestions = rawConfig?.questions;
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    return { error: 'Add at least one question.' };
  }
  const seenIds = new Set();
  const questions = [];
  for (const raw of rawQuestions) {
    const text = String(raw?.text || '').trim();
    if (!text) return { error: 'Every question needs text.' };
    const timeLimitSeconds = Number(raw?.timeLimitSeconds);
    if (!Number.isFinite(timeLimitSeconds) || timeLimitSeconds <= 0) {
      return { error: `"${text}" needs a positive time limit.` };
    }
    const kind = String(raw?.kind || '').trim();
    if (!['choice', 'blank'].includes(kind)) return { error: 'Invalid question kind.' };

    let id = String(raw?.id || '').trim();
    if (!id || seenIds.has(id)) id = crypto.randomUUID();
    seenIds.add(id);

    if (kind === 'blank') {
      const correctText = String(raw?.correctText || '').trim();
      if (!correctText) return { error: `"${text}" needs a correct answer.` };
      // Fill-in-the-blank answers are always a single word, same
      // constraint the bulk-paste DSL (lib/quizBulkText.js) enforces
      // client-side — kept here too since grading does a substring
      // "contains" match (see gradeQuizSubmission below), which only
      // makes sense against one short keyword.
      if (/\s/.test(correctText)) return { error: `"${text}"'s answer must be one word, with no spaces.` };
      if (correctText.length > 15) return { error: `"${text}"'s answer must be 15 characters or fewer.` };
      questions.push({ id, text, timeLimitSeconds, kind, correctText });
      continue;
    }

    const rawOptions = Array.isArray(raw?.options) ? raw.options : [];
    if (rawOptions.length < 2) return { error: `"${text}" needs at least 2 options.` };
    const seenOptionIds = new Set();
    const options = rawOptions.map((rawOpt) => {
      const optText = String(rawOpt?.text || '').trim();
      let optId = String(rawOpt?.id || '').trim();
      if (!optId || seenOptionIds.has(optId)) optId = crypto.randomUUID();
      seenOptionIds.add(optId);
      return { id: optId, text: optText };
    });
    if (options.some((o) => !o.text)) return { error: `Every option in "${text}" needs text.` };
    const correctOptionId = String(raw?.correctOptionId || '').trim();
    if (!options.some((o) => o.id === correctOptionId)) {
      return { error: `"${text}" needs a correct option selected.` };
    }
    questions.push({ id, text, timeLimitSeconds, kind, options, correctOptionId });
  }
  return { questions };
}

// Same shape as parseQuizConfig minus grading: 'single'/'multi' need
// options, 'blank' doesn't. No correct answer anywhere — surveys are
// never graded.
function parseSurveyConfig(rawConfig) {
  const rawQuestions = rawConfig?.questions;
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    return { error: 'Add at least one question.' };
  }
  const seenIds = new Set();
  const questions = [];
  for (const raw of rawQuestions) {
    const text = String(raw?.text || '').trim();
    if (!text) return { error: 'Every question needs text.' };
    const kind = String(raw?.kind || '').trim();
    if (!['single', 'multi', 'blank'].includes(kind)) return { error: 'Invalid question kind.' };
    let id = String(raw?.id || '').trim();
    if (!id || seenIds.has(id)) id = crypto.randomUUID();
    seenIds.add(id);
    if (kind === 'blank') {
      questions.push({ id, text, kind });
      continue;
    }
    const rawOptions = Array.isArray(raw?.options) ? raw.options : [];
    if (rawOptions.length < 2) return { error: `"${text}" needs at least 2 options.` };
    const seenOptionIds = new Set();
    const options = rawOptions.map((rawOpt) => {
      const optText = String(rawOpt?.text || '').trim();
      let optId = String(rawOpt?.id || '').trim();
      if (!optId || seenOptionIds.has(optId)) optId = crypto.randomUUID();
      seenOptionIds.add(optId);
      return { id: optId, text: optText };
    });
    if (options.some((o) => !o.text)) return { error: `Every option in "${text}" needs text.` };
    questions.push({ id, text, kind, options });
  }
  return { questions };
}

function parseCompetitionConfig(rawConfig) {
  const competitionType = String(rawConfig?.competitionType || '').trim();
  if (!COMPETITION_TYPES.includes(competitionType)) return { error: 'Choose a competition type.' };
  return { competitionType };
}

// Dispatches to the right config parser for body.type, defaulting to
// 'custom' (which keeps using events.fields, not events.config). Called
// once from parseEventFields so createEvent/updateEvent share exactly one
// validation path, same as before this change.
function parseEventTypeAndConfig(body) {
  const type = EVENT_TYPES.includes(body.type) ? body.type : 'custom';

  if (type === 'quiz') {
    const p = parseQuizConfig(body.config);
    if (p.error) return { error: p.error };
    // showResults: whether a participant sees their own score right
    // after submitting (handled in submitEventForm). Independent of the
    // leaderboard — even with this off, a mod publishing the leaderboard
    // still reveals everyone's score through that, just not immediately.
    return { type, config: { questions: p.questions, showResults: !!body.config?.showResults }, fields: [] };
  }
  if (type === 'survey') {
    const p = parseSurveyConfig(body.config);
    if (p.error) return { error: p.error };
    return { type, config: { questions: p.questions }, fields: [] };
  }
  if (type === 'competition') {
    const p = parseCompetitionConfig(body.config);
    if (p.error) return { error: p.error };
    return { type, config: { competitionType: p.competitionType }, fields: [] };
  }
  if (type === 'project_display') return { type, config: {}, fields: [] };

  const schema = parseEventFieldsSchema(body.fields);
  if (schema.error) return { error: schema.error };
  return { type, config: {}, fields: schema.fields };
}

// Shared by createEvent/updateEvent — pulls and validates the fields
// common to both, leaving the caller to insert/update with them.
function parseEventFields(body) {
  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const deadline = String(body.deadline || '').trim();
  const buttonLabel = String(body.buttonLabel || '').trim() || 'Participate';

  if (!title) return { error: 'Title is required' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return { error: 'A valid deadline date is required' };

  const typeAndConfig = parseEventTypeAndConfig(body);
  if (typeAndConfig.error) return { error: typeAndConfig.error };

  return { title, description, deadline, buttonLabel, ...typeAndConfig };
}

// Checks each submitted answer against the event's field schema: every
// field is required, number fields must parse as numeric, email fields
// must pass a basic shape check. Returns {answers} keyed exactly like
// event_submissions.answers on success.
function validateEventAnswers(fields, rawAnswers) {
  const answers = rawAnswers && typeof rawAnswers === 'object' ? rawAnswers : {};
  const cleaned = {};
  for (const field of fields) {
    const value = String(answers[field.id] ?? '').trim();
    if (!value) return { error: `Please answer "${field.label}".` };
    if (field.type === 'number' && !Number.isFinite(Number(value))) {
      return { error: `"${field.label}" must be a number.` };
    }
    if (field.type === 'email' && !EVENT_EMAIL_RE.test(value)) {
      return { error: `"${field.label}" must be a valid email address.` };
    }
    cleaned[field.id] = value;
  }
  return { answers: cleaned };
}

// Auto-grades a quiz submission against its question list. Unanswered
// questions (timer ran out with nothing entered) just count as wrong —
// there's no validation error path here, unlike validateEventAnswers,
// because the quiz's own auto-advance already decided the answer is
// final by the time this runs.
function gradeQuizSubmission(questions, rawAnswers) {
  const answers = rawAnswers && typeof rawAnswers === 'object' ? rawAnswers : {};
  let score = 0;
  const cleaned = {};
  for (const q of questions) {
    const given = answers[q.id];
    cleaned[q.id] = given === undefined || given === null ? null : String(given);
    if (q.kind === 'choice') {
      if (given && String(given) === q.correctOptionId) score += 1;
    } else {
      // Lenient on purpose: "venus is the hottest planet" must still
      // count as correct for a blank answer of "venus", not just an
      // exact match — a plain case-insensitive substring check against
      // the whole typed answer.
      const givenText = String(given ?? '').trim().toLowerCase();
      const correctText = String(q.correctText ?? '').trim().toLowerCase();
      if (givenText && correctText && givenText.includes(correctText)) score += 1;
    }
  }
  return { answers: cleaned, score, maxScore: questions.length };
}

// Every survey question is required, same "every field is required"
// convention validateEventAnswers already uses for custom forms. No
// correct answer anywhere — surveys are never graded.
function validateSurveyAnswers(questions, rawAnswers) {
  const answers = rawAnswers && typeof rawAnswers === 'object' ? rawAnswers : {};
  const cleaned = {};
  for (const q of questions) {
    const value = answers[q.id];
    if (q.kind === 'multi') {
      const selected = Array.isArray(value) ? value.map(String) : [];
      if (selected.length === 0) return { error: `Please answer "${q.text}".` };
      const validIds = new Set(q.options.map((o) => o.id));
      if (!selected.every((id) => validIds.has(id))) return { error: `Invalid answer for "${q.text}".` };
      cleaned[q.id] = selected;
    } else if (q.kind === 'single') {
      const selected = String(value ?? '').trim();
      if (!selected || !q.options.some((o) => o.id === selected)) return { error: `Please answer "${q.text}".` };
      cleaned[q.id] = selected;
    } else {
      const text = String(value ?? '').trim();
      if (!text) return { error: `Please answer "${q.text}".` };
      cleaned[q.id] = text;
    }
  }
  return { answers: cleaned };
}

function validateCompetitionAnswers(competitionType, rawAnswers) {
  const answers = rawAnswers && typeof rawAnswers === 'object' ? rawAnswers : {};
  if (competitionType === 'essay') {
    const text = String(answers.text || '').trim();
    return text ? { answers: { text } } : { error: 'Please write your essay entry.' };
  }
  const photoKey = String(answers.photoKey || '').trim();
  return photoKey ? { answers: { photoKey } } : { error: 'Please upload your entry photo.' };
}

// Fixed schema — not mod-customizable, so this validates a hardcoded
// field list rather than reading event.fields/event.config.
function validateProjectDisplayAnswers(rawAnswers) {
  const answers = rawAnswers && typeof rawAnswers === 'object' ? rawAnswers : {};
  const required = ['projectName', 'description', 'fullName', 'className', 'section', 'school', 'schoolAddress'];
  const cleaned = {};
  for (const key of required) {
    const value = String(answers[key] || '').trim();
    if (!value) return { error: `Please fill in "${key}".` };
    cleaned[key] = value;
  }
  const photoKeys = Array.isArray(answers.photoKeys) ? answers.photoKeys.map(String).filter(Boolean) : [];
  if (photoKeys.length < 4) return { error: 'Please upload at least 4 photos.' };
  cleaned.photoKeys = photoKeys;
  return { answers: cleaned };
}

// A quiz's correctOptionId/correctText must never reach a non-mod viewer
// — that's the "no teaching" requirement extending past submission. This
// is the one redaction point: every other type's config has nothing
// secret in it, so it's returned as-is.
function publicQuizConfig(config) {
  const questions = Array.isArray(config.questions) ? config.questions : [];
  return {
    questions: questions.map((q) => ({
      id: q.id,
      text: q.text,
      timeLimitSeconds: q.timeLimitSeconds,
      kind: q.kind,
      options: q.kind === 'choice' ? (q.options || []).map((o) => ({ id: o.id, text: o.text })) : undefined,
    })),
    // Not sensitive like correctOptionId/correctText — needed client-side
    // so EventDetailDialog can decide whether to show the "See My
    // Results" button at all, for a user reopening an event they already
    // submitted (not just right after submitting it).
    showResults: !!config.showResults,
  };
}

async function listEvents(userId) {
  // Reachable without a verified token now (see /public/events below), so
  // a real userId isn't always available — ANON_USER_ID matches no real
  // row/profile, same convention listBooks/listVideos already use.
  const uid = userId ?? ANON_USER_ID;
  const admin = await isAdmin(uid);
  const { rows } = await query(
    `select e.id, e.title, e.description, e.cover_key, e.deadline, e.button_label, e.fields,
            e.type, e.config, e.leaderboard_published,
            e.created_at, e.created_by,
            (e.deadline < current_date) as is_closed,
            count(es.id) as submission_count,
            bool_or(es.user_id = :userId) as has_submitted
     from events e
     left join event_submissions es on es.event_id = e.id
     group by e.id
     order by e.created_at desc
     limit 200`,
    { userId: uid }
  );
  const events = await Promise.all(rows.map(async (r) => {
    const config = parseJsonColumn(r.config, {});
    return {
      id: r.id,
      title: r.title,
      description: r.description,
      coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: r.cover_key }), { expiresIn: 3600 }),
      deadline: r.deadline,
      buttonLabel: r.button_label,
      type: r.type,
      fields: parseJsonColumn(r.fields, []),
      config: r.type === 'quiz' && !admin ? publicQuizConfig(config) : config,
      leaderboardPublished: !!r.leaderboard_published,
      createdAt: r.created_at,
      createdBy: r.created_by,
      isClosed: !!r.is_closed,
      hasSubmitted: !!r.has_submitted,
      submissionCount: Number(r.submission_count) || 0,
    };
  }));
  return json(200, { events });
}

async function presignEventUpload(userId, body) {
  if (!BOOKS_BUCKET) throw new Error('BOOKS_BUCKET is not configured');
  const purpose = body.purpose === 'submission' ? 'submission' : 'cover';
  if (purpose === 'cover' && !(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  // 'submission' uploads (a competition entry photo, a project-display
  // photo) are requested by the end user submitting the form, not a mod
  // — gating this on isAdmin would block every non-mod submission. Being
  // signed in at all (already guaranteed by the time any handler runs) is
  // enough; submitEventForm is what actually validates the submission.

  const contentType = body.mimeType || 'image/jpeg';
  const ext = contentType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
  // crypto.randomUUID() added to the key (the old cover-only key had none)
  // because project-display submissions upload >=4 photos back-to-back —
  // `${userId}-${Date.now()}` alone could collide across those uploads.
  const key = `${purpose === 'submission' ? 'event-submissions' : 'event-covers'}/${userId}-${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket: BOOKS_BUCKET, Key: key, ContentType: contentType }),
    { expiresIn: 300 }
  );
  return json(200, { key, uploadUrl });
}

async function createEvent(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const parsed = parseEventFields(body);
  if (parsed.error) return json(400, { error: parsed.error });
  const coverKey = String(body.coverKey || '').trim();
  if (!coverKey) return json(400, { error: 'A cover image is required' });

  const row = await queryOne(
    `insert into events (title, description, cover_key, deadline, button_label, type, fields, config, created_by)
     values (:title, :description, :coverKey, :deadline, :buttonLabel, :type, :fields::jsonb, :config::jsonb, :userId)
     returning id, title, description, cover_key, deadline, button_label, type, fields, config, created_at, created_by`,
    {
      ...parsed,
      description: parsed.description || null,
      coverKey,
      fields: JSON.stringify(parsed.fields),
      config: JSON.stringify(parsed.config),
      userId,
    }
  );
  return json(201, {
    event: {
      id: row.id,
      title: row.title,
      description: row.description,
      coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: row.cover_key }), { expiresIn: 3600 }),
      deadline: row.deadline,
      buttonLabel: row.button_label,
      type: row.type,
      fields: parseJsonColumn(row.fields, []),
      config: parseJsonColumn(row.config, {}),
      createdAt: row.created_at,
      createdBy: row.created_by,
      isClosed: false,
      hasSubmitted: false,
      submissionCount: 0,
    },
  });
}

async function updateEvent(userId, eventId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const existing = await queryOne('select cover_key from events where id = :id', { id: eventId });
  if (!existing) return json(404, { error: 'Event not found' });

  const parsed = parseEventFields(body);
  if (parsed.error) return json(400, { error: parsed.error });
  const coverKey = String(body.coverKey || existing.cover_key).trim();

  const row = await queryOne(
    `update events set title = :title, description = :description, deadline = :deadline,
       button_label = :buttonLabel, type = :type, fields = :fields::jsonb, config = :config::jsonb,
       cover_key = :coverKey
     where id = :id
     returning id, title, description, cover_key, deadline, button_label, type, fields, config, created_at, created_by`,
    {
      ...parsed,
      description: parsed.description || null,
      fields: JSON.stringify(parsed.fields),
      config: JSON.stringify(parsed.config),
      coverKey,
      id: eventId,
    }
  );

  if (coverKey !== existing.cover_key) {
    s3.send(new DeleteObjectCommand({ Bucket: BOOKS_BUCKET, Key: existing.cover_key })).catch((err) => {
      console.error('updateEvent: failed to delete old cover', err);
    });
  }

  return json(200, {
    event: {
      id: row.id,
      title: row.title,
      description: row.description,
      coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: row.cover_key }), { expiresIn: 3600 }),
      deadline: row.deadline,
      buttonLabel: row.button_label,
      type: row.type,
      fields: parseJsonColumn(row.fields, []),
      config: parseJsonColumn(row.config, {}),
      createdAt: row.created_at,
      createdBy: row.created_by,
    },
  });
}

async function deleteEvent(userId, eventId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const event = await queryOne('select cover_key from events where id = :id', { id: eventId });
  if (!event) return json(404, { error: 'Event not found' });

  await query('delete from events where id = :id', { id: eventId });

  await s3.send(new DeleteObjectCommand({ Bucket: BOOKS_BUCKET, Key: event.cover_key })).catch((err) => {
    console.error('deleteEvent: failed to delete S3 object', event.cover_key, err);
  });
  return json(200, { ok: true });
}

// Submits the end-user's answers to an event's form. Rejected if the
// deadline has passed (checked against the database's own clock, not the
// client's) or if this user has already submitted — the unique constraint
// on event_submissions(event_id, user_id) is the actual enforcement; the
// pre-check below just gives a clean error message instead of a raw
// constraint-violation.
async function submitEventForm(userId, eventId, body) {
  const event = await queryOne(
    'select type, config, fields, (deadline < current_date) as is_closed from events where id = :id',
    { id: eventId }
  );
  if (!event) return json(404, { error: 'Event not found' });
  if (event.is_closed) return json(400, { error: 'The deadline for this event has passed.' });

  const existing = await queryOne(
    'select 1 as x from event_submissions where event_id = :eventId and user_id = :userId',
    { eventId, userId }
  );
  if (existing) return json(409, { error: 'You have already submitted this form.' });

  const config = parseJsonColumn(event.config, {});
  let answers;
  let score = null;
  let maxScore = null;
  let revealScore = false;

  if (event.type === 'quiz') {
    const graded = gradeQuizSubmission(config.questions || [], body.answers);
    answers = graded.answers;
    score = graded.score;
    maxScore = graded.maxScore;
    revealScore = !!config.showResults;
  } else if (event.type === 'survey') {
    const validated = validateSurveyAnswers(config.questions || [], body.answers);
    if (validated.error) return json(400, { error: validated.error });
    answers = validated.answers;
  } else if (event.type === 'competition') {
    const validated = validateCompetitionAnswers(config.competitionType, body.answers);
    if (validated.error) return json(400, { error: validated.error });
    answers = validated.answers;
  } else if (event.type === 'project_display') {
    const validated = validateProjectDisplayAnswers(body.answers);
    if (validated.error) return json(400, { error: validated.error });
    answers = validated.answers;
  } else {
    const validated = validateEventAnswers(parseJsonColumn(event.fields, []), body.answers);
    if (validated.error) return json(400, { error: validated.error });
    answers = validated.answers;
  }

  await query(
    `insert into event_submissions (event_id, user_id, answers, score, max_score)
     values (:eventId, :userId, :answers::jsonb, :score, :maxScore)
     on conflict (event_id, user_id) do nothing`,
    { eventId, userId, answers: JSON.stringify(answers), score, maxScore }
  );
  // Quiz: score/correctness only ever reach this response if the mod
  // turned "Show Results" on for this event (config.showResults) — the
  // default stays "no teaching, even after submission," same as before;
  // a mod can still reveal everyone's score later via the leaderboard
  // regardless of this setting.
  return json(200, revealScore ? { ok: true, score, maxScore } : { ok: true });
}

async function signSubmissionImageKeys(type, answers) {
  if (type === 'competition' && answers.photoKey) {
    return {
      ...answers,
      photoUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: answers.photoKey }), { expiresIn: 3600 }),
    };
  }
  if (type === 'project_display' && Array.isArray(answers.photoKeys)) {
    const photoUrls = await Promise.all(
      answers.photoKeys.map((key) =>
        getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: key }), { expiresIn: 3600 })
      )
    );
    return { ...answers, photoUrls };
  }
  return answers;
}

// Mod-only for every type except project_display, where cap_tutor-role
// users must also be able to open the submissions list — creating/
// editing/deleting project_display events themselves stays mod-only,
// this exception is scoped to viewing submissions alone. Every submission
// has enough of each submitter's profile to render Avatar + name (mirrors
// listServiceRegistrations' join against profiles), plus their raw
// answers object (image keys resolved to signed URLs) and quiz
// score/maxScore — the client labels each answer using the event's
// current `fields`/`config` it already has, not a second round trip.
async function listEventSubmissions(userId, eventId) {
  const event = await queryOne('select type, config, fields from events where id = :id', { id: eventId });
  if (!event) return json(404, { error: 'Event not found' });

  const admin = await isAdmin(userId);
  if (!admin) {
    if (event.type !== 'project_display') return json(403, { error: 'Forbidden' });
    const viewer = await queryOne('select role from profiles where id = :id', { id: userId });
    if (String(viewer?.role).toLowerCase() !== 'cap_tutor') return json(403, { error: 'Forbidden' });
  }

  const { rows } = await query(
    `select p.id, p.full_name, p.pfp_number, p.pfp_key, es.answers, es.score, es.max_score, es.created_at
     from event_submissions es
     join profiles p on p.id = es.user_id
     where es.event_id = :eventId
     order by es.created_at desc`,
    { eventId }
  );
  const submissions = await Promise.all(rows.map(async (r) => ({
    id: r.id,
    fullName: r.full_name,
    pfpNumber: r.pfp_number,
    pfpUrl: r.pfp_key
      ? await getSignedUrl(s3, new GetObjectCommand({ Bucket: GALLERY_BUCKET, Key: r.pfp_key }), { expiresIn: 3600 })
      : null,
    answers: await signSubmissionImageKeys(event.type, parseJsonColumn(r.answers, {})),
    score: r.score,
    maxScore: r.max_score,
    submittedAt: r.created_at,
  })));
  return json(200, { submissions, config: parseJsonColumn(event.config, {}) });
}

// Mod-only: for every single/multi question, how many respondents picked
// each option (bar-chart-ready counts, rendered client-side via the same
// plain-Views pattern as components/ScreenTimeDialog.js's WeeklyGraph);
// for every blank question, the raw list of free-text answers — there's
// nothing to count for free text. Always scoped to one event.
async function getEventSurveyResults(userId, eventId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const event = await queryOne('select type, config from events where id = :id', { id: eventId });
  if (!event) return json(404, { error: 'Event not found' });
  if (event.type !== 'survey') return json(400, { error: 'This event is not a survey.' });

  const config = parseJsonColumn(event.config, {});
  const questions = config.questions || [];
  const { rows } = await query('select answers from event_submissions where event_id = :eventId', { eventId });
  const allAnswers = rows.map((r) => parseJsonColumn(r.answers, {}));

  const results = questions.map((q) => {
    if (q.kind === 'blank') {
      return {
        id: q.id,
        text: q.text,
        kind: q.kind,
        texts: allAnswers.map((a) => a[q.id]).filter((v) => typeof v === 'string' && v.trim()),
      };
    }
    const options = q.options.map((opt) => {
      const count = allAnswers.filter((a) => {
        const value = a[q.id];
        return q.kind === 'multi' ? Array.isArray(value) && value.includes(opt.id) : value === opt.id;
      }).length;
      return { id: opt.id, text: opt.text, count };
    });
    return { id: q.id, text: q.text, kind: q.kind, options };
  });

  return json(200, { results, respondentCount: allAnswers.length });
}

// A mod-authored direct-message broadcast, fanned out as one row per
// resolved recipient into the EXISTING notifications table. "Everyone" is
// the one exception: it reuses the table's original broadcast semantics
// (recipient_id is null, see aws/schema.sql's own comment on this table)
// as a single row, rather than fanning out one row per user — that keeps
// it indistinguishable from any other broadcast (so it doesn't flood the
// mod's own "Sent by You" list, which deliberately excludes broadcasts
// since they already show in the sender's own inbox) and avoids writing
// potentially thousands of rows for no behavioral difference. Role/
// participants-of targeting has no existing column to reuse, so those
// genuinely do need one row per resolved recipient.
async function runEvent(userId, eventId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const event = await queryOne('select id from events where id = :id', { id: eventId });
  if (!event) return json(404, { error: 'Event not found' });

  const message = String(body.message || '').trim();
  if (!message) return json(400, { error: 'Write a message first.' });
  const audience = String(body.audience || '').trim();

  if (audience === 'everyone') {
    await query('insert into notifications (sender_id, recipient_id, message) values (:sender, null, :message)', {
      sender: userId,
      message,
    });
    const countRow = await queryOne('select count(*) as c from users', {});
    return json(200, { notifiedCount: Number(countRow?.c) || 0 });
  }

  let recipientIds = [];
  if (audience === 'role') {
    const role = String(body.role || '').trim().toLowerCase();
    if (!EVENT_RUN_ROLE_KEYS.includes(role)) return json(400, { error: 'Invalid role.' });
    const { rows } = await query('select id from profiles where lower(role) = :role', { role });
    recipientIds = rows.map((r) => r.id);
  } else if (audience === 'participants_of') {
    const sourceEventId = String(body.sourceEventId || '').trim();
    const sourceEvent = await queryOne('select id from events where id = :id', { id: sourceEventId });
    if (!sourceEvent) return json(400, { error: 'Pick a valid event.' });
    const { rows } = await query('select user_id from event_submissions where event_id = :id', { id: sourceEventId });
    recipientIds = rows.map((r) => r.user_id);
  } else {
    return json(400, { error: 'Invalid audience.' });
  }

  for (const recipientId of recipientIds) {
    await query('insert into notifications (sender_id, recipient_id, message) values (:sender, :recipient, :message)', {
      sender: userId,
      recipient: recipientId,
      message,
    });
  }

  return json(200, { notifiedCount: recipientIds.length });
}

// Mod-only, quiz-only toggle: whether non-mod participants can fetch the
// leaderboard at all. Independent of the quiz's deadline — a mod can
// publish or unpublish any time, e.g. hide it again after noticing a
// mistake in a question.
async function setEventLeaderboardPublished(userId, eventId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const event = await queryOne('select type from events where id = :id', { id: eventId });
  if (!event) return json(404, { error: 'Event not found' });
  if (event.type !== 'quiz') return json(400, { error: 'Only quiz events have a leaderboard.' });

  const published = !!body.published;
  await query('update events set leaderboard_published = :published where id = :id', { published, id: eventId });
  return json(200, { leaderboardPublished: published });
}

// Ranked by score desc, then by who submitted first (standard
// leaderboard tie-break) — visible to any signed-in user once the mod
// has published it, or to a mod any time (so they can preview it before
// publishing).
async function getEventLeaderboard(userId, eventId) {
  const event = await queryOne('select type, leaderboard_published from events where id = :id', { id: eventId });
  if (!event) return json(404, { error: 'Event not found' });
  if (event.type !== 'quiz') return json(400, { error: 'Only quiz events have a leaderboard.' });

  const admin = await isAdmin(userId);
  if (!admin && !event.leaderboard_published) return json(403, { error: 'The leaderboard has not been published yet.' });

  const { rows } = await query(
    `select p.id, p.full_name, p.pfp_number, p.pfp_key, es.score, es.max_score
     from event_submissions es
     join profiles p on p.id = es.user_id
     where es.event_id = :eventId
     order by es.score desc nulls last, es.created_at asc`,
    { eventId }
  );
  const entries = await Promise.all(rows.map(async (r, index) => ({
    rank: index + 1,
    id: r.id,
    fullName: r.full_name,
    pfpNumber: r.pfp_number,
    pfpUrl: r.pfp_key
      ? await getSignedUrl(s3, new GetObjectCommand({ Bucket: GALLERY_BUCKET, Key: r.pfp_key }), { expiresIn: 3600 })
      : null,
    score: r.score,
    maxScore: r.max_score,
  })));
  return json(200, { entries, leaderboardPublished: !!event.leaderboard_published });
}

// A participant's own detailed breakdown — a "See My Results" button
// only ever shows up client-side when the mod has config.showResults on
// (same gate enforced here, not just trusted client-side), so this
// mirrors listEventSubmissions' per-question correctness view but scoped
// to the caller's own single submission, not mod-only. Admins can always
// preview it (e.g. testing their own quiz), same exception as the
// leaderboard.
async function getMyEventResult(userId, eventId) {
  const event = await queryOne('select type, config from events where id = :id', { id: eventId });
  if (!event) return json(404, { error: 'Event not found' });
  if (event.type !== 'quiz') return json(400, { error: 'Only quiz events have results.' });

  const config = parseJsonColumn(event.config, {});
  const admin = await isAdmin(userId);
  if (!admin && !config.showResults) return json(403, { error: 'Results have not been enabled for this event.' });

  const submission = await queryOne(
    'select answers, score, max_score from event_submissions where event_id = :eventId and user_id = :userId',
    { eventId, userId }
  );
  if (!submission) return json(404, { error: 'You have not submitted this quiz.' });

  return json(200, {
    score: submission.score,
    maxScore: submission.max_score,
    answers: parseJsonColumn(submission.answers, {}),
    questions: config.questions || [],
  });
}

function tokensFromAuthResult(result) {
  return {
    idToken: result.IdToken,
    accessToken: result.AccessToken,
    refreshToken: result.RefreshToken,
    expiresIn: result.ExpiresIn,
  };
}

async function uploadTutorIdPhoto(userId, base64, mimeType) {
  if (!TUTOR_ID_BUCKET) throw new Error('TUTOR_ID_BUCKET is not configured');
  const ext = mimeType?.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
  const key = `tutor-id-photos/${userId}-${Date.now()}.${ext}`;
  await s3.send(new PutObjectCommand({
    Bucket: TUTOR_ID_BUCKET,
    Key: key,
    Body: Buffer.from(base64, 'base64'),
    ContentType: mimeType || 'image/jpeg',
  }));
  return key;
}

async function uploadGalleryImage(userId, base64, mimeType) {
  if (!GALLERY_BUCKET) throw new Error('GALLERY_BUCKET is not configured');
  const ext = mimeType?.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
  const key = `gallery/${userId}-${Date.now()}.${ext}`;
  await s3.send(new PutObjectCommand({
    Bucket: GALLERY_BUCKET,
    Key: key,
    Body: Buffer.from(base64, 'base64'),
    ContentType: mimeType || 'image/jpeg',
  }));
  return key;
}

// The client has already cropped (square) and compressed the photo before
// this is called — see AccountPage's handleUploadPhoto — so this just
// stores it and points the profile at it. pfp_key and pfp_number are kept
// mutually exclusive: setting one always clears the other (see also
// patchProfile's pfpNumber branch below).
async function uploadProfilePhoto(userId, base64, mimeType) {
  if (!base64) return json(400, { error: 'A photo is required' });
  const existing = await queryOne('select pfp_key from profiles where id = :id', { id: userId });
  const key = await uploadGalleryImage(userId, base64, mimeType);
  await query('update profiles set pfp_key = :key, pfp_number = null where id = :id', { key, id: userId });

  if (existing?.pfp_key) {
    s3.send(new DeleteObjectCommand({ Bucket: GALLERY_BUCKET, Key: existing.pfp_key })).catch((err) => {
      console.error('uploadProfilePhoto: failed to delete old photo', err);
    });
  }
  return json(200, { ok: true });
}

// Public (no auth) — the sign-up form's school picker needs this before an
// account, let alone a session, exists. Matches name, area, OR any of the
// school's aliases (see school_aliases — a mod-managed "also known as"
// list), so typing any spelling a mod has registered still resolves to
// the one canonical school_id rather than missing it entirely. DISTINCT
// because a school can match through more than one joined alias row.
async function searchSchools(qs) {
  const search = (qs?.query || '').trim();
  if (!search) return json(200, { schools: [] });
  const { rows } = await query(
    `select distinct s.id, s.name, s.area, s.city
     from schools s
     left join school_aliases sa on sa.school_id = s.id
     where s.name ilike :q or s.area ilike :q or sa.alias ilike :q
     order by s.name asc limit 25`,
    { q: `%${search}%` }
  );
  return json(200, { schools: rows });
}

// Mod-only directory for Settings > Manage Schools — unlike searchSchools
// above this returns everything (or everything matching, up to a cap)
// rather than requiring a query, and includes each school's aliases so
// the management UI can show/edit them inline.
async function listAdminSchools(userId, qs) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const search = (qs?.query || '').trim();
  const params = {};
  let where = '';
  if (search) {
    where = 'where s.name ilike :q or s.area ilike :q or s.city ilike :q';
    params.q = `%${search}%`;
  }
  const { rows } = await query(
    `select s.id, s.name, s.area, s.city,
            coalesce(
              (select json_agg(json_build_object('id', sa.id, 'alias', sa.alias) order by sa.alias)
               from school_aliases sa where sa.school_id = s.id),
              '[]'
            ) as aliases
     from schools s
     ${where}
     order by s.name asc limit 300`,
    params
  );
  // The RDS Data API's formatRecordsAs:'JSON' mode returns a json/jsonb
  // column's value as a JSON-encoded string rather than a parsed value
  // (unlike every plain column, which comes back already typed) — needs
  // an explicit parse here or `aliases` reaches the client as text.
  const schools = rows.map((r) => ({
    ...r,
    aliases: typeof r.aliases === 'string' ? JSON.parse(r.aliases) : r.aliases ?? [],
  }));
  return json(200, { schools });
}

// Case-insensitively idempotent on (name, area): re-adding one that
// already exists just hands back the existing row instead of a near-
// duplicate with its own school_id (which school-targeted notifications
// would otherwise have to treat as a different school).
async function createSchoolAdmin(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const name = String(body.name || '').trim();
  const area = String(body.area || '').trim();
  const city = String(body.city || '').trim();
  if (!name) return json(400, { error: 'School name is required' });
  if (name.length > 200) return json(400, { error: 'School name is too long' });

  const existing = await queryOne(
    `select id, name, area, city from schools where lower(name) = lower(:name) and lower(coalesce(area, '')) = lower(:area)`,
    { name, area }
  );
  if (existing) return json(200, { school: existing });

  const created = await queryOne(
    `insert into schools (name, area, city, created_by) values (:name, :area, :city, :userId)
     returning id, name, area, city`,
    { name, area: area || null, city: city || null, userId }
  );
  return json(201, { school: created });
}

// Also pushes the edited name/area onto every profile already pointing at
// this school_id, so their denormalized school_name/school_area (kept for
// every existing display that reads those columns directly) don't go
// stale the moment a mod corrects a typo or moves the school.
async function updateSchoolAdmin(userId, schoolId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const name = String(body.name || '').trim();
  const area = String(body.area || '').trim();
  const city = String(body.city || '').trim();
  if (!name) return json(400, { error: 'School name is required' });
  if (name.length > 200) return json(400, { error: 'School name is too long' });

  const school = await queryOne('select id from schools where id = :id', { id: schoolId });
  if (!school) return json(404, { error: 'School not found' });

  const conflict = await queryOne(
    `select id from schools where lower(name) = lower(:name) and lower(coalesce(area, '')) = lower(:area) and id != :id`,
    { name, area, id: schoolId }
  );
  if (conflict) return json(409, { error: 'Another school already has that name and area' });

  await query('update schools set name = :name, area = :area, city = :city where id = :id', {
    name, area: area || null, city: city || null, id: schoolId,
  });
  await query('update profiles set school_name = :name, school_area = :area where school_id = :id', {
    name, area: area || null, id: schoolId,
  });
  return json(200, { school: { id: schoolId, name, area: area || null, city: city || null } });
}

// Deleting a school nulls out profiles.school_id and
// notifications.target_school_id for anyone pointing at it (both FKs are
// ON DELETE SET NULL) and cascades its aliases (ON DELETE CASCADE) —
// nothing else needs cleaning up here.
async function deleteSchoolAdmin(userId, schoolId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  await query('delete from schools where id = :id', { id: schoolId });
  return json(200, { ok: true });
}

async function addSchoolAlias(userId, schoolId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const alias = String(body.alias || '').trim();
  if (!alias) return json(400, { error: 'Alias is required' });
  if (alias.length > 200) return json(400, { error: 'Alias is too long' });

  const school = await queryOne('select id from schools where id = :id', { id: schoolId });
  if (!school) return json(404, { error: 'School not found' });

  const existingAlias = await queryOne(
    'select id, school_id from school_aliases where lower(alias) = lower(:alias)',
    { alias }
  );
  if (existingAlias) {
    if (existingAlias.school_id === schoolId) return json(200, { alias: { id: existingAlias.id, alias } });
    return json(409, { error: 'That name is already an alias of a different school' });
  }
  const existingSchool = await queryOne('select id from schools where lower(name) = lower(:alias)', { alias });
  if (existingSchool) return json(409, { error: "That name is already a school's own name" });

  const created = await queryOne(
    `insert into school_aliases (school_id, alias) values (:schoolId, :alias) returning id, alias`,
    { schoolId, alias }
  );
  return json(201, { alias: created });
}

async function deleteSchoolAlias(userId, schoolId, aliasId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  await query('delete from school_aliases where id = :id and school_id = :schoolId', { id: aliasId, schoolId });
  return json(200, { ok: true });
}

async function signUp(body) {
  const {
    password, fullName, mobileNumber, country, state, city,
    occupation, schoolId, schoolName, schoolArea, schoolClass, rollNumber,
    tutorIdPhotoBase64, tutorIdPhotoMimeType,
  } = body;
  const email = String(body.email || '').trim().toLowerCase();
  if (!email || !password) return json(400, { error: 'Email and password are required' });

  const normalizedOccupation = occupation ? String(occupation).trim().toLowerCase() : null;
  if (normalizedOccupation && !OCCUPATIONS.includes(normalizedOccupation)) {
    return json(400, { error: 'Invalid occupation' });
  }
  if (normalizedOccupation === 'cap_tutor' && !tutorIdPhotoBase64) {
    return json(400, { error: 'A photo of your CAP educator ID card is required' });
  }

  const userPoolId = process.env.COGNITO_USER_POOL_ID;
  const clientId = process.env.COGNITO_CLIENT_ID;

  let created;
  try {
    created = await cognito.send(new AdminCreateUserCommand({
      UserPoolId: userPoolId,
      Username: email,
      UserAttributes: [
        { Name: 'email', Value: email },
        { Name: 'email_verified', Value: 'true' },
      ],
      MessageAction: 'SUPPRESS',
    }));
  } catch (err) {
    if (err.name === 'UsernameExistsException') return json(409, { error: 'An account with that email already exists' });
    throw err;
  }
  await cognito.send(new AdminSetUserPasswordCommand({
    UserPoolId: userPoolId, Username: email, Password: password, Permanent: true,
  }));

  const sub = created.User.Attributes.find((a) => a.Name === 'sub').Value;

  let tutorIdPhotoKey = null;
  if (normalizedOccupation === 'cap_tutor') {
    tutorIdPhotoKey = await uploadTutorIdPhoto(sub, tutorIdPhotoBase64, tutorIdPhotoMimeType);
  }

  await query('insert into users (id, email) values (:id, :email) on conflict (id) do nothing', { id: sub, email });
  await query(
    `insert into profiles (
       id, full_name, mobile_number, country, state, city, role,
       occupation, school_id, school_name, school_area, school_class, roll_number,
       tutor_status, tutor_id_photo_key, tutor_requested_at
     )
     values (
       :id, :fullName, :mobileNumber, :country, :state, :city, 'member',
       :occupation, :schoolId, :schoolName, :schoolArea, :schoolClass, :rollNumber,
       :tutorStatus, :tutorIdPhotoKey, :tutorRequestedAt
     )
     on conflict (id) do nothing`,
    {
      id: sub,
      fullName: fullName ?? null,
      mobileNumber: mobileNumber ?? null,
      country: country ?? null,
      state: state ?? null,
      city: city ?? null,
      occupation: normalizedOccupation,
      schoolId: schoolId ?? null,
      schoolName: schoolName ?? null,
      schoolArea: schoolArea ?? null,
      schoolClass: schoolClass ?? null,
      rollNumber: rollNumber ?? null,
      tutorStatus: normalizedOccupation === 'cap_tutor' ? 'pending' : null,
      tutorIdPhotoKey,
      tutorRequestedAt: normalizedOccupation === 'cap_tutor' ? new Date().toISOString() : null,
    }
  );

  const auth = await cognito.send(new AdminInitiateAuthCommand({
    UserPoolId: userPoolId,
    ClientId: clientId,
    AuthFlow: 'ADMIN_USER_PASSWORD_AUTH',
    AuthParameters: { USERNAME: email, PASSWORD: password },
  }));
  return json(201, tokensFromAuthResult(auth.AuthenticationResult));
}

async function signIn(body) {
  const { password } = body;
  const email = String(body.email || '').trim().toLowerCase();
  if (!email || !password) return json(400, { error: 'Email and password are required' });
  let auth;
  try {
    auth = await cognito.send(new AdminInitiateAuthCommand({
      UserPoolId: process.env.COGNITO_USER_POOL_ID,
      ClientId: process.env.COGNITO_CLIENT_ID,
      AuthFlow: 'ADMIN_USER_PASSWORD_AUTH',
      AuthParameters: { USERNAME: email, PASSWORD: password },
    }));
  } catch {
    return json(401, { error: 'Invalid email or password' });
  }

  const tokens = tokensFromAuthResult(auth.AuthenticationResult);
  const restriction = await checkAccountRestriction(decodeJwtSub(tokens.idToken));
  if (restriction) return json(403, { error: restriction });
  return json(200, tokens);
}

async function refreshSession(body) {
  const { refreshToken } = body;
  if (!refreshToken) return json(400, { error: 'refreshToken is required' });
  let auth;
  try {
    auth = await cognito.send(new AdminInitiateAuthCommand({
      UserPoolId: process.env.COGNITO_USER_POOL_ID,
      ClientId: process.env.COGNITO_CLIENT_ID,
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      AuthParameters: { REFRESH_TOKEN: refreshToken },
    }));
  } catch (error) {
    // Only Cognito explicitly saying the refresh token itself is bad
    // (revoked, expired, or the user disabled/deleted) should sign anyone
    // out — a throttled/unavailable Cognito or a network blip reaching it
    // is transient and must not log out someone who's still validly signed
    // in (the client only clears the local session on a 401 here).
    if (error.name === 'NotAuthorizedException' || error.name === 'UserNotFoundException') {
      return json(401, { error: 'Session expired' });
    }
    return json(503, { error: 'Could not refresh session right now. Please try again.' });
  }

  const tokens = tokensFromAuthResult(auth.AuthenticationResult);
  const restriction = await checkAccountRestriction(decodeJwtSub(tokens.idToken));
  if (restriction) return json(403, { error: restriction });
  return json(200, tokens);
}

async function deleteAccount(userId, email, password) {
  const clientId = process.env.COGNITO_CLIENT_ID;
  const userPoolId = process.env.COGNITO_USER_POOL_ID;
  try {
    await cognito.send(new AdminInitiateAuthCommand({
      UserPoolId: userPoolId,
      ClientId: clientId,
      AuthFlow: 'ADMIN_USER_PASSWORD_AUTH',
      AuthParameters: { USERNAME: email, PASSWORD: password },
    }));
  } catch {
    return json(401, { error: 'Incorrect password' });
  }
  await query('delete from profiles where id = :id', { id: userId });
  await query('delete from users where id = :id', { id: userId });
  await cognito.send(new AdminDeleteUserCommand({ UserPoolId: userPoolId, Username: email }));
  return json(200, { ok: true });
}

async function changePassword(email, body) {
  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');
  if (!currentPassword || !newPassword) {
    return json(400, { error: 'Current and new password are required' });
  }

  const userPoolId = process.env.COGNITO_USER_POOL_ID;
  const clientId = process.env.COGNITO_CLIENT_ID;
  try {
    await cognito.send(new AdminInitiateAuthCommand({
      UserPoolId: userPoolId,
      ClientId: clientId,
      AuthFlow: 'ADMIN_USER_PASSWORD_AUTH',
      AuthParameters: { USERNAME: email, PASSWORD: currentPassword },
    }));
  } catch {
    return json(401, { error: 'Incorrect current password' });
  }

  try {
    await cognito.send(new AdminSetUserPasswordCommand({
      UserPoolId: userPoolId, Username: email, Password: newPassword, Permanent: true,
    }));
  } catch (err) {
    return json(400, { error: err.message || 'Could not set the new password' });
  }
  return json(200, { ok: true });
}

// ---- forgot password ---------------------------------------------------

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

function hashOtp(code) {
  return crypto.createHash('sha256').update(code).digest('hex');
}

function generateOtp() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

async function sendOtpEmail(email, code) {
  const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service_id: EMAILJS_SERVICE_ID,
      template_id: EMAILJS_TEMPLATE_ID,
      user_id: EMAILJS_PUBLIC_KEY,
      accessToken: EMAILJS_PRIVATE_KEY,
      template_params: { to_email: email, passcode: code },
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`EmailJS send failed (${res.status}): ${text.slice(0, 300)}`);
  }
}

async function requestPasswordReset(body) {
  const email = String(body.email || '').trim().toLowerCase();
  if (!email) return json(400, { error: 'Email is required' });

  const user = await queryOne('select id from users where lower(email) = :email', { email });
  if (!user) return json(404, { error: 'This email has no account' });

  const code = generateOtp();
  await query(
    `insert into password_reset_codes (email, code_hash, expires_at, attempts, verified)
     values (:email, :codeHash, :expiresAt::timestamptz, 0, false)
     on conflict (email) do update set
       code_hash = :codeHash, expires_at = :expiresAt::timestamptz, attempts = 0, verified = false`,
    { email, codeHash: hashOtp(code), expiresAt: new Date(Date.now() + OTP_TTL_MS).toISOString() }
  );

  await sendOtpEmail(email, code);
  return json(200, { ok: true });
}

async function verifyPasswordResetCode(body) {
  const email = String(body.email || '').trim().toLowerCase();
  const code = String(body.code || '').trim();
  if (!email || !code) return json(400, { error: 'Email and code are required' });

  const row = await queryOne('select * from password_reset_codes where email = :email', { email });
  if (!row) return json(400, { error: 'Request a new code first' });
  if (row.attempts >= MAX_OTP_ATTEMPTS) return json(429, { error: 'Too many attempts. Request a new code.' });
  if (new Date(row.expires_at) < new Date()) return json(400, { error: 'Code expired. Request a new one.' });

  if (row.code_hash !== hashOtp(code)) {
    await query('update password_reset_codes set attempts = attempts + 1 where email = :email', { email });
    return json(400, { error: 'Incorrect code' });
  }

  await query('update password_reset_codes set verified = true where email = :email', { email });
  return json(200, { ok: true });
}

// Opens a session for someone who has proved control of their email with an
// OTP but has given no password — the "Skip for now" branch of the
// forgot-password dialog, where the whole point is that their existing
// password stays exactly as it is. Setting a throwaway password to sign in
// with would destroy the one they chose to keep, so that is not an option.
//
// Cognito will not issue tokens without some credential, so this drives both
// halves of its custom-auth flow server side. The credential is a 60-second
// HMAC over the email, keyed with a secret shared only with the challenge
// triggers in aws/lambda-auth-challenge. That is what makes it safe for the
// app client to permit CUSTOM_AUTH at all: enabling the flow lets anyone
// holding the public client id *start* it, but only this function can
// produce an answer the trigger will accept, and the OTP itself never
// travels through Cognito.
//
// Callers must have already checked the OTP against password_reset_codes.
async function issueSessionWithoutPassword(email, code) {
  const started = await cognito.send(new AdminInitiateAuthCommand({
    UserPoolId: process.env.COGNITO_USER_POOL_ID,
    ClientId: process.env.COGNITO_CLIENT_ID,
    AuthFlow: 'CUSTOM_AUTH',
    AuthParameters: { USERNAME: email },
  }));

  // The OTP is the answer. handleCognitoTrigger re-checks it against
  // password_reset_codes rather than trusting this call, so the fact that
  // the caller is us buys nothing — the code has to be genuinely right and
  // genuinely verified.
  const answered = await cognito.send(new AdminRespondToAuthChallengeCommand({
    UserPoolId: process.env.COGNITO_USER_POOL_ID,
    ClientId: process.env.COGNITO_CLIENT_ID,
    ChallengeName: 'CUSTOM_CHALLENGE',
    Session: started.Session,
    ChallengeResponses: { USERNAME: email, ANSWER: code },
  }));

  if (!answered.AuthenticationResult) throw new Error('Custom auth did not return tokens');
  return tokensFromAuthResult(answered.AuthenticationResult);
}

// Signs in on a verified reset code alone, leaving the password untouched.
// Same single-use rule as resetPasswordWithCode: a code buys either one
// password change or one session, never both and never twice.
async function sessionFromResetCode(body) {
  const email = String(body.email || '').trim().toLowerCase();
  const code = String(body.code || '').trim();
  if (!email || !code) return json(400, { error: 'Email and code are required' });

  const row = await queryOne('select * from password_reset_codes where email = :email', { email });
  // `verified` is what separates this from an unchecked code: the OTP must
  // already have been through /verify, which is where attempts are counted.
  if (!row || !row.verified || row.code_hash !== hashOtp(code)) {
    return json(400, { error: 'Verify your code again before signing in' });
  }
  if (new Date(row.expires_at) < new Date()) return json(400, { error: 'Code expired. Request a new one.' });

  let tokens;
  try {
    tokens = await issueSessionWithoutPassword(email, code);
  } catch (err) {
    // Logged, not swallowed: every way this fails (custom auth not enabled
    // on the client, triggers not attached, the trigger rejecting the
    // answer) produces the same sentence for the user, so without this
    // there is nothing anywhere saying which of them it was.
    console.error('sessionFromResetCode: custom auth failed', err?.name, err?.message);
    return json(500, { error: 'Could not start a session. Please sign in with your password.' });
  }

  // Spent only once it actually bought something.
  await query('delete from password_reset_codes where email = :email', { email });

  // The same gate /auth/signin applies, so this cannot become a way back in
  // for a blocked or suspended account.
  const restriction = await checkAccountRestriction(decodeJwtSub(tokens.idToken));
  if (restriction) return json(403, { error: restriction });
  return json(200, tokens);
}

async function resetPasswordWithCode(body) {
  const email = String(body.email || '').trim().toLowerCase();
  const code = String(body.code || '').trim();
  const { password } = body;
  if (!email || !code || !password) return json(400, { error: 'Email, code and new password are required' });

  const row = await queryOne('select * from password_reset_codes where email = :email', { email });
  if (!row || !row.verified || row.code_hash !== hashOtp(code)) {
    return json(400, { error: 'Verify your code again before setting a new password' });
  }
  if (new Date(row.expires_at) < new Date()) return json(400, { error: 'Code expired. Request a new one.' });

  await cognito.send(new AdminSetUserPasswordCommand({
    UserPoolId: process.env.COGNITO_USER_POOL_ID, Username: email, Password: password, Permanent: true,
  }));
  // Single-use: the code is spent the moment it buys a password change, so
  // it can't be replayed into a second one (or, below, a second session).
  await query('delete from password_reset_codes where email = :email', { email });

  // Hand back a session as well, so finishing a reset lands the user signed
  // in rather than back at a login form typing the password they just chose.
  // This needs no passwordless flow: `password` is known here because it was
  // just set, so this is an ordinary sign-in the server performs on their
  // behalf, and it is the same code path /auth/signin uses.
  let auth;
  try {
    auth = await cognito.send(new AdminInitiateAuthCommand({
      UserPoolId: process.env.COGNITO_USER_POOL_ID,
      ClientId: process.env.COGNITO_CLIENT_ID,
      AuthFlow: 'ADMIN_USER_PASSWORD_AUTH',
      AuthParameters: { USERNAME: email, PASSWORD: password },
    }));
  } catch {
    // The password really did change; only the convenience session failed.
    // Reporting an error here would be a lie that sends them to re-enter a
    // code that no longer exists, so this degrades to the old behaviour and
    // the client falls back to asking them to sign in.
    return json(200, { ok: true });
  }

  const tokens = tokensFromAuthResult(auth.AuthenticationResult);
  // Same gate /auth/signin applies. Without it a blocked or suspended
  // account could use password reset as a way back in.
  const restriction = await checkAccountRestriction(decodeJwtSub(tokens.idToken));
  if (restriction) return json(403, { error: restriction });
  return json(200, { ok: true, ...tokens });
}

// ---- career planner -------------------------------------------------------

async function getCareerPlannerCreditsRow(userId) {
  const row = await queryOne('select credits from career_planner_credits where user_id = :userId', { userId });
  if (row) return row;
  await query(
    'insert into career_planner_credits (user_id) values (:userId) on conflict (user_id) do nothing',
    { userId }
  );
  return { credits: CAREER_PLANNER_SIGNUP_CREDITS };
}

async function getCareerPlannerStatus(userId) {
  if (await isAdmin(userId)) return json(200, { isMod: true, credits: null });
  const row = await getCareerPlannerCreditsRow(userId);
  return json(200, { isMod: false, credits: row.credits });
}

// `note` stays short for every tier (max ~12 words) since it's drawn inside
// the client's fixed-size SVG box (FlowChartView) — there's no safe way to
// guarantee a longer string doesn't get truncated there. The tier-specific
// richness that actually justifies Vs Pro/Vs Max costing more (explanation,
// duration, cost, tip) lives in separate per-node fields instead, which the
// client renders as a plain scrollable "Level details" list below the
// chart — see the result step in CareerPlannerPage.js — so none of it is
// ever at risk of being cut off by the chart's own box sizing.
const CAREER_PLAN_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    nodes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          note: { type: 'string' },
          // Vs Pro and Vs Max only (see tierPromptInstructions below).
          explanation: { type: 'string' },
          durationApprox: { type: 'string' },
          // Vs Max only.
          costApprox: { type: 'string' },
          tip: { type: 'string' },
        },
        required: ['id', 'title'],
      },
    },
    edges: {
      type: 'array',
      items: {
        type: 'object',
        properties: { from: { type: 'string' }, to: { type: 'string' } },
        required: ['from', 'to'],
      },
    },
    goals: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          linkedNodeId: { type: 'string' },
        },
        required: ['title'],
      },
    },
    // Vs Pro and Vs Max only — omitted by Vs Basic, which is exactly what
    // keeps that tier's output genuinely lighter than what Vs Pro/Vs Max
    // pay more credits for.
    totalDurationApprox: { type: 'string' },
    // Vs Max only.
    totalCostApprox: { type: 'string' },
    alternativePaths: { type: 'array', items: { type: 'string' } },
  },
  required: ['nodes', 'edges'],
};

const GEMINI_OUTAGE_MESSAGE =
  'Gemini API: every configured API key just failed for a Career Planner request. The service may be down or all keys may be out of quota — check Settings > Gemini API and your Google AI Studio keys.';

// Fires once all configured keys have failed a single request — almost
// always either a real Gemini outage or every key's daily/per-minute quota
// run out together. Throttled to once per 30 minutes (checked by looking
// for the same message already posted in that window) so a sustained
// outage with many failing users doesn't flood every mod's inbox with one
// notification per failed request.
async function notifyModsOfGeminiOutage(triggeringUserId) {
  const recent = await queryOne(
    `select 1 from notifications where message = :message and created_at > now() - interval '30 minutes' limit 1`,
    { message: GEMINI_OUTAGE_MESSAGE }
  );
  if (recent) return;

  const { rows: mods } = await query(`select id from profiles where lower(role) = 'mod'`);
  for (const mod of mods) {
    await query('insert into notifications (sender_id, recipient_id, message) values (:sender, :recipient, :message)', {
      sender: triggeringUserId, recipient: mod.id, message: GEMINI_OUTAGE_MESSAGE,
    });
  }
}

// What each paid tier actually gets back is genuinely different content,
// not just a label — this is what the compare-models table in the app
// promises, and what justifies charging Vs Pro/Vs Max more credits than
// Vs Basic for the same Gemini call shape.
function tierPromptInstructions(model) {
  if (model === 'vs_max') {
    return `Every node's "note" stays brief (max 12 words) — just what that stage is about; it's drawn inside a small fixed-size box, so do not put the richer detail there. Instead, for EVERY node also include: "explanation" (max 30 words, what to actually do at that stage), "durationApprox" (a short string like "~8 months", how long that stage itself takes), "costApprox" (a short string like "~₹30,000", roughly how much money that stage costs in INR), and "tip" (max 15 words, one practical tip for that stage). Also include "totalDurationApprox" (a short string like "~4 years") and "totalCostApprox" (a short string like "~₹2,00,000") estimating the whole path to the Aim, and "alternativePaths" — an array of 2-3 short strings, each describing a different realistic way to reach the same Aim.`;
  }
  if (model === 'vs_pro') {
    return `Every node's "note" stays brief (max 12 words) — just what that stage is about; it's drawn inside a small fixed-size box, so do not put the richer detail there. Instead, for EVERY node also include "explanation" (max 30 words, what to actually do at that stage) and "durationApprox" (a short string like "~8 months", how long that stage itself takes). Also include "totalDurationApprox" (a short string like "~4 years") estimating the whole path to the Aim. Do not include "costApprox", "tip", "totalCostApprox", or "alternativePaths" for any node.`;
  }
  return `Keep each node's "note" brief (max 12 words) — just what that stage is about. Do not include "explanation", "durationApprox", "costApprox", "tip", "totalDurationApprox", "totalCostApprox", or "alternativePaths" anywhere in the response.`;
}

function buildCareerPlanPrompt(input) {
  return `You are planning a clear, step-by-step career path for a student in India.

Student details:
- Name: ${input.fullName}
- Currently studying: ${input.currentStage}
- Aim: ${input.aim}
- Short-term goals: ${input.shortTermGoals || 'None given'}
- Willing to study outside India: ${input.willingAbroad ? 'Yes' : 'No'}

The very first node should reflect where the student actually is right now
(their current stage above), not a generic starting point — the path is
specifically from there to the Aim.

Return ONLY JSON matching the given schema: an ordered list of "nodes" (each
a milestone stage from where the student is now through to achieving their
Aim, id = a short slug, title = max 5 words, plain text only, no markdown, no
special characters), "edges" connecting each node to the next one in
sequence (from/to = node ids) so the whole thing forms one linear path, and
"goals" (each of the student's short-term goals as a short title of max 6
words, with linkedNodeId pointing at whichever node in the main path that
goal should be achieved alongside — omit "goals" entirely if no short-term
goals were given). Keep the whole path to at most 10 nodes.

${tierPromptInstructions(input.model)}`;
}

async function callGeminiForCareerPlan(input) {
  const prompt = buildCareerPlanPrompt(input);

  // Gemini returns a 503 "overloaded/high demand" error fairly often during
  // demand spikes — that's transient on Google's end, so a 503 gets one
  // quick same-key retry. Anything else (429 quota, a bad/suspended key,
  // etc.) shifts to the next configured key immediately instead — with 11
  // keys in play, trying another key is always cheaper than waiting out a
  // key that's actually out of quota. Lambda's own timeout is 28s;
  // DEADLINE_MS leaves real margin so a bad run of keys can't combine with
  // retry backoff to blow past it — once elapsed time crosses it, this
  // stops trying further keys/retries and just reports whatever error it
  // last saw.
  const DEADLINE_MS = 24_000;
  // Only a same-key 503 retry (see below) ever waits this long — kept short
  // since with 11 keys configured, most failures shift to a fresh key
  // immediately rather than pausing here at all.
  const RETRY_DELAY_MS = 300;
  // A hanging key (no response at all, same symptom as the retired
  // gemini-3.8-flash model's demand-spike hangs) would otherwise burn the
  // *entire* 28s Lambda timeout on one single attempt — the DEADLINE_MS
  // check between attempts never gets a chance to run if the attempt
  // itself never resolves. This bounds each individual attempt so a dead
  // key gets abandoned quickly and the loop actually reaches the next key.
  // Raised from the original 7s once Vs Pro/Vs Max started asking for a
  // much larger structured reply per node (explanation/duration/cost/tip,
  // not just a title) — real, successful generations were measured taking
  // 8-9s for those tiers and getting aborted here as false "timeouts" even
  // though Gemini was still actively working on a good answer.
  const PER_ATTEMPT_TIMEOUT_MS = 12_000;
  const startedAt = Date.now();
  let res;
  let data;
  let lastError;

  // Every call otherwise starts at key[0], so under real concurrent traffic
  // that one key alone would absorb everything up to its own RPM/RPD cap
  // before any other key ever gets used. Starting from a random offset each
  // time spreads load across all configured keys statistically, while still
  // falling through the rest (wrapping around) if the chosen one fails.
  const keyCount = GEMINI_API_KEYS.length;
  const startIndex = keyCount ? Math.floor(Math.random() * keyCount) : 0;

  let ok = false;
  outer: for (let k = 0; k < keyCount; k += 1) {
    const keyIndex = (startIndex + k) % keyCount;
    const key = GEMINI_API_KEYS[keyIndex];
    for (let attempt = 0; attempt <= 1; attempt += 1) {
      const remainingMs = DEADLINE_MS - (Date.now() - startedAt);
      if (remainingMs <= 0) break outer;
      // A network-level failure (DNS, socket reset, a non-JSON body from
      // some intermediary) throws instead of giving a normal error status —
      // without this try/catch, that would abort the whole loop on the
      // first key instead of falling through to the rest.
      const abortController = new AbortController();
      // Capped to whatever's left of DEADLINE_MS, not a flat
      // PER_ATTEMPT_TIMEOUT_MS — the deadline check above only runs *between*
      // attempts, so an attempt that starts late in the budget could
      // otherwise still run the full 12s and land past DEADLINE_MS/Lambda's
      // own 28s timeout. When that happened for real (two separate requests
      // hit Lambda's hard 28000ms limit on 2026-11-28), Lambda killed the
      // function mid-attempt with no response at all, so API Gateway
      // returned a bare 500 instead of this function's own 503 JSON —
      // confirmed in CloudWatch (REPORT lines reading "Status: timeout").
      const abortTimer = setTimeout(() => abortController.abort(), Math.min(PER_ATTEMPT_TIMEOUT_MS, remainingMs));
      try {
        res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${key}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: abortController.signal,
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                responseSchema: CAREER_PLAN_RESPONSE_SCHEMA,
                // This task is a short structured-JSON mapping, not something
                // that benefits from extended reasoning — without this, the
                // model's default "thinking" pass was regularly running past
                // the Lambda's own 28s timeout (confirmed in CloudWatch: full
                // 28000ms "Status: timeout" on most calls). GEMINI_MODEL is a
                // Flash-Lite tier model, which — unlike plain Flash — rejects
                // thinkingBudget: 0 outright with a 400 (confirmed in
                // CloudWatch: every key failing instantly with "Request
                // contains an invalid argument" the moment this switched to
                // -lite). Flash-Lite's equivalent off-switch is thinkingLevel.
                thinkingConfig: { thinkingLevel: 'minimal' },
              },
            }),
          }
        );
        data = await res.json();
      } catch (err) {
        lastError = abortController.signal.aborted
          ? new Error(`Gemini request timed out after ${Math.min(PER_ATTEMPT_TIMEOUT_MS, remainingMs)}ms`)
          : err instanceof Error ? err : new Error(String(err));
        // A timeout/network failure isn't Google's transient "overloaded"
        // 503 (the one case worth a same-key retry below) — it's just as
        // likely this key/connection is bad, so shift to the next key right
        // away rather than spending another PER_ATTEMPT_TIMEOUT_MS on it.
        // With 11 keys configured, two 12s attempts on one hanging key used
        // to burn the entire DEADLINE_MS budget and leave every other key
        // untried.
        console.log(`Gemini call errored on key index ${keyIndex}: ${lastError.message} (shifting to next key)`);
        break;
      } finally {
        clearTimeout(abortTimer);
      }

      if (res.ok) {
        ok = true;
        console.log(`Gemini call succeeded on key index ${keyIndex} of ${keyCount} (started at ${startIndex})`);
        break outer;
      }

      lastError = new Error(data?.error?.message || `Gemini request failed (${res.status})`);
      // 429 means THIS key is out of quota (per-minute or daily) — that
      // won't un-exhaust itself in the next few hundred ms, so with 11 keys
      // configured it's cheaper to shift to the next one immediately than
      // to burn a retry + delay on a key that's going to fail again. 503
      // ("overloaded", Google's own transient demand-spike error) is the
      // only one worth one quick same-key retry.
      const sameKeyRetryable = res.status === 503;
      console.log(`Gemini call failed on key index ${keyIndex}: HTTP ${res.status} (${sameKeyRetryable ? 'retrying' : 'shifting to next key'})`);
      if (!sameKeyRetryable) break;
      if (attempt < 1) await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }

  if (!ok) throw lastError || new Error('No Gemini API key is configured');
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini returned no content');

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Gemini returned invalid JSON');
  }
  if (!Array.isArray(parsed.nodes) || !parsed.nodes.length || !Array.isArray(parsed.edges)) {
    throw new Error('Gemini returned an unexpected shape');
  }
  return parsed;
}

async function generateCareerPlan(userId, body) {
  const model = String(body.model || '').trim();
  const cost = CAREER_PLANNER_MODEL_COSTS[model];
  if (!cost) return json(400, { error: 'A valid model (vs_basic, vs_pro, vs_max) is required' });

  const planTitle = String(body.planTitle || '').trim();
  const currentStage = String(body.currentStage || '').trim();
  const aim = String(body.aim || '').trim();
  // Vs Basic never asks for this in the wizard — ignoring whatever a client
  // sent anyway keeps the tiers' actual content gap (see tierPromptInstructions)
  // honest rather than something a tampered request could bypass for free.
  const shortTermGoals = model === 'vs_basic' ? '' : String(body.shortTermGoals || '').trim();
  const willingAbroad = !!body.willingAbroad;
  if (!currentStage || !aim) return json(400, { error: 'Current education stage and Aim are required' });
  if (!GEMINI_API_KEYS.length) {
    return json(503, { error: 'Career Planner is not set up yet — please check back soon.' });
  }

  // Checked here but only actually spent after Gemini succeeds below — a
  // transient Gemini failure shouldn't cost the user their credits.
  const mod = await isAdmin(userId);
  if (!mod) {
    const row = await getCareerPlannerCreditsRow(userId);
    if (row.credits < cost) return json(402, { error: 'insufficient_credits' });
  }

  const profile = await queryOne('select full_name from profiles where id = :id', { id: userId });
  const input = { fullName: profile?.full_name || 'Student', currentStage, aim, shortTermGoals, willingAbroad, model, planTitle };

  let result;
  try {
    result = await callGeminiForCareerPlan(input);
  } catch (err) {
    console.error('Gemini call failed (all configured keys exhausted):', err);
    await notifyModsOfGeminiOutage(userId);
    return json(503, { error: 'This service is unavailable today. Please check back later.' });
  }

  if (!mod) {
    await query('update career_planner_credits set credits = credits - :cost, updated_at = now() where user_id = :userId', { cost, userId });
  }

  const row = await queryOne(
    `insert into career_planner_generations (user_id, input, result, model) values (:userId, :input::jsonb, :result::jsonb, :model)
     returning id, created_at`,
    { userId, input: JSON.stringify(input), result: JSON.stringify(result), model }
  );
  return json(200, { id: row.id, createdAt: row.created_at, input, result });
}

async function getCareerPlannerHistory(userId) {
  const { rows } = await query(
    'select id, input, result, created_at from career_planner_generations where user_id = :userId order by created_at desc limit 100',
    { userId }
  );
  return json(200, { generations: rows });
}

async function createCareerPlannerCreditsOrder(userId, body) {
  if (await isAdmin(userId)) return json(400, { error: 'Career Planner is unlimited for moderators' });
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }
  const credits = Number(body.credits);
  if (!Number.isInteger(credits) || credits < MIN_TOPUP_CREDITS) {
    return json(400, { error: `Enter at least ${MIN_TOPUP_CREDITS} credits` });
  }
  const rupees = Math.max(1, Math.ceil(credits / CREDITS_PER_RUPEE));
  const amount = rupees * 100;
  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
    body: JSON.stringify({
      amount,
      currency: 'INR',
      receipt: `cp_credits_${userId}_${Date.now()}`.slice(0, 40),
      // `credits` travels in the order's own notes so verify (below) credits
      // exactly what was actually paid for, never a second number the
      // client could send differently at verify time.
      notes: { userId, purpose: 'career_planner_credits', credits: String(credits) },
    }),
  });
  const order = await res.json();
  if (!res.ok) return json(502, { error: order?.error?.description || 'Could not start payment' });
  await recordPaymentOrder(userId, 'career_credits', null, amount, order.id);
  return json(200, { orderId: order.id, amount: order.amount, currency: order.currency, keyId: RAZORPAY_KEY_ID, credits, rupees });
}

async function verifyCareerPlannerCreditsPurchase(userId, body) {
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json(503, { error: 'Payments are not set up yet — please check back soon.' });
  }
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = body;
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return json(400, { error: 'Missing payment details' });
  }

  const expected = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  if (expected !== razorpaySignature) return json(400, { error: 'Payment verification failed' });

  const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  const orderRes = await fetch(`https://api.razorpay.com/v1/orders/${razorpayOrderId}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  const order = await orderRes.json();
  if (!orderRes.ok) return json(502, { error: 'Could not verify payment' });
  if (order.notes?.purpose !== 'career_planner_credits' || order.notes?.userId !== userId) {
    return json(400, { error: 'Payment verification failed' });
  }
  if (order.status !== 'paid') {
    await markPaymentOrderStatus(razorpayOrderId, 'failed');
    return json(400, { error: 'Payment not completed' });
  }
  await markPaymentOrderStatus(razorpayOrderId, 'paid');

  const credits = parseInt(order.notes?.credits, 10) || 0;
  const inserted = await queryOne(
    `insert into career_planner_topups (order_id, user_id, credits_added) values (:orderId, :userId, :credits)
     on conflict (order_id) do nothing
     returning order_id`,
    { orderId: razorpayOrderId, userId, credits }
  );
  if (inserted) {
    await query(
      'update career_planner_credits set credits = credits + :credits, updated_at = now() where user_id = :userId',
      { credits, userId }
    );
  }
  return json(200, { ok: true, creditsAdded: credits });
}

// Play Billing equivalent of createCareerPlannerCreditsOrder, and the one
// flow Play genuinely changes for the user: Razorpay could charge whatever
// number they typed into the credits box, Play can only sell products
// defined up front. The free-text amount therefore becomes a choice from
// CREDIT_PACK_RUPEES, priced at the same CREDITS_PER_RUPEE rate as before.
async function createCareerPlannerCreditsPlayOrder(userId, body) {
  if (await isAdmin(userId)) return json(400, { error: 'Career Planner is unlimited for moderators' });

  const rupees = Number(body?.rupees);
  if (!CREDIT_PACK_RUPEES.includes(rupees)) {
    return json(400, { error: 'Choose one of the available credit packs' });
  }

  const credits = Math.round(rupees * CREDITS_PER_RUPEE);
  return await startPlayOrder({
    userId,
    category: 'career_credits',
    referenceId: null,
    productId: `credits_${rupees}`,
    rupees,
    title: `${credits} Career Planner credits`,
    description: `Adds ${credits} credits to your Vishwasampada Career Planner balance.`,
  });
}

// Unlike the other three this grants a quantity rather than an unlock, so
// getting the amount from the client would be a way to mint free credits.
// completePlayPurchase passes the price it read back from play_products,
// and the credits are derived from that — never from the request body.
async function verifyCareerPlannerCreditsPlayPurchase(userId, body) {
  const rupees = Number(body?.rupees);
  if (!CREDIT_PACK_RUPEES.includes(rupees)) {
    return json(400, { error: 'Choose one of the available credit packs' });
  }

  let creditsAdded = 0;
  const result = await completePlayPurchase({
    userId,
    category: 'career_credits',
    referenceId: null,
    // A mismatch between the pack claimed here and the one actually bought
    // fails the productId check inside completePlayPurchase, so a ₹50 token
    // can't be redeemed against the ₹500 pack.
    productId: `credits_${rupees}`,
    purchaseToken: body?.purchaseToken,
    grant: async (paidRupees) => {
      creditsAdded = Math.round(paidRupees * CREDITS_PER_RUPEE);
      await query(
        `insert into career_planner_topups (order_id, user_id, credits_added)
         values (:orderId, :userId, :credits)
         on conflict (order_id) do nothing`,
        { orderId: body.purchaseToken, userId, credits: creditsAdded }
      );
      await query(
        'update career_planner_credits set credits = credits + :credits, updated_at = now() where user_id = :userId',
        { credits: creditsAdded, userId }
      );
    },
  });

  // A replayed token grants nothing a second time (`grant` never runs), so
  // report what the balance actually gained — zero — rather than the
  // pack's face value, which is what AddCreditsDialog shows the user.
  if (result.statusCode !== 200) return result;
  return json(200, { ok: true, creditsAdded });
}

async function postCareerPlannerGift(modUserId, body) {
  if (!(await isAdmin(modUserId))) return json(403, { error: 'Forbidden' });
  const targetUserId = String(body.userId || '').trim();
  const credits = Number(body.credits);
  if (!targetUserId || !Number.isInteger(credits) || credits <= 0) {
    return json(400, { error: 'A user and a positive number of credits are required' });
  }
  const target = await queryOne('select 1 from users where id = :id', { id: targetUserId });
  if (!target) return json(404, { error: 'User not found' });

  await query(
    'insert into career_planner_gifts (user_id, granted_by, credits) values (:userId, :grantedBy, :credits)',
    { userId: targetUserId, grantedBy: modUserId, credits }
  );
  return json(200, { ok: true });
}

async function getPendingCareerPlannerGift(userId) {
  const row = await queryOne(
    'select id, credits, created_at from career_planner_gifts where user_id = :userId and claimed = false order by created_at asc limit 1',
    { userId }
  );
  return json(200, { gift: row || null });
}

async function claimCareerPlannerGift(userId, giftId) {
  const gift = await queryOne(
    'select id, credits from career_planner_gifts where id = :id and user_id = :userId and claimed = false',
    { id: giftId, userId }
  );
  if (!gift) return json(404, { error: 'Gift not found' });

  await query('update career_planner_gifts set claimed = true where id = :id', { id: giftId });
  await getCareerPlannerCreditsRow(userId);
  await query(
    'update career_planner_credits set credits = credits + :credits, updated_at = now() where user_id = :userId',
    { credits: gift.credits, userId }
  );
  return json(200, { ok: true, credits: gift.credits });
}

// Mod gifts a specific book or video to a specific user — GiftUsersDialog's
// Book/Video flow. Two shapes, picked by body.free:
//  - free: grants access right now, the same book_access/video_access/
//    book_downloads row a real purchase would leave, so there's nothing
//    left to claim and no content_gifts row either.
//  - discount: stores a one-off override_price in content_gifts, picked up
//    by listBooks/listVideos (to show the old price struck through) and by
//    createBookOrder/createBookDownloadOrder/createVideoOrder the next time
//    this user starts a Razorpay order for it — see getActiveGiftPrice.
// accessKind 'download' only ever applies to a book that already has a
// download_price set — gifting download access to a book not offered for
// download at all wouldn't mean anything.
async function postContentGift(modUserId, body) {
  if (!(await isAdmin(modUserId))) return json(403, { error: 'Forbidden' });

  const contentType = String(body.contentType || '').trim();
  const contentId = String(body.contentId || '').trim();
  const targetUserId = String(body.userId || '').trim();
  const accessKind = String(body.accessKind || 'read').trim();
  const free = !!body.free;

  if (!['book', 'video'].includes(contentType)) return json(400, { error: 'Invalid content type' });
  if (!['read', 'download'].includes(accessKind)) return json(400, { error: 'Invalid access kind' });
  if (accessKind === 'download' && contentType !== 'book') return json(400, { error: 'Only books can be gifted a download' });
  if (!contentId || !targetUserId) return json(400, { error: 'A user and content are required' });

  const target = await queryOne('select 1 from users where id = :id', { id: targetUserId });
  if (!target) return json(404, { error: 'User not found' });

  // videos has no download_price column at all (only books does) — queried
  // separately rather than with one shared "select price, download_price
  // from ${table}" so this doesn't break trying to select a column videos
  // doesn't have.
  const content =
    contentType === 'book'
      ? await queryOne('select is_free, price, download_price from books where id = :id', { id: contentId })
      : await queryOne('select is_free, price from videos where id = :id', { id: contentId });
  if (!content) return json(404, { error: `${contentType === 'book' ? 'Book' : 'Video'} not found` });

  const originalPrice = accessKind === 'download' ? content.download_price : content.price;
  if (accessKind === 'download' && originalPrice == null) {
    return json(400, { error: 'This book is not offered for download' });
  }
  // A discount only means something against a real price — reading/
  // watching is already free, so a discount gift on 'read' access for
  // free content would never actually apply to anything (createBookOrder/
  // createVideoOrder refuse to even start an order for a free item).
  if (!free && accessKind === 'read' && content.is_free) {
    return json(400, { error: `This ${contentType} is already free` });
  }

  if (free) {
    if (accessKind === 'download') {
      await query(
        'insert into book_downloads (book_id, user_id) values (:contentId, :userId) on conflict (book_id, user_id) do nothing',
        { contentId, userId: targetUserId }
      );
    } else {
      const accessTable = contentType === 'book' ? 'book_access' : 'video_access';
      const idColumn = contentType === 'book' ? 'book_id' : 'video_id';
      await query(
        `insert into ${accessTable} (${idColumn}, user_id, kind) values (:contentId, :userId, 'purchase')
         on conflict (${idColumn}, user_id) do nothing`,
        { contentId, userId: targetUserId }
      );
    }
    await clearContentGift(contentType, contentId, accessKind, targetUserId);
    return json(200, { ok: true });
  }

  const overridePrice = Number(body.price);
  if (!Number.isFinite(overridePrice) || overridePrice <= 0) {
    return json(400, { error: 'Enter a valid discounted price' });
  }
  if (originalPrice != null && overridePrice >= Number(originalPrice)) {
    return json(400, { error: 'The discounted price must be lower than the current price' });
  }

  await query(
    `insert into content_gifts (content_type, content_id, access_kind, user_id, granted_by, override_price)
     values (:contentType, :contentId, :accessKind, :userId, :grantedBy, :overridePrice)
     on conflict (content_type, content_id, access_kind, user_id)
     do update set override_price = excluded.override_price, granted_by = excluded.granted_by, created_at = now()`,
    { contentType, contentId, accessKind, userId: targetUserId, grantedBy: modUserId, overridePrice }
  );
  return json(200, { ok: true });
}

// Google's Gemini API has no endpoint reporting remaining quota, so
// "approxRemaining" is only as good as the dailyQuota a mod typed in —
// usedToday/usedTotal are the one real number we can report, counted
// straight from our own generation log.
async function getGeminiQuota(userId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const settings = await queryOne('select daily_quota from gemini_quota_settings where id = true');
  const dailyQuota = settings?.daily_quota ?? 0;

  const usedToday = await queryOne(
    `select count(*)::int as count from career_planner_generations where created_at >= date_trunc('day', now())`
  );
  const usedTotal = await queryOne('select count(*)::int as count from career_planner_generations');

  return json(200, {
    dailyQuota,
    usedToday: usedToday.count,
    usedTotal: usedTotal.count,
    approxRemainingToday: Math.max(0, dailyQuota - usedToday.count),
  });
}

async function updateGeminiQuota(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const dailyQuota = Number(body.dailyQuota);
  if (!Number.isInteger(dailyQuota) || dailyQuota < 0) {
    return json(400, { error: 'Daily quota must be a non-negative whole number' });
  }
  await query(
    `insert into gemini_quota_settings (id, daily_quota, updated_by) values (true, :dailyQuota, :userId)
     on conflict (id) do update set daily_quota = :dailyQuota, updated_by = :userId, updated_at = now()`,
    { dailyQuota, userId }
  );
  return json(200, { ok: true });
}

// Settings > AWS (mod-only). Each real Cost Explorer call costs $0.01 and
// its data only refreshes ~once/24h on AWS's side anyway, so this is
// cached (aws_usage_cache, a singleton row) rather than hit on every open
// — refetched only once the cache goes stale, is missing, or rolls into a
// new month. "Money left" is this account's actual spend against a
// mod-typed monthly_budget_usd (aws_budget_settings), NOT a real AWS
// credit balance — the Cost Explorer API has no simple way to read a
// promotional-credit balance for this account type.
const USAGE_CACHE_MAX_AGE_MS = 60 * 60 * 1000;

function currentMonthKey() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

// Best-effort — a billing screen shouldn't go blank just because a free
// third-party rate API hiccuped, so callers fall back to the last known
// rate (or a fixed approximate one) when this returns null.
async function fetchLiveUsdInrRate() {
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD');
    const data = await res.json();
    const rate = data?.rates?.INR;
    return typeof rate === 'number' && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}

async function fetchLiveMonthToDateSpend() {
  const now = new Date();
  const start = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const end = now.toISOString().slice(0, 10);
  // Cost Explorer requires Start < End, which fails on the 1st of the
  // month (both equal today) — nothing has been spent yet this month in
  // that case anyway, so just report 0 instead of calling it.
  if (start === end) return 0;
  const result = await costExplorer.send(new GetCostAndUsageCommand({
    TimePeriod: { Start: start, End: end },
    Granularity: 'MONTHLY',
    Metrics: ['UnblendedCost'],
  }));
  const amount = result.ResultsByTime?.[0]?.Total?.UnblendedCost?.Amount;
  return amount ? Math.max(0, Number(amount)) : 0;
}

async function getAwsUsage(userId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const month = currentMonthKey();
  const cached = await queryOne(
    'select month, spend_usd, fx_rate, fetched_at from aws_usage_cache where id = true'
  );
  const cacheIsFresh =
    !!cached &&
    cached.month === month &&
    Date.now() - new Date(cached.fetched_at).getTime() < USAGE_CACHE_MAX_AGE_MS;

  let spendUsd;
  let fxRate;
  let fetchedAt;

  if (cacheIsFresh) {
    spendUsd = Number(cached.spend_usd);
    fxRate = Number(cached.fx_rate);
    fetchedAt = cached.fetched_at;
  } else {
    const [liveSpend, liveRate] = await Promise.all([fetchLiveMonthToDateSpend(), fetchLiveUsdInrRate()]);
    spendUsd = liveSpend;
    fxRate = liveRate ?? (cached ? Number(cached.fx_rate) : 83);
    fetchedAt = new Date().toISOString();
    await query(
      `insert into aws_usage_cache (id, month, spend_usd, fx_rate, fetched_at)
       values (true, :month, :spendUsd, :fxRate, now())
       on conflict (id) do update set month = :month, spend_usd = :spendUsd, fx_rate = :fxRate, fetched_at = now()`,
      { month, spendUsd, fxRate }
    );
  }

  const budgetRow = await queryOne('select monthly_budget_usd from aws_budget_settings where id = true');
  const budgetUsd = budgetRow ? Number(budgetRow.monthly_budget_usd) : 0;
  const remainingUsd = budgetUsd - spendUsd;

  return json(200, {
    spendUsd,
    spendInr: spendUsd * fxRate,
    fxRate,
    budgetUsd,
    remainingUsd,
    remainingInr: remainingUsd * fxRate,
    fetchedAt,
    cached: cacheIsFresh,
  });
}

async function updateAwsBudget(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const monthlyBudgetUsd = Number(body.monthlyBudgetUsd);
  if (!Number.isFinite(monthlyBudgetUsd) || monthlyBudgetUsd < 0) {
    return json(400, { error: 'Monthly budget must be a non-negative number' });
  }
  await query(
    `insert into aws_budget_settings (id, monthly_budget_usd, updated_by) values (true, :monthlyBudgetUsd, :userId)
     on conflict (id) do update set monthly_budget_usd = :monthlyBudgetUsd, updated_by = :userId, updated_at = now()`,
    { monthlyBudgetUsd, userId }
  );
  return json(200, { ok: true });
}

// ---- revenue dashboard --------------------------------------------------

// Every way money has ever reached the foundation, in the order a mod
// most likely wants to read them. `book_cart` is the website's physical
// book checkout and `shop` its merchandise orders — the latter is the one
// kind that never touches Razorpay (a mod marks it paid on delivery), so
// it is reconstructed from shop_orders.status rather than a payment row.
const REVENUE_CATEGORIES = [
  { key: 'book_purchase', label: 'Book Purchases' },
  { key: 'book_download', label: 'Book Downloads' },
  { key: 'bundle_purchase', label: 'Bundle Purchases' },
  { key: 'bundle_download', label: 'Bundle Downloads' },
  { key: 'video_purchase', label: 'Video Purchases' },
  { key: 'career_credits', label: 'Career Planner Credits' },
  { key: 'book_cart', label: 'Book Orders (delivery)' },
  { key: 'shop', label: 'Shop Orders' },
  { key: 'donation', label: 'Donations' },
];

const REVENUE_LABELS = Object.fromEntries(REVENUE_CATEGORIES.map((c) => [c.key, c.label]));

// Paid totals come from the authoritative access/topup tables (the only
// ones covering full history), but prefer the exact amount actually paid
// from payment_orders (matched by razorpay_order_id for credits, or by
// user+content+category for books/videos/bundles, where the "already owns
// it" check elsewhere guarantees at most one paid order per key) when one
// exists. Falls back to the content's *current* price for anything
// purchased before payment_orders started recording — the best estimate
// available for that older data.
//
// The order-backed categories (book_cart, shop, donation) skip all that:
// their own tables record what was actually charged, so there is nothing
// to fall back to a current price for.
async function getPaidTotalsFor(category) {
  switch (category) {
    case 'book_purchase': {
      const row = await queryOne(
        `select count(*)::int as cnt, coalesce(sum(coalesce(po.amount, b.price)), 0)::numeric as total
         from book_access ba
         join books b on b.id = ba.book_id
         left join payment_orders po on po.category = 'book_purchase' and po.reference_id = ba.book_id
           and po.user_id = ba.user_id and po.status = 'paid'
         where ba.kind = 'purchase'`
      );
      return { count: row.cnt, total: Number(row.total) };
    }
    case 'book_download': {
      const row = await queryOne(
        `select count(*)::int as cnt, coalesce(sum(coalesce(po.amount, b.download_price)), 0)::numeric as total
         from book_downloads bd
         join books b on b.id = bd.book_id
         left join payment_orders po on po.category = 'book_download' and po.reference_id = bd.book_id
           and po.user_id = bd.user_id and po.status = 'paid'`
      );
      return { count: row.cnt, total: Number(row.total) };
    }
    case 'bundle_purchase': {
      const row = await queryOne(
        `select count(*)::int as cnt, coalesce(sum(coalesce(po.amount, bb.price)), 0)::numeric as total
         from book_bundle_access a
         join book_bundles bb on bb.id = a.bundle_id
         left join payment_orders po on po.category = 'bundle_purchase' and po.reference_id = a.bundle_id
           and po.user_id = a.user_id and po.status = 'paid'`
      );
      return { count: row.cnt, total: Number(row.total) };
    }
    case 'bundle_download': {
      const row = await queryOne(
        `select count(*)::int as cnt, coalesce(sum(coalesce(po.amount, bb.download_price)), 0)::numeric as total
         from book_bundle_downloads d
         join book_bundles bb on bb.id = d.bundle_id
         left join payment_orders po on po.category = 'bundle_download' and po.reference_id = d.bundle_id
           and po.user_id = d.user_id and po.status = 'paid'`
      );
      return { count: row.cnt, total: Number(row.total) };
    }
    case 'video_purchase': {
      const row = await queryOne(
        `select count(*)::int as cnt, coalesce(sum(coalesce(po.amount, v.price)), 0)::numeric as total
         from video_access va
         join videos v on v.id = va.video_id
         left join payment_orders po on po.category = 'video_purchase' and po.reference_id = va.video_id
           and po.user_id = va.user_id and po.status = 'paid'
         where va.kind = 'purchase'`
      );
      return { count: row.cnt, total: Number(row.total) };
    }
    case 'career_credits': {
      // career_planner_topups.order_id holds the Razorpay order that paid
      // for the top-up. (The app's future Play Billing work will add its
      // own identifier here; the website is Razorpay-only.)
      const row = await queryOne(
        `select count(*)::int as cnt,
                coalesce(sum(coalesce(po.amount, t.credits_added / :creditsPerRupee)), 0)::numeric as total
         from career_planner_topups t
         left join payment_orders po
           on po.razorpay_order_id = t.order_id and po.status = 'paid'`,
        { creditsPerRupee: CREDITS_PER_RUPEE }
      );
      return { count: row.cnt, total: Number(row.total) };
    }
    case 'book_cart': {
      const row = await queryOne(
        `select count(*)::int as cnt, coalesce(sum(total_amount), 0)::numeric as total
         from book_cart_orders where status = 'paid'`
      );
      return { count: row.cnt, total: Number(row.total) };
    }
    case 'shop': {
      const row = await queryOne(
        `select count(*)::int as cnt, coalesce(sum(total_amount), 0)::numeric as total
         from shop_orders where status = 'paid'`
      );
      return { count: row.cnt, total: Number(row.total) };
    }
    case 'donation': {
      const row = await queryOne(
        `select count(*)::int as cnt, coalesce(sum(amount), 0)::numeric as total
         from donations where status = 'paid'`
      );
      return { count: row.cnt, total: Number(row.total) };
    }
    default:
      return { count: 0, total: 0 };
  }
}

async function getRevenueSummary(userId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const { rows: pendingFailedRows } = await query(
    `select category, status, count(*)::int as cnt, coalesce(sum(amount), 0)::numeric as total
     from payment_orders
     where status in ('pending', 'failed')
     group by category, status`
  );

  const categories = [];
  let grandTotalPaid = 0;
  for (const { key, label } of REVENUE_CATEGORIES) {
    const paid = await getPaidTotalsFor(key);
    grandTotalPaid += paid.total;
    const pendingRow = pendingFailedRows.find((r) => r.category === key && r.status === 'pending');
    const failedRow = pendingFailedRows.find((r) => r.category === key && r.status === 'failed');
    categories.push({
      key,
      label,
      paidTotal: paid.total,
      paidCount: paid.count,
      pendingTotal: pendingRow ? Number(pendingRow.total) : 0,
      pendingCount: pendingRow ? pendingRow.cnt : 0,
      failedTotal: failedRow ? Number(failedRow.total) : 0,
      failedCount: failedRow ? failedRow.cnt : 0,
    });
  }

  return json(200, { categories, grandTotalPaid });
}

// The flat ledger behind the summary: every individual payment that
// actually succeeded, newest first, across every category at once.
//
// Unlike getPaidTotalsFor above this makes no estimates — it reads only
// rows that record a real settled amount (payment_orders.status 'paid',
// plus the shop's own mod-marked orders, which never go through
// Razorpay). That makes it the figure to reconcile against the Razorpay
// dashboard, which is exactly what a "money received" view is for, so it
// carries its own total rather than borrowing the summary's.
//
// `reference` is the Razorpay order id, so a mod can paste a line of this
// straight into Razorpay's dashboard search and land on the payment.
async function getRevenueTransactions(userId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const { rows } = await query(
    `select po.category,
            po.amount,
            po.created_at,
            po.razorpay_order_id as reference,
            p.full_name as buyer_name,
            coalesce(b.title, v.title, bb.title,
                     case when po.category = 'donation' then 'Donation'
                          when po.category = 'career_credits' then 'Credits top-up'
                          when po.category = 'book_cart' then 'Book order (delivery)'
                     end) as item_title
     from payment_orders po
     left join profiles p on p.id = po.user_id
     left join books b on b.id = po.reference_id
       and po.category in ('book_purchase', 'book_download')
     left join videos v on v.id = po.reference_id and po.category = 'video_purchase'
     left join book_bundles bb on bb.id = po.reference_id
       and po.category in ('bundle_purchase', 'bundle_download')
     where po.status = 'paid'

     union all

     -- The shop is cash-on-delivery: a mod flips the order to 'paid', so
     -- there is no payment_orders row to union in, only the order itself.
     select 'shop' as category,
            o.total_amount as amount,
            o.created_at,
            null as reference,
            p.full_name as buyer_name,
            coalesce(
              (select string_agg(i.title, ', ') from shop_order_items i where i.order_id = o.id),
              'Shop order'
            ) as item_title
     from shop_orders o
     join profiles p on p.id = o.user_id
     where o.status = 'paid'

     order by created_at desc
     limit 1000`
  );

  const items = rows.map((r) => ({
    category: r.category,
    label: REVENUE_LABELS[r.category] ?? r.category,
    amount: Number(r.amount) || 0,
    buyerName: r.buyer_name || null,
    itemTitle: r.item_title || null,
    reference: r.reference || null,
    paidAt: r.created_at,
  }));

  return json(200, {
    items,
    total: items.reduce((sum, i) => sum + i.amount, 0),
    count: items.length,
  });
}

async function getRevenueDetail(userId, category) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  if (!REVENUE_CATEGORIES.some((c) => c.key === category)) {
    return json(400, { error: 'Unknown category' });
  }

  let rows;
  if (category === 'book_purchase') {
    ({ rows } = await query(
      `select b.title as item_title, p.full_name as buyer_name,
              coalesce(po.amount, b.price) as amount, ba.created_at as purchased_at
       from book_access ba
       join books b on b.id = ba.book_id
       join profiles p on p.id = ba.user_id
       left join payment_orders po on po.category = 'book_purchase' and po.reference_id = ba.book_id
         and po.user_id = ba.user_id and po.status = 'paid'
       where ba.kind = 'purchase'
       order by ba.created_at desc`
    ));
  } else if (category === 'book_download') {
    ({ rows } = await query(
      `select b.title as item_title, p.full_name as buyer_name,
              coalesce(po.amount, b.download_price) as amount, bd.created_at as purchased_at
       from book_downloads bd
       join books b on b.id = bd.book_id
       join profiles p on p.id = bd.user_id
       left join payment_orders po on po.category = 'book_download' and po.reference_id = bd.book_id
         and po.user_id = bd.user_id and po.status = 'paid'
       order by bd.created_at desc`
    ));
  } else if (category === 'bundle_purchase') {
    ({ rows } = await query(
      `select bb.title as item_title, p.full_name as buyer_name,
              coalesce(po.amount, bb.price) as amount, a.created_at as purchased_at
       from book_bundle_access a
       join book_bundles bb on bb.id = a.bundle_id
       join profiles p on p.id = a.user_id
       left join payment_orders po on po.category = 'bundle_purchase' and po.reference_id = a.bundle_id
         and po.user_id = a.user_id and po.status = 'paid'
       order by a.created_at desc`
    ));
  } else if (category === 'bundle_download') {
    ({ rows } = await query(
      `select bb.title as item_title, p.full_name as buyer_name,
              coalesce(po.amount, bb.download_price) as amount, d.created_at as purchased_at
       from book_bundle_downloads d
       join book_bundles bb on bb.id = d.bundle_id
       join profiles p on p.id = d.user_id
       left join payment_orders po on po.category = 'bundle_download' and po.reference_id = d.bundle_id
         and po.user_id = d.user_id and po.status = 'paid'
       order by d.created_at desc`
    ));
  } else if (category === 'video_purchase') {
    ({ rows } = await query(
      `select v.title as item_title, p.full_name as buyer_name,
              coalesce(po.amount, v.price) as amount, va.created_at as purchased_at
       from video_access va
       join videos v on v.id = va.video_id
       join profiles p on p.id = va.user_id
       left join payment_orders po on po.category = 'video_purchase' and po.reference_id = va.video_id
         and po.user_id = va.user_id and po.status = 'paid'
       where va.kind = 'purchase'
       order by va.created_at desc`
    ));
  } else if (category === 'career_credits') {
    ({ rows } = await query(
      `select ('Credits top-up (' || t.credits_added || ' credits)') as item_title,
              p.full_name as buyer_name,
              coalesce(po.amount, round(t.credits_added / :creditsPerRupee, 2)) as amount,
              t.created_at as purchased_at
       from career_planner_topups t
       join profiles p on p.id = t.user_id
       left join payment_orders po
         on po.razorpay_order_id = t.order_id and po.status = 'paid'
       order by t.created_at desc`,
      { creditsPerRupee: CREDITS_PER_RUPEE }
    ));
  } else if (category === 'book_cart') {
    ({ rows } = await query(
      `select coalesce(
                (select string_agg(i.title, ', ') from book_cart_order_items i where i.order_id = o.id),
                'Book order'
              ) as item_title,
              p.full_name as buyer_name, o.total_amount as amount, o.created_at as purchased_at
       from book_cart_orders o
       join profiles p on p.id = o.user_id
       where o.status = 'paid'
       order by o.created_at desc`
    ));
  } else if (category === 'shop') {
    ({ rows } = await query(
      `select coalesce(
                (select string_agg(i.title, ', ') from shop_order_items i where i.order_id = o.id),
                'Shop order'
              ) as item_title,
              p.full_name as buyer_name, o.total_amount as amount, o.created_at as purchased_at
       from shop_orders o
       join profiles p on p.id = o.user_id
       where o.status = 'paid'
       order by o.created_at desc`
    ));
  } else if (category === 'donation') {
    // Here — unlike the public /donations list — the amount is shown:
    // this response is already behind isAdmin, and a revenue screen that
    // couldn't itemise its largest line would be useless.
    ({ rows } = await query(
      `select 'Donation' as item_title, d.donor_name as buyer_name,
              d.amount as amount, d.created_at as purchased_at
       from donations d
       where d.status = 'paid'
       order by d.created_at desc`
    ));
  }

  return json(200, { items: rows });
}

// ---- shop: products / addresses / orders -------------------------------
// New physical-merchandise domain (separate from books/videos/services,
// which are all digital) backing the website's cart + checkout. Mirrors
// the books/gallery upload shape — a mod presigns a cover upload straight
// to S3 under BOOKS_BUCKET, then calls createProduct with the resulting
// key. Delivery addresses are saved per-user (addresses) and an order
// (shop_orders + shop_order_items) snapshots title/price at purchase time
// so a later price or title edit never changes a past order's total.

async function listProducts(userId) {
  const freeForMod = await hasFreeAccess(userId);
  const { rows } = await query(
    `select id, title, description, price, stock, cover_key, category, is_active, created_at
     from products
     where is_active = true
     order by position asc, created_at desc
     limit 500`
  );
  const products = await Promise.all(rows.map(async (r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    price: Number(r.price),
    checkoutPrice: freeForMod ? 0 : Number(r.price),
    stock: Number(r.stock),
    inStock: Number(r.stock) > 0,
    category: r.category,
    coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: r.cover_key }), { expiresIn: 3600 }),
    createdAt: r.created_at,
  })));
  return json(200, { products });
}

async function presignProductUpload(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  if (!BOOKS_BUCKET) throw new Error('BOOKS_BUCKET is not configured');

  const contentType = body.mimeType || 'image/jpeg';
  const ext = contentType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
  const key = `shop-covers/${userId}-${Date.now()}.${ext}`;
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket: BOOKS_BUCKET, Key: key, ContentType: contentType }),
    { expiresIn: 300 }
  );
  return json(200, { key, uploadUrl });
}

async function createProduct(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const category = String(body.category || '').trim() || 'Uncategorized';
  const price = Number(body.price);
  const stock = Number.isFinite(Number(body.stock)) ? Math.max(0, Math.trunc(Number(body.stock))) : 0;
  const coverKey = String(body.coverKey || '').trim();

  if (!title) return json(400, { error: 'Title is required' });
  if (!Number.isFinite(price) || price <= 0) return json(400, { error: 'Enter a valid price' });
  if (!coverKey) return json(400, { error: 'A cover image is required' });

  const { min } = await queryOne('select coalesce(min(position), 0) as min from products');
  const row = await queryOne(
    `insert into products (title, description, category, price, stock, cover_key, created_by, position)
     values (:title, :description, :category, :price, :stock, :coverKey, :userId, :position)
     returning id, created_at`,
    { title, description, category, price, stock, coverKey, userId, position: min - 1 }
  );
  return json(201, { id: row.id, createdAt: row.created_at });
}

async function updateProduct(userId, id, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const sets = [];
  const params = { id };
  const map = {
    title: 'title', description: 'description', category: 'category',
    price: 'price', stock: 'stock', coverKey: 'cover_key', isActive: 'is_active',
  };
  for (const [key, column] of Object.entries(map)) {
    if (key in body) {
      sets.push(`${column} = :${key}`);
      params[key] = body[key];
    }
  }
  if (sets.length === 0) return json(400, { error: 'Nothing to update' });

  await query(`update products set ${sets.join(', ')} where id = :id`, params);
  return json(200, { ok: true });
}

async function deleteProduct(userId, id) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  await query('delete from products where id = :id', { id });
  return json(200, { ok: true });
}

async function listMyAddresses(userId) {
  const { rows } = await query(
    `select id, full_name, phone, line1, line2, city, state, postal_code, country, is_default
     from addresses where user_id = :userId order by is_default desc, created_at desc`,
    { userId }
  );
  return json(200, { addresses: rows });
}

function parseAddressFields(body) {
  const fullName = String(body.fullName || '').trim();
  const phone = String(body.phone || '').trim();
  const line1 = String(body.line1 || '').trim();
  const line2 = String(body.line2 || '').trim();
  const city = String(body.city || '').trim();
  const state = String(body.state || '').trim();
  const postalCode = String(body.postalCode || '').trim();
  const country = String(body.country || 'India').trim();
  if (!fullName || !phone || !line1 || !city || !state || !postalCode) {
    return { error: json(400, { error: 'Name, phone, address line 1, city, state and postal code are required' }) };
  }
  return { fields: { fullName, phone, line1, line2: line2 || null, city, state, postalCode, country } };
}

async function createAddress(userId, body) {
  const { fields, error } = parseAddressFields(body);
  if (error) return error;

  if (body.isDefault) {
    await query('update addresses set is_default = false where user_id = :userId', { userId });
  }
  const row = await queryOne(
    `insert into addresses (user_id, full_name, phone, line1, line2, city, state, postal_code, country, is_default)
     values (:userId, :fullName, :phone, :line1, :line2, :city, :state, :postalCode, :country, :isDefault)
     returning id`,
    { userId, ...fields, isDefault: !!body.isDefault }
  );
  return json(201, { id: row.id });
}

async function updateAddress(userId, id, body) {
  const owner = await queryOne('select user_id from addresses where id = :id', { id });
  if (!owner || owner.user_id !== userId) return json(404, { error: 'Address not found' });

  const { fields, error } = parseAddressFields(body);
  if (error) return error;

  if (body.isDefault) {
    await query('update addresses set is_default = false where user_id = :userId', { userId });
  }
  await query(
    `update addresses set full_name = :fullName, phone = :phone, line1 = :line1, line2 = :line2,
            city = :city, state = :state, postal_code = :postalCode, country = :country,
            is_default = :isDefault
     where id = :id`,
    { id, ...fields, isDefault: !!body.isDefault }
  );
  return json(200, { ok: true });
}

async function deleteAddress(userId, id) {
  await query('delete from addresses where id = :id and user_id = :userId', { id, userId });
  return json(200, { ok: true });
}

// Snapshots each item's title/unit price at order time (so a later catalog
// edit never changes a past order), and decrements stock with an atomic
// `where stock >= :quantity` guard per item so two concurrent checkouts
// can't both oversell the last unit. The RDS Data API has no cross-
// statement transaction here (unlike every other purchase flow in this
// file, which only ever does one insert-once row), so a mid-order stock
// failure best-effort restores whatever earlier items in the same order
// already had stock deducted, rather than leaving a partially-decremented
// catalog behind.
async function placeOrder(userId, body) {
  const addressId = String(body.addressId || '');
  const items = Array.isArray(body.items) ? body.items : [];
  if (!addressId) return json(400, { error: 'addressId is required' });
  if (items.length === 0) return json(400, { error: 'Cart is empty' });

  const address = await queryOne('select id from addresses where id = :id and user_id = :userId', { id: addressId, userId });
  if (!address) return json(400, { error: 'Delivery address not found' });

  const freeForMod = await hasFreeAccess(userId);
  const decremented = [];
  let orderItems = [];
  try {
    for (const item of items) {
      const quantity = Math.trunc(Number(item.quantity));
      if (!item.productId || !Number.isFinite(quantity) || quantity <= 0) {
        return json(400, { error: 'Each item needs a productId and a positive quantity' });
      }
      const product = await queryOne('select id, title, price, is_active from products where id = :id', { id: item.productId });
      if (!product || !product.is_active) return json(400, { error: 'A product in your cart is no longer available' });

      const { numberOfRecordsUpdated } = await query(
        'update products set stock = stock - :quantity where id = :id and stock >= :quantity',
        { id: product.id, quantity }
      );
      if (numberOfRecordsUpdated === 0) {
        return json(409, { error: `Not enough stock left for "${product.title}"` });
      }
      decremented.push({ id: product.id, quantity });
      orderItems.push({ productId: product.id, title: product.title, unitPrice: freeForMod ? 0 : Number(product.price), quantity });
    }

    const totalAmount = orderItems.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
    const order = await queryOne(
      `insert into shop_orders (user_id, address_id, total_amount) values (:userId, :addressId, :totalAmount)
       returning id, created_at`,
      { userId, addressId, totalAmount }
    );
    await Promise.all(
      orderItems.map((i) => query(
        `insert into shop_order_items (order_id, product_id, title, unit_price, quantity)
         values (:orderId, :productId, :title, :unitPrice, :quantity)`,
        { orderId: order.id, ...i }
      ))
    );
    return json(201, { id: order.id, totalAmount, createdAt: order.created_at });
  } catch (err) {
    await Promise.all(
      decremented.map((d) => query('update products set stock = stock + :quantity where id = :id', d))
    );
    throw err;
  }
}

async function listMyOrders(userId) {
  const { rows: orders } = await query(
    `select o.id, o.status, o.total_amount, o.created_at,
            a.full_name, a.phone, a.line1, a.line2, a.city, a.state, a.postal_code, a.country
     from shop_orders o join addresses a on a.id = o.address_id
     where o.user_id = :userId order by o.created_at desc limit 200`,
    { userId }
  );
  const { rows: items } = orders.length
    ? await query(
        `select order_id, title, unit_price, quantity from shop_order_items
         where order_id in (select id from shop_orders where user_id = :userId)`,
        { userId }
      )
    : { rows: [] };
  return json(200, {
    orders: orders.map((o) => ({
      id: o.id,
      status: o.status,
      totalAmount: Number(o.total_amount),
      createdAt: o.created_at,
      address: {
        fullName: o.full_name, phone: o.phone, line1: o.line1, line2: o.line2,
        city: o.city, state: o.state, postalCode: o.postal_code, country: o.country,
      },
      items: items.filter((i) => i.order_id === o.id).map((i) => ({
        title: i.title, unitPrice: Number(i.unit_price), quantity: i.quantity,
      })),
    })),
  });
}

async function listAllOrdersAdmin(userId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const { rows } = await query(
    `select o.id, o.status, o.total_amount, o.created_at, p.full_name as buyer_name
     from shop_orders o join profiles p on p.id = o.user_id
     order by o.created_at desc limit 500`
  );
  return json(200, { orders: rows.map((r) => ({ id: r.id, status: r.status, totalAmount: Number(r.total_amount), createdAt: r.created_at, buyerName: r.buyer_name })) });
}

async function updateOrderStatusAdmin(userId, id, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const status = String(body.status || '');
  if (!['placed', 'confirmed', 'shipped', 'delivered', 'cancelled'].includes(status)) {
    return json(400, { error: 'Invalid status' });
  }
  await query('update shop_orders set status = :status, updated_at = now() where id = :id', { id, status });
  return json(200, { ok: true });
}

// ---- router -----------------------------------------------------------

// ---- Cognito custom-auth triggers ----------------------------------------
//
// This function is wired to the user pool's DefineAuthChallenge,
// CreateAuthChallenge and VerifyAuthChallengeResponse triggers as well as to
// API Gateway. One function rather than two on purpose: these triggers need
// to read password_reset_codes, which means the database access this one
// already has, and a second function would need its own role, its own
// deployment and a shared secret between them purely to ask a question this
// one can answer directly.
//
// They exist for one case: signing in someone who proved control of their
// email with an OTP but gave no password — "Skip for now" in the
// forgot-password dialog, where the point is that their password stays as
// it was. Cognito will not issue tokens without a credential, and the only
// credential available there is the OTP, so the OTP becomes the challenge
// answer.
//
// Only AuthFlow=CUSTOM_AUTH reaches these. /auth/signin uses
// ADMIN_USER_PASSWORD_AUTH and /auth/refresh REFRESH_TOKEN_AUTH; neither
// passes through here, so ordinary sign-in is unaffected by their existence.
async function handleCognitoTrigger(event) {
  switch (event.triggerSource) {
    case 'DefineAuthChallenge_Authentication': {
      const session = event.request.session ?? [];
      if (session.length === 0) {
        event.response.challengeName = 'CUSTOM_CHALLENGE';
        event.response.issueTokens = false;
        event.response.failAuthentication = false;
        return event;
      }
      const [first] = session;
      // Exactly one attempt. The caller is the API Lambda handing back a
      // code it has already checked, so a legitimate exchange never needs a
      // retry, and allowing one would turn this into an oracle worth
      // hammering.
      const ok = session.length === 1
        && first.challengeName === 'CUSTOM_CHALLENGE'
        && first.challengeResult === true;
      event.response.issueTokens = ok;
      event.response.failAuthentication = !ok;
      return event;
    }

    case 'CreateAuthChallenge_Authentication':
      // These must be non-empty. Cognito treats a challenge carrying no
      // parameters as malformed and fails the whole flow with a flat
      // NotAuthorizedException ("Incorrect username or password") from
      // AdminInitiateAuth — before VerifyAuthChallengeResponse is ever
      // reached, which makes it look like a credential problem rather than
      // a trigger one.
      //
      // Neither field carries the answer: it is the OTP, and it is checked
      // against password_reset_codes in the verify step below. Anything put
      // in privateChallengeParameters would only be a second copy of
      // something the database already holds, so this says what the
      // challenge *is*, not what would satisfy it.
      event.response.publicChallengeParameters = { challenge: 'reset_otp' };
      event.response.privateChallengeParameters = { challenge: 'reset_otp' };
      event.response.challengeMetadata = 'RESET_OTP';
      return event;

    case 'VerifyAuthChallengeResponse_Authentication': {
      event.response.answerCorrect = false;
      // Cognito reports an unknown username rather than failing, and a
      // challenge must never be honoured for one.
      if (event.request.userNotFound) return event;

      const email = String(event.request.userAttributes?.email || '').trim().toLowerCase();
      const answer = String(event.request.challengeAnswer || '').trim();
      if (!email || !answer) return event;

      const row = await queryOne(
        'select * from password_reset_codes where email = :email', { email }
      );
      // `verified` is the real gate: it is only ever set by
      // /auth/forgot-password/verify, which is where attempts are counted
      // and capped. An unverified row cannot buy a session here no matter
      // what answer is supplied.
      if (!row || !row.verified) return event;
      if (row.attempts >= MAX_OTP_ATTEMPTS) return event;
      if (new Date(row.expires_at) < new Date()) return event;

      if (row.code_hash !== hashOtp(answer)) {
        // Counted here too, not just in /verify. Without this the trigger
        // would be an unthrottled guessing oracle against an already
        // verified row for the length of its TTL.
        await query(
          'update password_reset_codes set attempts = attempts + 1 where email = :email',
          { email }
        );
        return event;
      }

      event.response.answerCorrect = true;
      return event;
    }

    default:
      // Not a flow this function answers for. Returning the event untouched
      // leaves Cognito's own decision in place rather than approving
      // anything by accident.
      return event;
  }
}

export const handler = async (event) => {
  // Cognito triggers and API Gateway requests arrive at the same function;
  // only the former carry triggerSource, and they expect the event back
  // rather than an HTTP response.
  if (event.triggerSource) return await handleCognitoTrigger(event);

  const method = event.requestContext?.http?.method ?? 'GET';
  const path = (event.rawPath ?? '/').replace(/\/+$/, '') || '/';
  const claims = event.requestContext?.authorizer?.jwt?.claims ?? {};
  const userId = claims.sub;
  const email = claims.email;
  const qs = event.queryStringParameters ?? {};
  const body = event.body ? JSON.parse(event.body) : {};

  // CORS preflight — API Gateway layers the actual Access-Control-* headers
  // on top of whatever status this returns, based on the API's CORS config.
  if (method === 'OPTIONS') return { statusCode: 200, body: '' };

  try {
    // Hit by the splash screen (see IntroAnimation/App.js) to confirm the
    // AWS database is actually reachable before letting the app in — a
    // trivial query rather than just returning 200, since API Gateway/
    // Lambda being up says nothing about Aurora (which auto-pauses and can
    // take several seconds to resume on a cold request).
    if (path === '/health' && method === 'GET') {
      await query('select 1');
      return json(200, { ok: true });
    }

    if (path === '/privacy-policy' && method === 'GET') return html(200, getPrivacyPolicyHtml());
    if (path === '/terms-and-conditions' && method === 'GET') return html(200, getTermsHtml());

    if (path === '/auth/signup' && method === 'POST') return await signUp(body);
    if (path === '/auth/signin' && method === 'POST') return await signIn(body);
    if (path === '/auth/refresh' && method === 'POST') return await refreshSession(body);
    if (path === '/auth/forgot-password/request' && method === 'POST') return await requestPasswordReset(body);
    if (path === '/auth/forgot-password/verify' && method === 'POST') return await verifyPasswordResetCode(body);
    if (path === '/auth/forgot-password/reset' && method === 'POST') return await resetPasswordWithCode(body);
    if (path === '/auth/forgot-password/session' && method === 'POST') return await sessionFromResetCode(body);

    // Public like the /auth/* routes above — the sign-up form's school
    // picker needs this before an account (let alone a session) exists.
    // Creating/managing schools is mod-only now (see /admin/schools
    // below), so there's no public POST here any more.
    if (path === '/schools' && method === 'GET') return await searchSchools(qs);

    // Public: the donate page shows the running total to anyone, signed
    // in or not. `userId` is passed through only so a mod reading it
    // also gets the donor list and the settings behind it — for everyone
    // else it is undefined and listDonations treats them as a visitor.
    if (path === '/donations' && method === 'GET') return await listDonations();

    // Public browsing. Anyone may look at the library, the shelf of
    // bundles, the gallery and the video list without an account — these
    // rows carry covers, titles, categories and prices only. Everything
    // that *consumes* the content (openBook, downloadBook, openVideo)
    // stays behind the gate below, so a visitor sees what is on offer and
    // is asked to sign in at the moment they try to read/download/watch.
    //
    // Served on their own /public/* paths rather than opening up /books
    // and friends directly, because auth is decided per route at the API
    // Gateway: ANY /{proxy+} carries the JWT authorizer, and a route with
    // AuthorizationType NONE gets no authorizer context at all. Making
    // /books public would therefore blank out claims.sub for *signed-in*
    // callers too and silently strip every per-user flag (hasAccess,
    // freeForMod, gift prices) from the response. Keeping the two apart
    // leaves the authenticated routes byte-for-byte as they were.
    //
    // userId is deliberately not forwarded: these paths are reachable
    // without a verified token, so anything it said could not be trusted.
    if (path === '/public/gallery/photos' && method === 'GET') return await listGalleryPhotos();
    if (path === '/public/books' && method === 'GET') return await listBooks(undefined);
    if (path === '/public/book-bundles' && method === 'GET') return await listBundles(undefined);
    if (path === '/public/videos' && method === 'GET') return await listVideos(undefined);
    // Same deal: browsing what's on offer (what a service does, an event's
    // title/description/deadline/type) needs no account. Registering for a
    // service and submitting an event form both still require userId further
    // down, so a visitor is only asked to sign in at that point.
    if (path === '/public/services' && method === 'GET') return await listServices(undefined);
    if (path === '/public/events' && method === 'GET') return await listEvents(undefined);

    if (!userId) return json(401, { error: 'Unauthorized' });

    if (path === '/profile' && method === 'GET') return await getProfile(userId);
    if (path === '/profile' && method === 'POST') return await createProfile(userId, email, body);
    if (path === '/profile' && method === 'PATCH') return await patchProfile(userId, body);
    if (path === '/profile/avatar-photo' && method === 'POST') return await uploadProfilePhoto(userId, body.base64, body.mimeType);

    if (path === '/streak' && method === 'GET') return await getStreak(userId);
    if (path === '/streak/win' && method === 'POST') return await recordWin(userId);

    if (path === '/strict-mode-apps' && method === 'GET') return await getStrictModeApps(userId);
    if (path === '/strict-mode-apps' && method === 'POST') return await addStrictModeApp(userId, body);
    let m = path.match(/^\/strict-mode-apps\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateStrictModeApp(userId, m[1], body);
    if (m && method === 'DELETE') return await deleteStrictModeApp(userId, m[1]);

    if (path === '/strict-mode-pin' && method === 'GET') return await getStrictModePin(userId);
    if (path === '/strict-mode-pin' && method === 'PUT') return await setStrictModePin(userId, body.pin);
    if (path === '/strict-mode-pin/verify' && method === 'POST') return await verifyStrictModePin(userId, body.pin);

    if (path === '/users' && method === 'GET') return await listUsers(qs);
    m = path.match(/^\/users\/([^/]+)\/profile$/);
    if (m && method === 'GET') return await getUserProfile(userId, m[1]);

    if (path === '/admin/users' && method === 'GET') return await listAdminUsers(userId, qs);
    m = path.match(/^\/admin\/users\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateUserRole(userId, m[1], body);
    if (m && method === 'DELETE') return await deleteAdminUser(userId, m[1]);
    m = path.match(/^\/admin\/users\/([^/]+)\/restriction$/);
    if (m && method === 'PATCH') return await updateUserRestriction(userId, m[1], body);

    if (path === '/admin/tutor-requests' && method === 'GET') return await listTutorRequests(userId);
    m = path.match(/^\/admin\/tutor-requests\/([^/]+)$/);
    if (m && method === 'PATCH') return await reviewTutorRequest(userId, m[1], body);

    if (path === '/admin/schools' && method === 'GET') return await listAdminSchools(userId, qs);
    if (path === '/admin/schools' && method === 'POST') return await createSchoolAdmin(userId, body);
    m = path.match(/^\/admin\/schools\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateSchoolAdmin(userId, m[1], body);
    if (m && method === 'DELETE') return await deleteSchoolAdmin(userId, m[1]);
    m = path.match(/^\/admin\/schools\/([^/]+)\/aliases$/);
    if (m && method === 'POST') return await addSchoolAlias(userId, m[1], body);
    m = path.match(/^\/admin\/schools\/([^/]+)\/aliases\/([^/]+)$/);
    if (m && method === 'DELETE') return await deleteSchoolAlias(userId, m[1], m[2]);

    if (path === '/gallery/photos' && method === 'GET') return await listGalleryPhotos();
    if (path === '/gallery/photos' && method === 'POST') return await uploadGalleryPhoto(userId, body);
    if (path === '/gallery/photos/reorder' && method === 'POST') return await reorderGalleryPhotos(userId, body);
    m = path.match(/^\/gallery\/photos\/([^/]+)$/);
    if (m && method === 'DELETE') return await deleteGalleryPhoto(userId, m[1]);

    if (path === '/books' && method === 'GET') return await listBooks(userId);
    if (path === '/books' && method === 'POST') return await uploadBook(userId, body);
    if (path === '/books/categories' && method === 'GET') return await listBookCategories();
    if (path === '/books/categories/rename' && method === 'POST') return await renameBookCategory(userId, body);
    if (path === '/books/presign' && method === 'POST') return await presignBookUpload(userId, body);
    if (path === '/books/reorder' && method === 'POST') return await reorderBooks(userId, body);
    if (path === '/books/cart-order' && method === 'POST') return await createBookCartOrder(userId, body);
    if (path === '/books/cart-verify' && method === 'POST') return await verifyBookCartOrder(userId, body);
    if (path === '/books/cart-orders' && method === 'GET') return await listMyBookCartOrders(userId);
    if (path === '/redeem-codes' && method === 'POST') return await createRedeemCode(userId, body);
    m = path.match(/^\/books\/([^/]+)\/order$/);
    if (m && method === 'POST') return await createBookOrder(userId, m[1]);
    m = path.match(/^\/books\/([^/]+)\/verify$/);
    if (m && method === 'POST') return await verifyBookPurchase(userId, m[1], body);
    // Play Billing counterparts of the two routes above, used by the
    // Android app; the Razorpay pair stays for the web app.
    m = path.match(/^\/books\/([^/]+)\/play-order$/);
    if (m && method === 'POST') return await createBookPlayOrder(userId, m[1]);
    m = path.match(/^\/books\/([^/]+)\/play-verify$/);
    if (m && method === 'POST') return await verifyBookPlayPurchase(userId, m[1], body);
    m = path.match(/^\/books\/([^/]+)\/open$/);
    if (m && method === 'POST') return await openBook(userId, m[1], body);
    m = path.match(/^\/books\/([^/]+)\/download-order$/);
    if (m && method === 'POST') return await createBookDownloadOrder(userId, m[1]);
    m = path.match(/^\/books\/([^/]+)\/download-verify$/);
    if (m && method === 'POST') return await verifyBookDownload(userId, m[1], body);
    m = path.match(/^\/books\/([^/]+)\/play-download-order$/);
    if (m && method === 'POST') return await createBookDownloadPlayOrder(userId, m[1]);
    m = path.match(/^\/books\/([^/]+)\/play-download-verify$/);
    if (m && method === 'POST') return await verifyBookDownloadPlayPurchase(userId, m[1], body);
    m = path.match(/^\/books\/([^/]+)\/download$/);
    if (m && method === 'POST') return await downloadBook(userId, m[1], body);
    m = path.match(/^\/books\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateBook(userId, m[1], body);
    if (m && method === 'DELETE') return await deleteBook(userId, m[1]);

    // Bundles are matched before the /books/:id catch-all above would ever
    // see them (different prefix), and listed before the :id routes here
    // so '/book-bundles' is never read as a bundle id.
    if (path === '/book-bundles' && method === 'GET') return await listBundles(userId);
    if (path === '/book-bundles' && method === 'POST') return await createBundle(userId, body);
    m = path.match(/^\/book-bundles\/([^/]+)\/order$/);
    if (m && method === 'POST') return await createBundleOrder(userId, m[1], 'purchase');
    m = path.match(/^\/book-bundles\/([^/]+)\/verify$/);
    if (m && method === 'POST') return await verifyBundleOrder(userId, m[1], 'purchase', body);
    m = path.match(/^\/book-bundles\/([^/]+)\/download-order$/);
    if (m && method === 'POST') return await createBundleOrder(userId, m[1], 'download');
    m = path.match(/^\/book-bundles\/([^/]+)\/download-verify$/);
    if (m && method === 'POST') return await verifyBundleOrder(userId, m[1], 'download', body);
    // Play Billing counterparts of the four routes above, used by the
    // Android app; the Razorpay pairs stay for the web app.
    m = path.match(/^\/book-bundles\/([^/]+)\/play-order$/);
    if (m && method === 'POST') return await createBundlePlayOrder(userId, m[1], 'purchase');
    m = path.match(/^\/book-bundles\/([^/]+)\/play-verify$/);
    if (m && method === 'POST') return await verifyBundlePlayPurchase(userId, m[1], 'purchase', body);
    m = path.match(/^\/book-bundles\/([^/]+)\/play-download-order$/);
    if (m && method === 'POST') return await createBundlePlayOrder(userId, m[1], 'download');
    m = path.match(/^\/book-bundles\/([^/]+)\/play-download-verify$/);
    if (m && method === 'POST') return await verifyBundlePlayPurchase(userId, m[1], 'download', body);
    m = path.match(/^\/book-bundles\/([^/]+)$/);
    if (m && method === 'DELETE') return await deleteBundle(userId, m[1]);

    if (path === '/videos' && method === 'GET') return await listVideos(userId);
    if (path === '/videos' && method === 'POST') return await createVideo(userId, body);
    if (path === '/videos/categories' && method === 'GET') return await listVideoCategories();
    if (path === '/videos/categories/rename' && method === 'POST') return await renameVideoCategory(userId, body);
    if (path === '/videos/presign' && method === 'POST') return await presignVideoUpload(userId, body);
    m = path.match(/^\/videos\/([^/]+)\/order$/);
    if (m && method === 'POST') return await createVideoOrder(userId, m[1]);
    m = path.match(/^\/videos\/([^/]+)\/verify$/);
    if (m && method === 'POST') return await verifyVideoPurchase(userId, m[1], body);
    m = path.match(/^\/videos\/([^/]+)\/play-order$/);
    if (m && method === 'POST') return await createVideoPlayOrder(userId, m[1]);
    m = path.match(/^\/videos\/([^/]+)\/play-verify$/);
    if (m && method === 'POST') return await verifyVideoPlayPurchase(userId, m[1], body);
    m = path.match(/^\/videos\/([^/]+)\/open$/);
    if (m && method === 'POST') return await openVideo(userId, m[1]);
    m = path.match(/^\/videos\/([^/]+)\/clips$/);
    if (m && method === 'GET') return await listVideoClipsForAdmin(userId, m[1]);
    m = path.match(/^\/videos\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateVideo(userId, m[1], body);
    if (m && method === 'DELETE') return await deleteVideo(userId, m[1]);

    if (path === '/donations/settings' && method === 'GET') return await getDonationAdmin(userId);
    if (path === '/donations/settings' && method === 'PATCH') return await updateDonationSettings(userId, body);
    if (path === '/donations/order' && method === 'POST') return await createDonationOrder(userId, body);
    if (path === '/donations/verify' && method === 'POST') return await verifyDonation(userId, body);

    if (path === '/services' && method === 'GET') return await listServices(userId);
    if (path === '/services' && method === 'POST') return await createService(userId, body);
    if (path === '/services/presign' && method === 'POST') return await presignServiceUpload(userId, body);
    if (path === '/services/reorder' && method === 'POST') return await reorderServices(userId, body);
    m = path.match(/^\/services\/([^/]+)\/register$/);
    if (m && method === 'POST') return await registerForService(userId, m[1]);
    if (m && method === 'DELETE') return await unregisterFromService(userId, m[1]);
    m = path.match(/^\/services\/([^/]+)\/registrations$/);
    if (m && method === 'GET') return await listServiceRegistrations(userId, m[1]);
    m = path.match(/^\/services\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateService(userId, m[1], body);
    if (m && method === 'DELETE') return await deleteService(userId, m[1]);

    if (path === '/events' && method === 'GET') return await listEvents(userId);
    if (path === '/events' && method === 'POST') return await createEvent(userId, body);
    if (path === '/events/presign' && method === 'POST') return await presignEventUpload(userId, body);
    m = path.match(/^\/events\/([^/]+)\/submit$/);
    if (m && method === 'POST') return await submitEventForm(userId, m[1], body);
    m = path.match(/^\/events\/([^/]+)\/submissions$/);
    if (m && method === 'GET') return await listEventSubmissions(userId, m[1]);
    m = path.match(/^\/events\/([^/]+)\/survey-results$/);
    if (m && method === 'GET') return await getEventSurveyResults(userId, m[1]);
    m = path.match(/^\/events\/([^/]+)\/run$/);
    if (m && method === 'POST') return await runEvent(userId, m[1], body);
    m = path.match(/^\/events\/([^/]+)\/leaderboard$/);
    if (m && method === 'PATCH') return await setEventLeaderboardPublished(userId, m[1], body);
    if (m && method === 'GET') return await getEventLeaderboard(userId, m[1]);
    m = path.match(/^\/events\/([^/]+)\/my-result$/);
    if (m && method === 'GET') return await getMyEventResult(userId, m[1]);
    m = path.match(/^\/events\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateEvent(userId, m[1], body);
    if (m && method === 'DELETE') return await deleteEvent(userId, m[1]);

    if (path === '/shop/products' && method === 'GET') return await listProducts(userId);
    if (path === '/shop/products' && method === 'POST') return await createProduct(userId, body);
    if (path === '/shop/products/presign' && method === 'POST') return await presignProductUpload(userId, body);
    m = path.match(/^\/shop\/products\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateProduct(userId, m[1], body);
    if (m && method === 'DELETE') return await deleteProduct(userId, m[1]);

    if (path === '/shop/addresses' && method === 'GET') return await listMyAddresses(userId);
    if (path === '/shop/addresses' && method === 'POST') return await createAddress(userId, body);
    m = path.match(/^\/shop\/addresses\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateAddress(userId, m[1], body);
    if (m && method === 'DELETE') return await deleteAddress(userId, m[1]);

    if (path === '/shop/orders' && method === 'GET') return await listMyOrders(userId);
    if (path === '/shop/orders' && method === 'POST') return await placeOrder(userId, body);
    if (path === '/admin/shop/orders' && method === 'GET') return await listAllOrdersAdmin(userId);
    m = path.match(/^\/admin\/shop\/orders\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateOrderStatusAdmin(userId, m[1], body);

    if (path === '/notifications' && method === 'GET') return await listNotifications(userId);
    if (path === '/notifications' && method === 'POST') return await sendNotification(userId, body);
    if (path === '/notifications' && method === 'DELETE') return await clearAllNotifications(userId);
    if (path === '/notifications/sent' && method === 'GET') return await listSentNotifications(userId);
    m = path.match(/^\/notifications\/([^/]+)\/read$/);
    if (m && method === 'POST') return await markNotificationRead(userId, m[1]);
    m = path.match(/^\/notifications\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateNotification(userId, m[1], body);
    if (m && method === 'DELETE') return await deleteNotification(userId, m[1]);

    if (path === '/home-banner' && method === 'GET') return await getHomeBanner();
    if (path === '/home-banner' && method === 'POST') return await createHomeBanner(userId, body);
    if (path === '/home-banner' && method === 'DELETE') return await deleteHomeBanner(userId);
    if (path === '/admin/home-banner' && method === 'GET') return await getHomeBannerAdmin(userId);

    if (path === '/quote-of-day' && method === 'GET') return await getQuoteOfDay();
    if (path === '/director-quotes' && method === 'GET') return await listMyDirectorQuotes(userId);
    if (path === '/director-quotes' && method === 'POST') return await createDirectorQuote(userId, body);
    m = path.match(/^\/director-quotes\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateDirectorQuote(userId, m[1], body);
    if (m && method === 'DELETE') return await deleteDirectorQuote(userId, m[1]);

    if (path === '/consult-requests' && method === 'GET') return await listConsultRequests(userId);
    if (path === '/consult-requests' && method === 'POST') return await createConsultRequest(userId, body);
    m = path.match(/^\/consult-requests\/([^/]+)\/clear$/);
    if (m && method === 'POST') return await clearConsultRequest(userId, m[1]);

    if (path === '/suggestions' && method === 'GET') return await listSuggestions(userId);
    if (path === '/suggestions' && method === 'POST') return await createSuggestion(userId, body);
    m = path.match(/^\/suggestions\/([^/]+)\/clear$/);
    if (m && method === 'POST') return await clearSuggestion(userId, m[1]);

    if (path === '/reports' && method === 'POST') return await createReport(userId, body);
    if (path === '/admin/reports' && method === 'GET') return await listReports(userId);
    m = path.match(/^\/admin\/reports\/([^/]+)\/clear$/);
    if (m && method === 'POST') return await clearReport(userId, m[1]);

    if (path === '/account/delete' && method === 'POST') return await deleteAccount(userId, email, body.password);
    if (path === '/account/change-password' && method === 'POST') return await changePassword(email, body);

    if (path === '/career-planner/status' && method === 'GET') return await getCareerPlannerStatus(userId);
    if (path === '/career-planner/generate' && method === 'POST') return await generateCareerPlan(userId, body);
    if (path === '/career-planner/history' && method === 'GET') return await getCareerPlannerHistory(userId);
    if (path === '/career-planner/credits/order' && method === 'POST') return await createCareerPlannerCreditsOrder(userId, body);
    if (path === '/career-planner/credits/verify' && method === 'POST') return await verifyCareerPlannerCreditsPurchase(userId, body);
    if (path === '/career-planner/credits/play-order' && method === 'POST') return await createCareerPlannerCreditsPlayOrder(userId, body);
    if (path === '/career-planner/credits/play-verify' && method === 'POST') return await verifyCareerPlannerCreditsPlayPurchase(userId, body);
    if (path === '/admin/play/sync' && method === 'POST') return await syncPlayCatalogAll(userId);
    if (path === '/admin/career-planner/gifts' && method === 'POST') return await postCareerPlannerGift(userId, body);
    if (path === '/career-planner/gifts/pending' && method === 'GET') return await getPendingCareerPlannerGift(userId);
    m = path.match(/^\/career-planner\/gifts\/([^/]+)\/claim$/);
    if (m && method === 'POST') return await claimCareerPlannerGift(userId, m[1]);
    if (path === '/admin/content-gifts' && method === 'POST') return await postContentGift(userId, body);

    if (path === '/admin/gemini-quota' && method === 'GET') return await getGeminiQuota(userId);
    if (path === '/admin/gemini-quota' && method === 'PATCH') return await updateGeminiQuota(userId, body);

    if (path === '/admin/aws-usage' && method === 'GET') return await getAwsUsage(userId);
    if (path === '/admin/aws-budget' && method === 'PATCH') return await updateAwsBudget(userId, body);

    if (path === '/admin/revenue' && method === 'GET') return await getRevenueSummary(userId);
    // Ahead of the /:category match below, which would otherwise swallow
    // 'transactions' and answer 'Unknown category'.
    if (path === '/admin/revenue/transactions' && method === 'GET') return await getRevenueTransactions(userId);
    m = path.match(/^\/admin\/revenue\/([^/]+)$/);
    if (m && method === 'GET') return await getRevenueDetail(userId, m[1]);

    return json(404, { error: 'Not found' });
  } catch (err) {
    console.error(err);
    return json(500, { error: 'Internal error' });
  }
};
