import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import UsersSummaryDialog from './UsersSummaryDialog';
import UserDetailDialog from './UserDetailDialog';
import { COLORS, FONTS } from '../constants/theme';
import { roleInfo } from '../constants/roles';
import { fetchAdminUsers } from '../lib/adminUsers';
import { useAuth } from '../contexts/AuthContext';

export default function UsersPage() {
  const { isAdmin } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchAdminUsers().then(({ users: list, error }) => {
      if (cancelled) return;
      setUsers(list);
      setLoadError(error ? error.message || 'Could not load users.' : '');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        (u.full_name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q)
    );
  }, [users, search]);

  const handleApplied = (id, updates) => {
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, ...updates } : u)));
  };

  const handleDeleted = (id) => {
    setUsers((prev) => prev.filter((u) => u.id !== id));
  };

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={16} color="rgba(0,0,0,0.4)" style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search users..."
            placeholderTextColor="rgba(0,0,0,0.4)"
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
          />
        </View>

        {isAdmin && (
          <Pressable onPress={() => setSummaryOpen(true)} style={styles.summaryButtonWrap}>
            <GlassSurface radius={12} intensity={40} contentStyle={styles.summaryButton}>
              <Ionicons name="stats-chart-outline" size={16} color={COLORS.textPrimary} />
              <Text style={styles.summaryButtonText}>Summary</Text>
            </GlassSurface>
          </Pressable>
        )}
      </View>

      {loading && <ActivityIndicator style={styles.loading} />}

      {!!loadError && <Text style={styles.error}>{loadError}</Text>}

      {!loading && !loadError && filteredUsers.length === 0 && (
        <Text style={styles.empty}>No users found.</Text>
      )}

      {!loading && (
        <View style={styles.list}>
          {filteredUsers.map((u) => {
            const role = roleInfo(u.role);
            const isSuspended = u.suspended_until && new Date(u.suspended_until) > new Date();
            const status = u.blocked
              ? { label: 'Blocked', color: '#b91c1c' }
              : isSuspended
                ? { label: 'Suspended', color: '#b45309' }
                : null;
            return (
              <Pressable key={u.id} onPress={() => setSelectedUser(u)}>
                <GlassSurface radius={16} intensity={40} contentStyle={styles.card}>
                  <Avatar pfpNumber={u.pfp_number} pfpUrl={u.pfp_url} size={40} />
                  <View style={styles.cardText}>
                    <Text style={styles.cardName} numberOfLines={1}>
                      {u.full_name || 'Unnamed user'}
                    </Text>
                    {/* Email is mod-only — the backend only sends it to mods
                        in the first place (see listAdminUsers), so every
                        other role browsing this list identifies people by
                        username instead. */}
                    {isAdmin ? (
                      <>
                        <Text style={styles.cardEmail} numberOfLines={1}>
                          {u.email}
                        </Text>
                        {!!u.username && (
                          <Text style={styles.cardUsername} numberOfLines={1}>
                            @{u.username}
                          </Text>
                        )}
                      </>
                    ) : (
                      !!u.username && (
                        <Text style={styles.cardEmail} numberOfLines={1}>
                          @{u.username}
                        </Text>
                      )
                    )}
                  </View>
                  {!!status && (
                    <View style={[styles.roleBadge, { backgroundColor: `${status.color}22` }]}>
                      <Text style={[styles.roleBadgeText, { color: status.color }]}>{status.label}</Text>
                    </View>
                  )}
                  <View style={[styles.roleBadge, { backgroundColor: `${role.color}22` }]}>
                    <Text style={[styles.roleBadgeText, { color: role.color }]}>{role.label}</Text>
                  </View>
                </GlassSurface>
              </Pressable>
            );
          })}
        </View>
      )}

      <UsersSummaryDialog visible={summaryOpen} users={users} onClose={() => setSummaryOpen(false)} />

      <UserDetailDialog
        visible={!!selectedUser}
        user={selectedUser}
        isAdmin={isAdmin}
        onClose={() => setSelectedUser(null)}
        onApplied={handleApplied}
        onDeleted={handleDeleted}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 12,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textOnDark,
  },
  summaryButtonWrap: {
    alignSelf: 'center',
  },
  summaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  summaryButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  loading: {
    marginTop: 20,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#f87171',
  },
  empty: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.6)',
  },
  list: {
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
  },
  cardText: {
    flex: 1,
  },
  cardName: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  cardEmail: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
    marginTop: 2,
  },
  cardUsername: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: COLORS.textAccent,
    marginTop: 2,
  },
  roleBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  roleBadgeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
  },
});
