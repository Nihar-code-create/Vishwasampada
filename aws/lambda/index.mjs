import crypto from 'node:crypto';
import { query, queryOne } from './db.mjs';
import {
  CognitoIdentityProviderClient,
  AdminInitiateAuthCommand,
  AdminDeleteUserCommand,
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const cognito = new CognitoIdentityProviderClient({});
const s3 = new S3Client({});
const TUTOR_ID_BUCKET = process.env.TUTOR_ID_BUCKET;
const GALLERY_BUCKET = process.env.GALLERY_BUCKET;
const BOOKS_BUCKET = process.env.BOOKS_BUCKET;
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID;
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;

const ASSIGNABLE_ROLES = ['member', 'mod', 'teacher', 'student', 'cap_tutor', 'team_member'];
const OCCUPATIONS = ['teacher', 'student', 'school_staff', 'cap_tutor', 'other'];

function json(status, body) {
  return { statusCode: status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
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

// Mods and team members both handle Consult Psychologist requests; a team
// member otherwise has the same features as a plain member.
async function isTeamMemberOrMod(userId) {
  const row = await queryOne('select role from profiles where id = :id', { id: userId });
  if (!row) return false;
  const role = String(row.role).toLowerCase();
  return role === 'mod' || role === 'team_member';
}

// ---- route handlers -------------------------------------------------

async function getProfile(userId) {
  const row = await queryOne(
    `select id, full_name, role, pfp_number, pfp_key, mobile_number, country, state, city, strict_mode_enabled,
            occupation, school_name, school_class, roll_number, tutor_status, is_public
     from profiles where id = :id`,
    { id: userId }
  );
  if (!row) return json(404, { error: 'Profile not found' });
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

  const canSeeFull = row.is_public || targetId === userId || (await isAdmin(userId));
  if (!canSeeFull) {
    return json(200, { profile: { id: row.id, fullName: row.full_name, pfpNumber: row.pfp_number, pfpUrl, isPublic: false } });
  }
  return json(200, {
    profile: {
      id: row.id,
      fullName: row.full_name,
      pfpNumber: row.pfp_number,
      pfpUrl,
      mobileNumber: row.mobile_number,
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

async function patchProfile(userId, body) {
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
    schoolName: 'school_name',
    schoolClass: 'school_class',
    rollNumber: 'roll_number',
    isPublic: 'is_public',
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
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const search = (qs?.query || '').trim();
  const { rows } = search
    ? await query(
        `select u.id, u.email, p.full_name, p.role, p.pfp_number, p.pfp_key, p.mobile_number, p.country, p.state, p.city
         from users u join profiles p on p.id = u.id
         where p.full_name ilike :q or u.email ilike :q
         order by p.full_name asc limit 500`,
        { q: `%${search}%` }
      )
    : await query(
        `select u.id, u.email, p.full_name, p.role, p.pfp_number, p.pfp_key, p.mobile_number, p.country, p.state, p.city
         from users u join profiles p on p.id = u.id
         order by p.full_name asc limit 500`
      );
  return json(200, { users: await withPfpUrls(rows) });
}

async function updateUserRole(userId, targetId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const role = String(body.role || '').trim().toLowerCase();
  if (!ASSIGNABLE_ROLES.includes(role)) return json(400, { error: 'Invalid role' });
  await query('update profiles set role = :role where id = :id', { role, id: targetId });
  return json(200, { ok: true });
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
  const { rows: notifications } = await query(
    `select id, message, created_at, recipient_id, sender_id from notifications
     where recipient_id is null or recipient_id = :id
     order by created_at desc limit 100`,
    { id: userId }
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
  await query('insert into notifications (sender_id, recipient_id, message) values (:sender, :recipient, :message)', {
    sender: userId, recipient: body.recipientId ?? null, message: body.message,
  });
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

// Any signed-in user can view the gallery; only a mod can add to or remove
// from it (see isAdmin — mods are the only role that gate holds true for).
async function listGalleryPhotos() {
  const { rows } = await query(
    `select id, s3_key, uploaded_by, created_at from gallery_photos order by created_at desc limit 200`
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
  const row = await queryOne(
    `insert into gallery_photos (s3_key, uploaded_by) values (:key, :userId)
     returning id, s3_key, uploaded_by, created_at`,
    { key, userId }
  );
  const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: GALLERY_BUCKET, Key: row.s3_key }), { expiresIn: 3600 });
  return json(201, { photo: { id: row.id, uploadedBy: row.uploaded_by, createdAt: row.created_at, url } });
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

// Any signed-in user can browse books; only a mod can upload one (see
// isAdmin). access_count/has_access are derived from book_access so every
// user sees how many people bought/read a book, and whether they themselves
// already have access to it.
async function listBooks(userId) {
  const { rows } = await query(
    `select b.id, b.title, b.description, b.language, b.is_free, b.price, b.cover_key, b.created_at, b.uploaded_by,
            count(ba.user_id) as access_count,
            bool_or(ba.user_id = :userId) as has_access
     from books b
     left join book_access ba on ba.book_id = b.id
     group by b.id
     order by b.created_at desc
     limit 200`,
    { userId }
  );
  const books = await Promise.all(rows.map(async (r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    language: r.language,
    isFree: r.is_free,
    price: r.price == null ? null : Number(r.price),
    coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: r.cover_key }), { expiresIn: 3600 }),
    createdAt: r.created_at,
    uploadedBy: r.uploaded_by,
    accessCount: Number(r.access_count) || 0,
    hasAccess: !!r.has_access,
  })));
  return json(200, { books });
}

// Neither the PDF (up to 25 MB) nor the cover image ever pass through
// Lambda — well past the ~6 MB synchronous Lambda payload limit for the
// PDF, and just for consistency for the cover — the client PUTs both
// straight to S3 using these presigned URLs, then calls uploadBook with
// the resulting keys to create the DB row.
async function presignBookUpload(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  if (!BOOKS_BUCKET) throw new Error('BOOKS_BUCKET is not configured');

  const isCover = body.kind === 'cover';
  const contentType = isCover ? (body.mimeType || 'image/jpeg') : 'application/pdf';
  const ext = isCover ? (contentType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg') : 'pdf';
  const prefix = isCover ? 'book-covers' : 'books';
  const key = `${prefix}/${userId}-${Date.now()}.${ext}`;
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket: BOOKS_BUCKET, Key: key, ContentType: contentType }),
    { expiresIn: 300 }
  );
  return json(200, { key, uploadUrl });
}

async function uploadBook(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const language = String(body.language || '').trim();
  const isFree = !!body.isFree;
  const price = isFree ? null : Number(body.price);
  const key = String(body.s3Key || '').trim();
  const coverKey = String(body.coverKey || '').trim();

  if (!title) return json(400, { error: 'Title is required' });
  if (!language) return json(400, { error: 'Language is required' });
  if (!isFree && (!Number.isFinite(price) || price <= 0)) return json(400, { error: 'Enter a valid price' });
  if (!key) return json(400, { error: 'A PDF file is required' });
  if (!coverKey) return json(400, { error: 'A cover image is required' });

  const row = await queryOne(
    `insert into books (title, description, language, is_free, price, s3_key, cover_key, uploaded_by)
     values (:title, :description, :language, :isFree, :price, :key, :coverKey, :userId)
     returning id, title, description, language, is_free, price, cover_key, created_at, uploaded_by`,
    { title, description: description || null, language, isFree, price, key, coverKey, userId }
  );
  return json(201, {
    book: {
      id: row.id,
      title: row.title,
      description: row.description,
      language: row.language,
      isFree: row.is_free,
      price: row.price == null ? null : Number(row.price),
      coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: row.cover_key }), { expiresIn: 3600 }),
      createdAt: row.created_at,
      uploadedBy: row.uploaded_by,
      accessCount: 0,
      hasAccess: false,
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
  const isFree = !!body.isFree;
  const price = isFree ? null : Number(body.price);
  const coverKey = String(body.coverKey || existing.cover_key).trim();

  if (!title) return json(400, { error: 'Title is required' });
  if (!language) return json(400, { error: 'Language is required' });
  if (!isFree && (!Number.isFinite(price) || price <= 0)) return json(400, { error: 'Enter a valid price' });

  const row = await queryOne(
    `update books set title = :title, description = :description, language = :language,
       is_free = :isFree, price = :price, cover_key = :coverKey
     where id = :id
     returning id, title, description, language, is_free, price, cover_key, created_at, uploaded_by`,
    { title, description: description || null, language, isFree, price, coverKey, id: bookId }
  );

  if (coverKey !== existing.cover_key) {
    // Best-effort — an orphaned old cover just leaks storage, same as the
    // tolerance elsewhere (deleteGalleryPhoto, deleteBook/deleteVideo below).
    s3.send(new DeleteObjectCommand({ Bucket: BOOKS_BUCKET, Key: existing.cover_key })).catch((err) => {
      console.error('updateBook: failed to delete old cover', err);
    });
  }

  return json(200, {
    book: {
      id: row.id,
      title: row.title,
      description: row.description,
      language: row.language,
      isFree: row.is_free,
      price: row.price == null ? null : Number(row.price),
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

  await query('delete from books where id = :id', { id: bookId });

  await Promise.all(
    [book.s3_key, book.cover_key].map((key) =>
      s3.send(new DeleteObjectCommand({ Bucket: BOOKS_BUCKET, Key: key })).catch((err) => {
        console.error('deleteBook: failed to delete S3 object', key, err);
      })
    )
  );
  return json(200, { ok: true });
}

// Starts a Razorpay checkout for a priced book. The 503 guard stays even
// now that RAZORPAY_KEY_ID/SECRET are set, so this fails with a clear
// message instead of the client silently failing to open checkout if the
// env vars are ever unset (e.g. a fresh environment/stage without them).
async function createBookOrder(userId, bookId) {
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

  const amount = Math.round(Number(book.price) * 100); // Razorpay wants paise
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
  if (order.status !== 'paid') return json(400, { error: 'Payment not completed' });

  await query(
    `insert into book_access (book_id, user_id, kind) values (:bookId, :userId, 'purchase')
     on conflict (book_id, user_id) do nothing`,
    { bookId, userId }
  );
  return json(200, { ok: true });
}

// Opening a free book records the read (first time only); opening a priced
// book requires an existing 'purchase' access row (created by
// verifyBookPurchase above once Razorpay confirms payment).
async function openBook(userId, bookId) {
  const book = await queryOne('select is_free, s3_key from books where id = :id', { id: bookId });
  if (!book) return json(404, { error: 'Book not found' });

  if (book.is_free) {
    await query(
      `insert into book_access (book_id, user_id, kind) values (:bookId, :userId, 'read')
       on conflict (book_id, user_id) do nothing`,
      { bookId, userId }
    );
  } else {
    const access = await queryOne(
      `select 1 from book_access where book_id = :bookId and user_id = :userId and kind = 'purchase'`,
      { bookId, userId }
    );
    if (!access) return json(403, { error: 'Purchase required' });
  }

  const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: book.s3_key }), { expiresIn: 3600 });
  return json(200, { url });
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
async function listVideos(userId) {
  const { rows } = await query(
    `select v.id, v.title, v.description, v.language, v.is_free, v.price, v.kind, v.cover_key, v.created_at, v.uploaded_by,
            count(va.user_id) as access_count,
            bool_or(va.user_id = :userId) as has_access,
            (select count(*) from video_clips vc where vc.video_id = v.id) as clip_count
     from videos v
     left join video_access va on va.video_id = v.id
     group by v.id
     order by v.created_at desc
     limit 200`,
    { userId }
  );
  const videos = await Promise.all(rows.map(async (r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    language: r.language,
    isFree: r.is_free,
    price: r.price == null ? null : Number(r.price),
    kind: r.kind,
    coverUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: r.cover_key }), { expiresIn: 3600 }),
    createdAt: r.created_at,
    uploadedBy: r.uploaded_by,
    clipCount: Number(r.clip_count) || 0,
    accessCount: Number(r.access_count) || 0,
    hasAccess: !!r.has_access,
  })));
  return json(200, { videos });
}

async function createVideo(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const language = String(body.language || '').trim();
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
    `insert into videos (title, description, language, is_free, price, kind, cover_key, uploaded_by)
     values (:title, :description, :language, :isFree, :price, :kind, :coverKey, :userId)
     returning id, title, description, language, is_free, price, kind, cover_key, created_at, uploaded_by`,
    { title, description: description || null, language, isFree, price, kind, coverKey, userId }
  );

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
  const isFree = !!body.isFree;
  const price = isFree ? null : Number(body.price);
  const coverKey = String(body.coverKey || existing.cover_key).trim();

  if (!title) return json(400, { error: 'Title is required' });
  if (!language) return json(400, { error: 'Language is required' });
  if (!isFree && (!Number.isFinite(price) || price <= 0)) return json(400, { error: 'Enter a valid price' });

  const row = await queryOne(
    `update videos set title = :title, description = :description, language = :language,
       is_free = :isFree, price = :price, cover_key = :coverKey
     where id = :id
     returning id, title, description, language, is_free, price, kind, cover_key, created_at, uploaded_by`,
    { title, description: description || null, language, isFree, price, coverKey, id: videoId }
  );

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

  const amount = Math.round(Number(video.price) * 100);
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
  if (order.status !== 'paid') return json(400, { error: 'Payment not completed' });

  await query(
    `insert into video_access (video_id, user_id, kind) values (:videoId, :userId, 'purchase')
     on conflict (video_id, user_id) do nothing`,
    { videoId, userId }
  );
  return json(200, { ok: true });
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
  } else {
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
    { userId }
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

// ---- alarm sounds (Water Reminders) ------------------------------------
// Any signed-in user can browse these; only a mod can upload or remove one
// (see isAdmin). Files go through a presigned S3 PUT (same reasoning as
// book/video/service-cover uploads: bypasses Lambda's ~6MB synchronous
// payload limit) rather than the gallery/pfp base64 route, since a
// ringtone-length mp3 can run a couple MB.

async function listAlarmSounds() {
  const { rows } = await query(
    `select id, label, s3_key, uploaded_by, created_at from alarm_sounds order by created_at desc limit 200`
  );
  const sounds = await Promise.all(rows.map(async (r) => ({
    id: r.id,
    label: r.label,
    url: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: r.s3_key }), { expiresIn: 3600 }),
    uploadedBy: r.uploaded_by,
    createdAt: r.created_at,
  })));
  return json(200, { sounds });
}

async function presignAlarmSoundUpload(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  if (!BOOKS_BUCKET) throw new Error('BOOKS_BUCKET is not configured');

  const contentType = body.mimeType || 'audio/mpeg';
  const ext = contentType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'mp3';
  const key = `alarm-sounds/${userId}-${Date.now()}.${ext}`;
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket: BOOKS_BUCKET, Key: key, ContentType: contentType }),
    { expiresIn: 300 }
  );
  return json(200, { key, uploadUrl });
}

async function createAlarmSound(userId, body) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });

  const label = String(body.label || '').trim();
  const key = String(body.s3Key || '').trim();
  if (!label) return json(400, { error: 'A name for this ringtone is required' });
  if (!key) return json(400, { error: 'An audio file is required' });

  const row = await queryOne(
    `insert into alarm_sounds (label, s3_key, uploaded_by) values (:label, :key, :userId)
     returning id, label, s3_key, uploaded_by, created_at`,
    { label, key, userId }
  );
  return json(201, {
    sound: {
      id: row.id,
      label: row.label,
      url: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BOOKS_BUCKET, Key: row.s3_key }), { expiresIn: 3600 }),
      uploadedBy: row.uploaded_by,
      createdAt: row.created_at,
    },
  });
}

async function deleteAlarmSound(userId, soundId) {
  if (!(await isAdmin(userId))) return json(403, { error: 'Forbidden' });
  const row = await queryOne('select s3_key from alarm_sounds where id = :id', { id: soundId });
  if (!row) return json(404, { error: 'Ringtone not found' });

  await query('delete from alarm_sounds where id = :id', { id: soundId });
  await s3.send(new DeleteObjectCommand({ Bucket: BOOKS_BUCKET, Key: row.s3_key })).catch((err) => {
    console.error('deleteAlarmSound: failed to delete S3 object', err);
  });
  return json(200, { ok: true });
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

async function signUp(body) {
  const {
    email, password, fullName, mobileNumber, country, state, city,
    occupation, schoolName, schoolClass, rollNumber,
    tutorIdPhotoBase64, tutorIdPhotoMimeType,
  } = body;
  if (!email || !password) return json(400, { error: 'Email and password are required' });

  const normalizedOccupation = occupation ? String(occupation).trim().toLowerCase() : null;
  if (normalizedOccupation && !OCCUPATIONS.includes(normalizedOccupation)) {
    return json(400, { error: 'Invalid occupation' });
  }
  if (normalizedOccupation === 'cap_tutor' && !tutorIdPhotoBase64) {
    return json(400, { error: 'A photo of your CAP tutor ID card is required' });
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
       occupation, school_name, school_class, roll_number,
       tutor_status, tutor_id_photo_key, tutor_requested_at
     )
     values (
       :id, :fullName, :mobileNumber, :country, :state, :city, 'member',
       :occupation, :schoolName, :schoolClass, :rollNumber,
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
      schoolName: schoolName ?? null,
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
  const { email, password } = body;
  if (!email || !password) return json(400, { error: 'Email and password are required' });
  try {
    const auth = await cognito.send(new AdminInitiateAuthCommand({
      UserPoolId: process.env.COGNITO_USER_POOL_ID,
      ClientId: process.env.COGNITO_CLIENT_ID,
      AuthFlow: 'ADMIN_USER_PASSWORD_AUTH',
      AuthParameters: { USERNAME: email, PASSWORD: password },
    }));
    return json(200, tokensFromAuthResult(auth.AuthenticationResult));
  } catch {
    return json(401, { error: 'Invalid email or password' });
  }
}

async function refreshSession(body) {
  const { refreshToken } = body;
  if (!refreshToken) return json(400, { error: 'refreshToken is required' });
  try {
    const auth = await cognito.send(new AdminInitiateAuthCommand({
      UserPoolId: process.env.COGNITO_USER_POOL_ID,
      ClientId: process.env.COGNITO_CLIENT_ID,
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      AuthParameters: { REFRESH_TOKEN: refreshToken },
    }));
    return json(200, tokensFromAuthResult(auth.AuthenticationResult));
  } catch {
    return json(401, { error: 'Session expired' });
  }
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

// ---- router -----------------------------------------------------------

export const handler = async (event) => {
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
    if (path === '/auth/signup' && method === 'POST') return await signUp(body);
    if (path === '/auth/signin' && method === 'POST') return await signIn(body);
    if (path === '/auth/refresh' && method === 'POST') return await refreshSession(body);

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

    if (path === '/admin/tutor-requests' && method === 'GET') return await listTutorRequests(userId);
    m = path.match(/^\/admin\/tutor-requests\/([^/]+)$/);
    if (m && method === 'PATCH') return await reviewTutorRequest(userId, m[1], body);

    if (path === '/gallery/photos' && method === 'GET') return await listGalleryPhotos();
    if (path === '/gallery/photos' && method === 'POST') return await uploadGalleryPhoto(userId, body);
    m = path.match(/^\/gallery\/photos\/([^/]+)$/);
    if (m && method === 'DELETE') return await deleteGalleryPhoto(userId, m[1]);

    if (path === '/books' && method === 'GET') return await listBooks(userId);
    if (path === '/books' && method === 'POST') return await uploadBook(userId, body);
    if (path === '/books/presign' && method === 'POST') return await presignBookUpload(userId, body);
    m = path.match(/^\/books\/([^/]+)\/order$/);
    if (m && method === 'POST') return await createBookOrder(userId, m[1]);
    m = path.match(/^\/books\/([^/]+)\/verify$/);
    if (m && method === 'POST') return await verifyBookPurchase(userId, m[1], body);
    m = path.match(/^\/books\/([^/]+)\/open$/);
    if (m && method === 'POST') return await openBook(userId, m[1]);
    m = path.match(/^\/books\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateBook(userId, m[1], body);
    if (m && method === 'DELETE') return await deleteBook(userId, m[1]);

    if (path === '/videos' && method === 'GET') return await listVideos(userId);
    if (path === '/videos' && method === 'POST') return await createVideo(userId, body);
    if (path === '/videos/presign' && method === 'POST') return await presignVideoUpload(userId, body);
    m = path.match(/^\/videos\/([^/]+)\/order$/);
    if (m && method === 'POST') return await createVideoOrder(userId, m[1]);
    m = path.match(/^\/videos\/([^/]+)\/verify$/);
    if (m && method === 'POST') return await verifyVideoPurchase(userId, m[1], body);
    m = path.match(/^\/videos\/([^/]+)\/open$/);
    if (m && method === 'POST') return await openVideo(userId, m[1]);
    m = path.match(/^\/videos\/([^/]+)\/clips$/);
    if (m && method === 'GET') return await listVideoClipsForAdmin(userId, m[1]);
    m = path.match(/^\/videos\/([^/]+)$/);
    if (m && method === 'PATCH') return await updateVideo(userId, m[1], body);
    if (m && method === 'DELETE') return await deleteVideo(userId, m[1]);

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

    if (path === '/consult-requests' && method === 'GET') return await listConsultRequests(userId);
    if (path === '/consult-requests' && method === 'POST') return await createConsultRequest(userId, body);
    m = path.match(/^\/consult-requests\/([^/]+)\/clear$/);
    if (m && method === 'POST') return await clearConsultRequest(userId, m[1]);

    if (path === '/alarm-sounds' && method === 'GET') return await listAlarmSounds();
    if (path === '/alarm-sounds' && method === 'POST') return await createAlarmSound(userId, body);
    if (path === '/alarm-sounds/presign' && method === 'POST') return await presignAlarmSoundUpload(userId, body);
    m = path.match(/^\/alarm-sounds\/([^/]+)$/);
    if (m && method === 'DELETE') return await deleteAlarmSound(userId, m[1]);

    if (path === '/account/delete' && method === 'POST') return await deleteAccount(userId, email, body.password);

    return json(404, { error: 'Not found' });
  } catch (err) {
    console.error(err);
    return json(500, { error: 'Internal error' });
  }
};
