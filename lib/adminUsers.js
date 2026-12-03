import { deleteAdminUserApi, getAdminUsers, patchAdminUserRestriction, patchAdminUserRole } from './api';

export async function fetchAdminUsers() {
  try {
    const { users } = await getAdminUsers();
    return { users, error: null };
  } catch (error) {
    return { users: [], error };
  }
}

export async function updateUserRole(id, role) {
  try {
    await patchAdminUserRole(id, role);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function deleteUser(id) {
  try {
    await deleteAdminUserApi(id);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

// `restriction` is { type: 'none' | 'block' | 'suspend', hours? }.
export async function updateUserRestriction(id, restriction) {
  try {
    const result = await patchAdminUserRestriction(id, restriction);
    return { result, error: null };
  } catch (error) {
    return { result: null, error };
  }
}
