import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import CreateNotificationDialog from './CreateNotificationDialog';
import EditNotificationDialog from './EditNotificationDialog';
import ConfirmDialog from './ConfirmDialog';
import SignInPrompt from './SignInPrompt';
import ConsultRequestDetailDialog from './ConsultRequestDetailDialog';
import UserProfileDialog from './UserProfileDialog';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationsContext';
import { clearConsultRequest, fetchConsultRequests } from '../lib/consultRequests';
import { fetchSuggestions } from '../lib/suggestions';
import { clearReport, fetchReports, reportReasonLabel } from '../lib/reports';

function toRequestView(r) {
  return {
    id: r.id,
    requestedBy: r.requested_by,
    fullName: r.full_name,
    mobileNumber: r.mobile_number,
    problem: r.problem,
    createdAt: r.created_at,
    pfpNumber: r.pfp_number,
    pfpUrl: r.pfp_url,
  };
}

function timeAgo(iso) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export default function NotificationsPage() {
  const { user, profile, isAdmin, isTeamMember, refreshProfile } = useAuth();
  const { notifications, sentNotifications, markRead, remove, clearAll } = useNotifications();
  const canHandleRequests = isAdmin || isTeamMember;
  const isCapTutor = profile?.role?.trim().toLowerCase() === 'cap_tutor';
  const canSeeSuggestions = isAdmin || isCapTutor;
  // Mod-only, deliberately narrower than suggestions: a report carries
  // an excerpt of the reported content, which CAP educators have no need
  // to see.
  const canSeeReports = isAdmin;
  const [tab, setTab] = useState('inbox');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingNotification, setEditingNotification] = useState(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [actionError, setActionError] = useState('');

  const [requests, setRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [profileViewId, setProfileViewId] = useState(null);

  const [suggestions, setSuggestions] = useState([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);

  const [reports, setReports] = useState([]);
  const [reportsLoading, setReportsLoading] = useState(false);

  const showingSent = isAdmin && tab === 'sent';
  const showingRequests = canHandleRequests && tab === 'requests';
  const showingSuggestions = canSeeSuggestions && tab === 'suggestions';
  const showingReports = canSeeReports && tab === 'reports';
  const visibleNotifications = showingSent ? sentNotifications : notifications;

  useEffect(() => {
    // Role changes made directly in the database (e.g. promoting a user to
    // admin) aren't pushed to the client — re-check on every visit here so
    // the admin-only tools reflect the current role, not just whatever was
    // true when the user last logged in.
    refreshProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    notifications.filter((n) => !n.read).forEach((n) => markRead(n.id));
    // Only re-run when the set of notifications actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifications.length]);

  useEffect(() => {
    if (!showingRequests) return;
    let cancelled = false;
    setRequestsLoading(true);
    fetchConsultRequests().then(({ requests: list, error }) => {
      if (cancelled) return;
      setRequests(list.map(toRequestView));
      setRequestsLoading(false);
      if (error) setActionError(error.message || 'Could not load requests.');
    });
    return () => {
      cancelled = true;
    };
  }, [showingRequests]);

  useEffect(() => {
    if (!showingSuggestions) return;
    let cancelled = false;
    setSuggestionsLoading(true);
    fetchSuggestions().then(({ suggestions: list, error }) => {
      if (cancelled) return;
      setSuggestions(list);
      setSuggestionsLoading(false);
      if (error) setActionError(error.message || 'Could not load suggestions.');
    });
    return () => {
      cancelled = true;
    };
  }, [showingSuggestions]);

  useEffect(() => {
    if (!showingReports) return;
    let cancelled = false;
    setReportsLoading(true);
    fetchReports().then(({ reports: list, error }) => {
      if (cancelled) return;
      setReports(list);
      setReportsLoading(false);
      if (error) setActionError(error.message || 'Could not load reports.');
    });
    return () => {
      cancelled = true;
    };
  }, [showingReports]);

  if (!user) {
    return <SignInPrompt message="Sign in to see your notifications." />;
  }

  const handleClearAll = async () => {
    setClearing(true);
    setActionError('');
    const { error } = await clearAll();
    setClearing(false);
    setClearConfirmOpen(false);
    if (error) setActionError(error.message || 'Could not clear notifications.');
  };

  const handleDelete = async (id) => {
    setActionError('');
    const { error } = await remove(id);
    if (error) setActionError(error.message || 'Could not delete that notification.');
  };

  const handleClearReport = async (id) => {
    setActionError('');
    const { error } = await clearReport(id);
    if (error) {
      setActionError(error.message || 'Could not clear that report.');
      return;
    }
    setReports((prev) => prev.filter((r) => r.id !== id));
  };

  const handleClearRequest = async (id) => {
    setActionError('');
    const { error } = await clearConsultRequest(id);
    if (error) {
      setActionError(error.message || 'Could not clear that request.');
      return;
    }
    setRequests((prev) => prev.filter((r) => r.id !== id));
    setSelectedRequest(null);
  };

  return (
    <View style={styles.container}>
      {(canHandleRequests || canSeeSuggestions || canSeeReports) && (
        <View style={styles.tabRow}>
          <Pressable style={styles.tabButtonWrap} onPress={() => setTab('inbox')}>
            <GlassSurface
              radius={10}
              intensity={40}
              overlayOpacity={tab === 'inbox' ? 0.6 : 0.28}
              contentStyle={styles.tabButton}
            >
              <Text style={[styles.tabButtonText, tab === 'inbox' && styles.tabButtonTextActive]}>Inbox</Text>
            </GlassSurface>
          </Pressable>
          {isAdmin && (
            <Pressable style={styles.tabButtonWrap} onPress={() => setTab('sent')}>
              <GlassSurface
                radius={10}
                intensity={40}
                overlayOpacity={tab === 'sent' ? 0.6 : 0.28}
                contentStyle={styles.tabButton}
              >
                <Text style={[styles.tabButtonText, tab === 'sent' && styles.tabButtonTextActive]}>Sent by You</Text>
              </GlassSurface>
            </Pressable>
          )}
          {canHandleRequests && (
            <Pressable style={styles.tabButtonWrap} onPress={() => setTab('requests')}>
              <GlassSurface
                radius={10}
                intensity={40}
                overlayOpacity={tab === 'requests' ? 0.6 : 0.28}
                contentStyle={styles.tabButton}
              >
                <Text style={[styles.tabButtonText, tab === 'requests' && styles.tabButtonTextActive]}>Requests</Text>
              </GlassSurface>
            </Pressable>
          )}
          {canSeeSuggestions && (
            <Pressable style={styles.tabButtonWrap} onPress={() => setTab('suggestions')}>
              <GlassSurface
                radius={10}
                intensity={40}
                overlayOpacity={tab === 'suggestions' ? 0.6 : 0.28}
                contentStyle={styles.tabButton}
              >
                <Text style={[styles.tabButtonText, tab === 'suggestions' && styles.tabButtonTextActive]}>
                  Suggestions
                </Text>
              </GlassSurface>
            </Pressable>
          )}
          {canSeeReports && (
            <Pressable style={styles.tabButtonWrap} onPress={() => setTab('reports')}>
              <GlassSurface
                radius={10}
                intensity={40}
                overlayOpacity={tab === 'reports' ? 0.6 : 0.28}
                contentStyle={styles.tabButton}
              >
                <Text style={[styles.tabButtonText, tab === 'reports' && styles.tabButtonTextActive]}>
                  Reports
                </Text>
              </GlassSurface>
            </Pressable>
          )}
        </View>
      )}

      {isAdmin && !showingRequests && !showingSuggestions && !showingReports && (
        <View style={styles.adminToolbar}>
          <Pressable onPress={() => setDialogOpen(true)} style={styles.toolbarButtonWrap}>
            <GlassSurface radius={10} intensity={40} contentStyle={styles.toolbarButton}>
              <Ionicons name="add-circle-outline" size={16} color={COLORS.textPrimary} />
              <Text style={styles.toolbarButtonText}>Create Notification</Text>
            </GlassSurface>
          </Pressable>

          {(notifications.length > 0 || sentNotifications.length > 0) && (
            <Pressable onPress={() => setClearConfirmOpen(true)} style={styles.toolbarButtonWrap}>
              <GlassSurface radius={10} intensity={40} contentStyle={styles.toolbarButton}>
                <Ionicons name="trash-outline" size={16} color={COLORS.grey300} />
                <Text style={[styles.toolbarButtonText, styles.clearButtonText]}>Clear Notifications</Text>
              </GlassSurface>
            </Pressable>
          )}
        </View>
      )}

      {!!actionError && (
        <View style={styles.actionErrorRow}>
          <Text style={styles.actionErrorText}>{actionError}</Text>
          <Pressable onPress={() => setActionError('')} hitSlop={8}>
            <Ionicons name="close" size={14} color={COLORS.grey300} />
          </Pressable>
        </View>
      )}

      {showingReports ? (
        <>
          {reportsLoading && <ActivityIndicator style={styles.loading} />}

          {!reportsLoading && reports.length === 0 && (
            <Text style={styles.empty}>No reports right now.</Text>
          )}

          {!reportsLoading && reports.length > 0 && (
            <View style={styles.list}>
              {reports.map((r) => (
                <GlassSurface key={r.id} radius={16} intensity={40} contentStyle={styles.card}>
                  <View style={styles.reportHeader}>
                    <Text style={styles.reportBadge}>
                      {r.subject_type === 'career_plan' ? 'AI plan' : 'User'}
                    </Text>
                    <Text style={styles.reportReason}>{reportReasonLabel(r.reason)}</Text>
                  </View>

                  {!!r.details && <Text style={styles.message}>{r.details}</Text>}

                  {!!r.subject_excerpt && (
                    <Text style={styles.reportExcerpt} numberOfLines={10}>
                      {r.subject_excerpt}
                    </Text>
                  )}

                  <View style={styles.cardFooter}>
                    <Text style={styles.toLine}>Reported by {r.full_name || 'Unnamed user'}</Text>
                    <Text style={styles.time}>{timeAgo(r.created_at)}</Text>
                  </View>

                  <Pressable
                    onPress={() => handleClearReport(r.id)}
                    hitSlop={8}
                    style={styles.reportClearButton}
                  >
                    <Ionicons name="checkmark-done-outline" size={15} color={COLORS.grey300} />
                    <Text style={styles.reportClearText}>Mark reviewed</Text>
                  </Pressable>
                </GlassSurface>
              ))}
            </View>
          )}
        </>
      ) : showingSuggestions ? (
        <>
          {suggestionsLoading && <ActivityIndicator style={styles.loading} />}

          {!suggestionsLoading && suggestions.length === 0 && (
            <Text style={styles.empty}>No suggestions yet.</Text>
          )}

          {!suggestionsLoading && suggestions.length > 0 && (
            <View style={styles.list}>
              {suggestions.map((s) => (
                <GlassSurface key={s.id} radius={16} intensity={40} contentStyle={styles.card}>
                  <Text style={styles.message}>{s.message}</Text>
                  <View style={styles.cardFooter}>
                    <Text style={styles.toLine}>{s.full_name || 'Unnamed user'}</Text>
                    <Text style={styles.time}>{timeAgo(s.created_at)}</Text>
                  </View>
                </GlassSurface>
              ))}
            </View>
          )}
        </>
      ) : showingRequests ? (
        <>
          {requestsLoading && <ActivityIndicator style={styles.loading} />}

          {!requestsLoading && requests.length === 0 && (
            <Text style={styles.empty}>No psychologist requests right now.</Text>
          )}

          {!requestsLoading && requests.length > 0 && (
            <View style={styles.list}>
              {requests.map((r) => (
                <Pressable key={r.id} onPress={() => setSelectedRequest(r)}>
                  <GlassSurface radius={16} intensity={40} contentStyle={styles.requestCard}>
                    <Pressable onPress={() => setProfileViewId(r.requestedBy)} hitSlop={4}>
                      <Avatar pfpNumber={r.pfpNumber} pfpUrl={r.pfpUrl} size={40} />
                    </Pressable>
                    <View style={styles.requestInfo}>
                      <Text style={styles.requestName} numberOfLines={1}>
                        {r.fullName || 'Unnamed user'}
                      </Text>
                      <Text style={styles.time}>{timeAgo(r.createdAt)}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={COLORS.grey500} />
                  </GlassSurface>
                </Pressable>
              ))}
            </View>
          )}
        </>
      ) : visibleNotifications.length === 0 ? (
        <Text style={styles.empty}>
          {showingSent ? "You haven't sent anyone a direct notification yet." : 'No notifications yet.'}
        </Text>
      ) : (
        <View style={styles.list}>
          {visibleNotifications.map((n) => (
            <GlassSurface key={n.id} radius={16} intensity={40} contentStyle={styles.card}>
              <Text style={styles.message}>{n.message}</Text>
              {showingSent && (
                <Text style={styles.toLine}>To: {n.recipient_name || 'Unknown user'}</Text>
              )}
              <View style={styles.cardFooter}>
                <Text style={styles.time}>{timeAgo(n.created_at)}</Text>

                {isAdmin && (
                  <View style={styles.cardActions}>
                    <Pressable onPress={() => setEditingNotification(n)} hitSlop={8} style={styles.cardActionButton}>
                      <Ionicons name="pencil-outline" size={15} color={COLORS.grey300} />
                    </Pressable>
                    <Pressable onPress={() => handleDelete(n.id)} hitSlop={8} style={styles.cardActionButton}>
                      <Ionicons name="trash-outline" size={15} color={COLORS.grey300} />
                    </Pressable>
                  </View>
                )}
              </View>
            </GlassSurface>
          ))}
        </View>
      )}

      <ConsultRequestDetailDialog
        visible={!!selectedRequest}
        request={selectedRequest}
        onClose={() => setSelectedRequest(null)}
        onClear={handleClearRequest}
      />

      {/* UserProfileDialog is a plain View, not a Modal (see its own file) —
          this list row sits directly in the page, not inside another
          Modal, so this wraps it in one itself (same fix as
          HomeBannerDisplay's ConfirmDialog). */}
      <Modal visible={!!profileViewId} transparent animationType="fade" onRequestClose={() => setProfileViewId(null)}>
        <UserProfileDialog visible={!!profileViewId} userId={profileViewId} onClose={() => setProfileViewId(null)} />
      </Modal>

      <CreateNotificationDialog visible={dialogOpen} onClose={() => setDialogOpen(false)} />

      <EditNotificationDialog
        visible={!!editingNotification}
        notification={editingNotification}
        onClose={() => setEditingNotification(null)}
      />

      <ConfirmDialog
        visible={clearConfirmOpen}
        title="Clear all notifications?"
        message="This permanently deletes every notification, for every person, from the database. This cannot be undone."
        confirmLabel={clearing ? 'Clearing...' : 'Yes, clear all'}
        cancelLabel="Cancel"
        onCancel={() => setClearConfirmOpen(false)}
        onConfirm={handleClearAll}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  reportHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  reportBadge: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: COLORS.textPrimary,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    overflow: 'hidden',
  },
  reportReason: {
    flex: 1,
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.grey100,
  },
  reportExcerpt: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    lineHeight: 16,
    color: COLORS.grey300,
    backgroundColor: COLORS.glassTop,
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
  },
  reportClearButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 10,
  },
  reportClearText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey300,
  },
  container: {
    gap: 14,
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tabButtonWrap: {
    flex: 1,
  },
  tabButton: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  tabButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.grey500,
  },
  tabButtonTextActive: {
    color: COLORS.textPrimary,
  },
  adminToolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  toolbarButtonWrap: {
    alignSelf: 'flex-start',
  },
  toolbarButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  toolbarButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  clearButtonText: {
    color: COLORS.grey100,
  },
  actionErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(185,28,28,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(185,28,28,0.3)',
  },
  actionErrorText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
  },
  list: {
    gap: 10,
  },
  card: {
    padding: 14,
  },
  message: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
  },
  toLine: {
    marginTop: 4,
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.grey300,
  },
  cardFooter: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  time: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: COLORS.grey500,
  },
  cardActions: {
    flexDirection: 'row',
    gap: 14,
  },
  cardActionButton: {
    padding: 2,
  },
  empty: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.grey500,
  },
  loading: {
    marginTop: 20,
  },
  requestCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
  },
  requestInfo: {
    flex: 1,
  },
  requestName: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
});
