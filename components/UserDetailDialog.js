import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import ConfirmDialog from './ConfirmDialog';
import { COLORS, FONTS } from '../constants/theme';
import { ROLES, normalizeRole, roleInfo } from '../constants/roles';
import { deleteUser, updateUserRole } from '../lib/adminUsers';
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

export default function UserDetailDialog({ visible, user, onClose, onApplied, onDeleted }) {
  const { user: currentUser } = useAuth();
  const [selectedRole, setSelectedRole] = useState('member');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (visible && user) {
      setSelectedRole(normalizeRole(user.role) || 'member');
      setDropdownOpen(false);
      setError('');
      setDeleteConfirmOpen(false);
    }
  }, [visible, user]);

  if (!visible || !user) return null;

  const currentRoleInfo = roleInfo(selectedRole);
  const isSelf = user.id === currentUser?.id;

  const handleApply = async () => {
    setSaving(true);
    setError('');
    const { error: applyError } = await updateUserRole(user.id, selectedRole);
    setSaving(false);
    if (applyError) {
      setError(applyError.message || 'Could not update role.');
      return;
    }
    onApplied(user.id, selectedRole);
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
                <Text style={styles.identityEmail} numberOfLines={1}>
                  {user.email}
                </Text>
              </View>
            </View>

            <DetailRow label="Mobile Number" value={user.mobile_number} />
            <DetailRow label="Country" value={user.country} />
            <DetailRow label="State" value={user.state} />
            <DetailRow label="City" value={user.city} />

            <Text style={styles.label}>Role</Text>
            <Pressable style={styles.dropdown} onPress={() => setDropdownOpen((v) => !v)}>
              <View style={styles.dropdownValue}>
                <View style={[styles.dot, { backgroundColor: currentRoleInfo.color }]} />
                <Text style={styles.dropdownText}>{currentRoleInfo.label}</Text>
              </View>
              <Ionicons name={dropdownOpen ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(0,0,0,0.5)" />
            </Pressable>

            {dropdownOpen && (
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

            {!!error && <Text style={styles.error}>{error}</Text>}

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

            {!isSelf && (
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
          </GlassSurface>
        </View>
      </View>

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
