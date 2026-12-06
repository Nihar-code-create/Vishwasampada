import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import ConfirmDialog from './ConfirmDialog';
import ReportContentDialog from './ReportContentDialog';
import { COLORS, FONTS } from '../constants/theme';
import { ROLES, normalizeRole, roleInfo } from '../constants/roles';
import { deleteUser, updateUserRestriction, updateUserRole } from '../lib/adminUsers';
import { useAuth } from '../contexts/AuthContext';

function DetailRow({ label, value }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue} numberOfLines={1}>
        {value || '—'}
      </Text>
    </View>
  );
}

const RESTRICTION_OPTIONS = [
  { key: 'none', label: 'Active', color: '#166534' },
  { key: 'suspend', label: 'Suspend', color: '#b45309' },
  { key: 'block', label: 'Block', color: '#b91c1c' },
];

// user.suspended_until is a still-active suspension only if it's in the
// future — a lapsed one reads the same as "none" here.
function restrictionFromUser(user) {
  if (user?.blocked) return 'block';
  if (user?.suspended_until && new Date(user.suspended_until) > new Date()) return 'suspend';
  return 'none';
}

export default function UserDetailDialog({ visible, user, isAdmin, onClose, onApplied, onDeleted }) {
  const { user: currentUser } = useAuth();
  const [selectedRole, setSelectedRole] = useState('member');
  const [reportOpen, setReportOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [restrictionType, setRestrictionType] = useState('none');
  const [suspendHours, setSuspendHours] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (visible && user) {
      setSelectedRole(normalizeRole(user.role) || 'member');
      setDropdownOpen(false);
      setRestrictionType(restrictionFromUser(user));
      setSuspendHours(
        user.suspended_until && new Date(user.suspended_until) > new Date()
          ? String(Math.ceil((new Date(user.suspended_until) - Date.now()) / 3600000))
          : ''
      );
      setError('');
      setDeleteConfirmOpen(false);
    }
  }, [visible, user]);

  if (!visible || !user) return null;

  const currentRoleInfo = roleInfo(selectedRole);
  const isSelf = user.id === currentUser?.id;

  const handleApply = async () => {
    if (restrictionType === 'suspend' && (!suspendHours.trim() || Number(suspendHours) <= 0)) {
      setError('Enter how many hours to suspend for.');
      return;
    }

    setSaving(true);
    setError('');
    const { error: roleError } = await updateUserRole(user.id, selectedRole);
    if (roleError) {
      setSaving(false);
      setError(roleError.message || 'Could not update role.');
      return;
    }

    let restrictionResult = null;
    if (!isSelf) {
      const { result, error: restrictionError } = await updateUserRestriction(user.id, {
        type: restrictionType,
        hours: restrictionType === 'suspend' ? Number(suspendHours) : undefined,
      });
      if (restrictionError) {
        setSaving(false);
        setError(restrictionError.message || 'Could not update account status.');
        return;
      }
      restrictionResult = result;
    }
    setSaving(false);

    onApplied(user.id, {
      role: selectedRole,
      blocked: restrictionType === 'block',
      suspended_until: restrictionType === 'suspend' ? restrictionResult?.suspendedUntil : null,
    });
    onClose();
  };

  const handleDelete = async () => {
    setDeleting(true);
    setError('');
    const { error: deleteError } = await deleteUser(user.id);
    setDeleting(false);
    setDeleteConfirmOpen(false);
    if (deleteError) {
      setError(deleteError.message || 'Could not delete account.');
      return;
    }
    onDeleted(user.id);
    onClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={styles.centerWrap} pointerEvents="box-none">
          <GlassSurface
            radius={24}
            intensity={100}
            overlayOpacity={1}
            style={styles.card}
            contentStyle={styles.cardContent}
          >
            <View style={styles.header}>
              <Text style={styles.title}>User Details</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <View style={styles.identityRow}>
              <Avatar pfpNumber={user.pfp_number} pfpUrl={user.pfp_url} size={48} />
              <View style={styles.identityText}>
                <Text style={styles.identityName} numberOfLines={1}>
                  {user.full_name || 'Unnamed user'}
                </Text>
                {/* The backend only sends `email` to mods (see
                    listAdminUsers) — everyone else identifies this person
                    by username instead. */}
                {user.email ? (
                  <Text style={styles.identityEmail} numberOfLines={1}>
                    {user.email}
                  </Text>
                ) : (
                  !!user.username && (
                    <Text style={styles.identityEmail} numberOfLines={1}>
                      @{user.username}
                    </Text>
                  )
                )}
              </View>
            </View>

            {!!user.email && !!user.username && <DetailRow label="Username" value={`@${user.username}`} />}
            {/* The backend withholds the mobile number from everyone but a
                mod, and the location fields from anyone viewing a profile
                whose owner has turned visibility off (see listAdminUsers).
                Rendered conditionally so a non-mod sees a shorter card
                rather than four rows of "—" that read as a loading bug. */}
            {!!user.mobile_number && <DetailRow label="Mobile Number" value={user.mobile_number} />}
            {!!user.country && <DetailRow label="Country" value={user.country} />}
            {!!user.state && <DetailRow label="State" value={user.state} />}
            {!!user.city && <DetailRow label="City" value={user.city} />}

            <Text style={styles.label}>Role</Text>
            {isAdmin ? (
              <Pressable style={styles.dropdown} onPress={() => setDropdownOpen((v) => !v)}>
                <View style={styles.dropdownValue}>
                  <View style={[styles.dot, { backgroundColor: currentRoleInfo.color }]} />
                  <Text style={styles.dropdownText}>{currentRoleInfo.label}</Text>
                </View>
                <Ionicons name={dropdownOpen ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(0,0,0,0.5)" />
              </Pressable>
            ) : (
              <View style={styles.dropdown}>
                <View style={styles.dropdownValue}>
                  <View style={[styles.dot, { backgroundColor: currentRoleInfo.color }]} />
                  <Text style={styles.dropdownText}>{currentRoleInfo.label}</Text>
                </View>
              </View>
            )}

            {isAdmin && dropdownOpen && (
              <View style={styles.dropdownPanel}>
                {ROLES.map((role) => (
                  <Pressable
                    key={role.key}
                    style={styles.dropdownRow}
                    onPress={() => {
                      setSelectedRole(role.key);
                      setDropdownOpen(false);
                    }}
                  >
                    <View style={[styles.dot, { backgroundColor: role.color }]} />
                    <Text style={styles.dropdownRowText}>{role.label}</Text>
                    {role.key === selectedRole && (
                      <Ionicons name="checkmark" size={16} color={COLORS.textAccent} style={styles.checkIcon} />
                    )}
                  </Pressable>
                ))}
              </View>
            )}

            {isAdmin && !isSelf && (
              <>
                <Text style={styles.label}>Account Status</Text>
                <View style={styles.restrictionRow}>
                  {RESTRICTION_OPTIONS.map((opt) => {
                    const active = restrictionType === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        style={[
                          styles.restrictionPill,
                          active && { backgroundColor: `${opt.color}1a`, borderColor: `${opt.color}66` },
                        ]}
                        onPress={() => setRestrictionType(opt.key)}
                      >
                        <Text style={[styles.restrictionPillText, active && { color: opt.color }]}>{opt.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                {restrictionType === 'suspend' && (
                  <View style={styles.suspendHoursRow}>
                    <TextInput
                      style={styles.suspendHoursInput}
                      placeholder="Hours"
                      placeholderTextColor="rgba(0,0,0,0.4)"
                      keyboardType="number-pad"
                      value={suspendHours}
                      onChangeText={setSuspendHours}
                    />
                    <Text style={styles.suspendHoursHint}>hours from now</Text>
                  </View>
                )}
              </>
            )}

            {!!error && <Text style={styles.error}>{error}</Text>}

            {isAdmin && (
              <Pressable style={styles.applyButton} onPress={handleApply} disabled={saving}>
                <LinearGradient
                  colors={COLORS.indicator}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.applyFill}
                >
                  {saving ? (
                    <ActivityIndicator color="#1c1408" />
                  ) : (
                    <Text style={styles.applyText}>Apply Changes to User</Text>
                  )}
                </LinearGradient>
              </Pressable>
            )}

            {isAdmin && !isSelf && (
              <Pressable
                style={styles.deleteButton}
                onPress={() => setDeleteConfirmOpen(true)}
                disabled={deleting}
              >
                {deleting ? (
                  <ActivityIndicator color="#b91c1c" />
                ) : (
                  <Text style={styles.deleteButtonText}>Delete Account</Text>
                )}
              </Pressable>
            )}
            {/* Any member can browse this directory and sees other
                people's names and uploaded avatars, so Play's UGC rules
                expect a way to report one. Mods excepted on their own
                row - they already have Block/Suspend/Delete above. */}
            {!isSelf && !isAdmin && (
              <Pressable style={styles.reportLink} onPress={() => setReportOpen(true)} hitSlop={8}>
                <Ionicons name="flag-outline" size={13} color="#b91c1c" />
                <Text style={styles.reportLinkText}>Report this user</Text>
              </Pressable>
            )}
          </GlassSurface>
        </View>
      </View>

      <ReportContentDialog
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        subjectType="user"
        subjectId={user.id}
        subjectExcerpt={[user.full_name, user.username ? `@${user.username}` : null]
          .filter(Boolean)
          .join(' ')}
        title="Report this user"
        description="Tell us what is wrong with this profile. A moderator will review it."
      />

      <ConfirmDialog
        visible={deleteConfirmOpen}
        title="Delete this account?"
        message={`This permanently deletes ${user.full_name || user.email}'s account and all of their data. This cannot be undone.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={handleDelete}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  reportLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
  },
  reportLinkText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  identityText: {
    flex: 1,
  },
  identityName: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  identityEmail: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
    marginTop: 2,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.08)',
  },
  detailLabel: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
  },
  detailValue: {
    flex: 1,
    marginLeft: 12,
    textAlign: 'right',
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  label: {
    marginTop: 14,
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 6,
  },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.18)',
    paddingHorizontal: 14,
  },
  dropdownValue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dropdownText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  dropdownPanel: {
    marginTop: 8,
    borderRadius: 14,
    backgroundColor: '#ffffff',
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.18)',
  },
  dropdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  dropdownRowText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  checkIcon: {
    marginLeft: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginTop: 12,
  },
  restrictionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  restrictionPill: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.05)',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  restrictionPillText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  suspendHoursRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  suspendHoursInput: {
    width: 80,
    height: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(0,0,0,0.05)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.18)',
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  suspendHoursHint: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
  },
  applyButton: {
    marginTop: 16,
    borderRadius: 14,
    overflow: 'hidden',
  },
  applyFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
  deleteButton: {
    marginTop: 10,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(185,28,28,0.4)',
  },
  deleteButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: '#b91c1c',
  },
});
