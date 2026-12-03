import {
  deleteAdminSchoolAlias,
  deleteAdminSchoolApi,
  getAdminSchools,
  getSchools,
  patchAdminSchool,
  postAdminSchool,
  postAdminSchoolAlias,
} from './api';

// Used by SchoolPicker (sign-up) — read-only, no add here any more; adding
// a school is mod-only now (see the functions below).
export async function searchSchools(query) {
  try {
    const { schools } = await getSchools(query);
    return { schools, error: null };
  } catch (error) {
    return { schools: [], error };
  }
}

// Everything below is mod-only (Settings > Manage Schools), backed by
// /admin/schools — see aws/lambda/index.mjs.

export async function fetchAdminSchools(query) {
  try {
    const { schools } = await getAdminSchools(query);
    return { schools, error: null };
  } catch (error) {
    return { schools: [], error };
  }
}

// Idempotent on the backend (name + area, case-insensitive) — re-adding a
// school that already exists just hands back that same row.
export async function createSchool({ name, area, city }) {
  try {
    const { school } = await postAdminSchool({ name, area, city });
    return { school, error: null };
  } catch (error) {
    return { school: null, error };
  }
}

// Also pushes the new name/area onto every profile already pointing at
// this school (handled server-side) so their denormalized display copy
// doesn't go stale after an edit.
export async function updateSchool(id, { name, area, city }) {
  try {
    const { school } = await patchAdminSchool(id, { name, area, city });
    return { school, error: null };
  } catch (error) {
    return { school: null, error };
  }
}

export async function deleteSchool(id) {
  try {
    await deleteAdminSchoolApi(id);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

// `alias` is an alternate name that resolves to the same school — e.g.
// "Sarada High School" / "Sarada Public School" both pointing at the
// canonical "Sarada School" — so searching any of them returns that one
// school instead of each spelling becoming its own entry.
export async function addSchoolAlias(schoolId, alias) {
  try {
    const { alias: created } = await postAdminSchoolAlias(schoolId, alias);
    return { alias: created, error: null };
  } catch (error) {
    return { alias: null, error };
  }
}

export async function removeSchoolAlias(schoolId, aliasId) {
  try {
    await deleteAdminSchoolAlias(schoolId, aliasId);
    return { error: null };
  } catch (error) {
    return { error };
  }
}
