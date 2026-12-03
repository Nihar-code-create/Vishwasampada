import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import { COLORS, FONTS } from '../constants/theme';
import { fetchUsers } from '../lib/notifications';
import { searchSchools } from '../lib/schools';
import { useNotifications } from '../contexts/NotificationsContext';

// Pseudo-recipients: id stays null for all of them (a broadcast, not a
// direct message to one person) — `occupation` is what turns "everyone"
// into "everyone who is a teacher", etc. (see sendNotification/
// listNotifications in aws/lambda/index.mjs for how that filter is
// applied). Picking an actual person below still works the same as
// before — that sets `id`, which always means exactly that one person
// regardless of occupation/school.
const GROUPS = [
  { id: null, full_name: 'Everyone', occupation: null },
  { id: null, full_name: 'Directors', occupation: 'school_director' },
  { id: null, full_name: 'Teachers', occupation: 'teacher' },
  { id: null, full_name: 'Students', occupation: 'student' },
  { id: null, full_name: 'CAP Educators', occupation: 'cap_tutor' },
];
const EVERYONE = GROUPS[0];
const ALL_SCHOOLS = { id: null, name: 'All Schools' };
const SCHOOL_SEARCH_DEBOUNCE_MS = 300;

export default function CreateNotificationDialog({ visible, onClose }) {
  const { create } = useNotifications();
  const [message, setMessage] = useState('');
  const [recipient, setRecipient] = useState(EVERYONE);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [school, setSchool] = useState(ALL_SCHOOLS);
  const [schoolPickerOpen, setSchoolPickerOpen] = useState(false);
  const [schoolSearch, setSchoolSearch] = useState('');
  const [schools, setSchools] = useState([]);
  const [loadingSchools, setLoadingSchools] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!pickerOpen) return undefined;
    let cancelled = false;
    setLoadingUsers(true);
    fetchUsers(search).then(({ users: list }) => {
      if (!cancelled) {
        setUsers(list);
        setLoadingUsers(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [pickerOpen, search]);

  // CAP Educators have no school on their profile (see REQUIRES_SCHOOL in
  // constants/occupations.js) and a direct message already names exactly
  // one person — a school filter doesn't apply to either, so it's hidden
  // rather than just disabled.
  const schoolApplicable = recipient.id === null && recipient.occupation !== 'cap_tutor';

  useEffect(() => {
    if (!schoolPickerOpen) return undefined;
    const q = schoolSearch.trim();
    if (!q) {
      setSchools([]);
      return undefined;
    }
    let cancelled = false;
    setLoadingSchools(true);
    const timer = setTimeout(async () => {
      const { schools: list } = await searchSchools(q);
      if (!cancelled) {
        setSchools(list);
        setLoadingSchools(false);
      }
    }, SCHOOL_SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [schoolPickerOpen, schoolSearch]);

  if (!visible) return null;

  const reset = () => {
    setMessage('');
    setRecipient(EVERYONE);
    setPickerOpen(false);
    setSearch('');
    setSchool(ALL_SCHOOLS);
    setSchoolPickerOpen(false);
    setSchoolSearch('');
    setError('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const selectRecipient = (person) => {
    setRecipient(person);
    setPickerOpen(false);
    setSearch('');
    // A school filter only makes sense alongside a broadcast — switching
    // to a direct message (or CAP Educators) drops whatever was picked
    // rather than silently keeping it set but unused.
    if (person.id !== null || person.occupation === 'cap_tutor') {
      setSchool(ALL_SCHOOLS);
    }
  };

  const selectSchool = (s) => {
    setSchool(s);
    setSchoolPickerOpen(false);
    setSchoolSearch('');
  };

  const handleSend = async () => {
    if (!message.trim()) {
      setError('Write a message first.');
      return;
    }
    setSending(true);
    setError('');
    const { error: sendError } = await create({
      recipientId: recipient.id,
      message: message.trim(),
      targetOccupation: recipient.id === null ? recipient.occupation : null,
      targetSchoolId: schoolApplicable ? school.id : null,
    });
    setSending(false);
    if (sendError) {
      setError(sendError.message);
      return;
    }
    handleClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

        <KeyboardAvoidingView
          style={styles.centerWrap}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          pointerEvents="box-none"
        >
          <GlassSurface
            radius={24}
            intensity={100}
            overlayOpacity={1}
            style={styles.card}
            contentStyle={styles.cardContent}
          >
            <View style={styles.header}>
              <Text style={styles.title}>Create Notification</Text>
              <Pressable onPress={handleClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <Text style={styles.label}>Message</Text>
            <TextInput
              style={styles.messageInput}
              placeholder="Write the notification..."
              placeholderTextColor="rgba(0,0,0,0.4)"
              value={message}
              onChangeText={setMessage}
              multiline
            />

            <Text style={styles.label}>To</Text>
            <Pressable style={styles.toRow} onPress={() => setPickerOpen((v) => !v)}>
              <View style={styles.toRowIdentity}>
                {recipient.id ? (
                  <Avatar pfpNumber={recipient.pfp_number} pfpUrl={recipient.pfp_url} size={24} />
                ) : (
                  <View style={styles.everyoneIcon}>
                    <Ionicons name="people-outline" size={14} color={COLORS.textPrimary} />
                  </View>
                )}
                <Text style={styles.toRowText} numberOfLines={1}>
                  {recipient.full_name || 'Unnamed user'}
                </Text>
              </View>
              <Ionicons name={pickerOpen ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(0,0,0,0.5)" />
            </Pressable>

            {pickerOpen && (
              <View style={styles.pickerPanel}>
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search users..."
                  placeholderTextColor="rgba(0,0,0,0.4)"
                  value={search}
                  onChangeText={setSearch}
                  autoCapitalize="none"
                />

                <ScrollView style={styles.pickerList} keyboardShouldPersistTaps="handled">
                  {GROUPS.map((group) => (
                    <Pressable key={group.full_name} style={styles.pickerRow} onPress={() => selectRecipient(group)}>
                      <View style={styles.everyoneIcon}>
                        <Ionicons name="people-outline" size={14} color={COLORS.textPrimary} />
                      </View>
                      <Text style={styles.pickerRowText}>{group.full_name}</Text>
                    </Pressable>
                  ))}

                  {loadingUsers && <ActivityIndicator style={styles.pickerLoading} />}

                  {!loadingUsers &&
                    users.map((person) => (
                      <Pressable key={person.id} style={styles.pickerRow} onPress={() => selectRecipient(person)}>
                        <Avatar pfpNumber={person.pfp_number} pfpUrl={person.pfp_url} size={24} />
                        <Text style={styles.pickerRowText} numberOfLines={1}>
                          {person.full_name || 'Unnamed user'}
                        </Text>
                      </Pressable>
                    ))}

                  {!loadingUsers && users.length === 0 && (
                    <Text style={styles.pickerEmpty}>No users found</Text>
                  )}
                </ScrollView>
              </View>
            )}

            {schoolApplicable && (
              <>
                <Text style={styles.label}>School</Text>
                <Pressable style={styles.toRow} onPress={() => setSchoolPickerOpen((v) => !v)}>
                  <View style={styles.toRowIdentity}>
                    <View style={styles.everyoneIcon}>
                      <Ionicons name={school.id ? 'school-outline' : 'globe-outline'} size={14} color={COLORS.textPrimary} />
                    </View>
                    <Text style={styles.toRowText} numberOfLines={1}>
                      {school.name}
                    </Text>
                  </View>
                  <Ionicons name={schoolPickerOpen ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(0,0,0,0.5)" />
                </Pressable>

                {schoolPickerOpen && (
                  <View style={styles.pickerPanel}>
                    <TextInput
                      style={styles.searchInput}
                      placeholder="Search schools..."
                      placeholderTextColor="rgba(0,0,0,0.4)"
                      value={schoolSearch}
                      onChangeText={setSchoolSearch}
                      autoCapitalize="none"
                    />

                    <ScrollView style={styles.pickerList} keyboardShouldPersistTaps="handled">
                      <Pressable style={styles.pickerRow} onPress={() => selectSchool(ALL_SCHOOLS)}>
                        <View style={styles.everyoneIcon}>
                          <Ionicons name="globe-outline" size={14} color={COLORS.textPrimary} />
                        </View>
                        <Text style={styles.pickerRowText}>All Schools</Text>
                      </Pressable>

                      {loadingSchools && <ActivityIndicator style={styles.pickerLoading} />}

                      {!loadingSchools &&
                        schools.map((s) => (
                          <Pressable key={s.id} style={styles.pickerRow} onPress={() => selectSchool(s)}>
                            <View style={styles.schoolRowTextWrap}>
                              <Text style={styles.pickerRowText} numberOfLines={1}>
                                {s.name}
                              </Text>
                              {!!s.area && (
                                <Text style={styles.pickerRowArea} numberOfLines={1}>
                                  {s.area}
                                </Text>
                              )}
                            </View>
                          </Pressable>
                        ))}

                      {!loadingSchools && schoolSearch.trim() && schools.length === 0 && (
                        <Text style={styles.pickerEmpty}>No schools found</Text>
                      )}
                    </ScrollView>
                  </View>
                )}
              </>
            )}

            {!!error && <Text style={styles.error}>{error}</Text>}

            <Pressable style={styles.sendButton} onPress={handleSend} disabled={sending}>
              <LinearGradient
                colors={COLORS.indicator}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.sendFill}
              >
                {sending ? (
                  <ActivityIndicator color="#1c1408" />
                ) : (
                  <Text style={styles.sendText}>Send Notification</Text>
                )}
              </LinearGradient>
            </Pressable>
          </GlassSurface>
        </KeyboardAvoidingView>
      </View>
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
    maxHeight: '85%',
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
  messageInput: {
    minHeight: 90,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.18)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    textAlignVertical: 'top',
    marginBottom: 14,
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 6,
  },
  toRow: {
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
  toRowIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  toRowText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  everyoneIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerPanel: {
    marginTop: 8,
    borderRadius: 14,
    backgroundColor: '#ffffff',
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.18)',
  },
  searchInput: {
    height: 40,
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textPrimary,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderBottomWidth: 1.5,
    borderBottomColor: 'rgba(0,0,0,0.18)',
  },
  pickerList: {
    maxHeight: 180,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  pickerRowText: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  schoolRowTextWrap: {
    flex: 1,
  },
  pickerRowArea: {
    marginTop: 2,
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(0,0,0,0.45)',
  },
  pickerLoading: {
    marginVertical: 12,
  },
  pickerEmpty: {
    paddingVertical: 14,
    textAlign: 'center',
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.45)',
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginTop: 12,
  },
  sendButton: {
    marginTop: 16,
    borderRadius: 14,
    overflow: 'hidden',
  },
  sendFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
});
