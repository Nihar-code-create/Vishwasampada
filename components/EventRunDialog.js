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
import { COLORS, FONTS } from '../constants/theme';
import { ROLES } from '../constants/roles';
import { fetchEvents, runEvent } from '../lib/events';

const AUDIENCE_OPTIONS = [
  { key: 'everyone', label: 'Everyone' },
  { key: 'role', label: 'A specific role' },
  { key: 'participants_of', label: 'Participants of…' },
];

// Same small inline expand-in-place Dropdown used across the Events
// dialogs — duplicated again, none of these are exported from a shared
// file.
function Dropdown({ options, value, onChange, open, onOpenChange, placeholder }) {
  const current = options.find((o) => o.key === value);
  return (
    <View style={styles.dropdownWrap}>
      <Pressable style={styles.dropdown} onPress={() => onOpenChange(!open)}>
        <Text style={styles.dropdownText} numberOfLines={1}>
          {current ? current.label : placeholder}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={COLORS.grey500} />
      </Pressable>
      {open && (
        <View style={styles.dropdownPanel}>
          <ScrollView style={styles.dropdownScroll} nestedScrollEnabled>
            {options.map((opt) => (
              <Pressable
                key={opt.key}
                style={styles.dropdownRow}
                onPress={() => {
                  onChange(opt.key);
                  onOpenChange(false);
                }}
              >
                <Text style={styles.dropdownRowText} numberOfLines={1}>
                  {opt.label}
                </Text>
                {opt.key === value && <Ionicons name="checkmark" size={16} color={COLORS.grey100} />}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

// Names a message and picks an audience — Everyone, a specific role (any
// of constants/roles.js's ROLES, not just teacher/student), or every
// participant of another event (even one whose deadline has already
// passed — fetchEvents() already returns closed events too). Submits via
// lib/events.js's runEvent, which fans the message out through the
// existing notifications table.
export default function EventRunDialog({ visible, event, onClose }) {
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState('everyone');
  const [role, setRole] = useState(ROLES[0].key);
  const [sourceEventId, setSourceEventId] = useState('');
  const [otherEvents, setOtherEvents] = useState([]);
  const [audienceOpen, setAudienceOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [eventOpen, setEventOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notifiedCount, setNotifiedCount] = useState(null);

  useEffect(() => {
    if (!visible) return;
    setMessage('');
    setAudience('everyone');
    setRole(ROLES[0].key);
    setSourceEventId('');
    setError('');
    setNotifiedCount(null);
    fetchEvents().then(({ events }) => setOtherEvents(events));
  }, [visible, event]);

  if (!visible || !event) return null;

  const handleSend = async () => {
    setError('');
    if (!message.trim()) {
      setError('Write a message first.');
      return;
    }
    if (audience === 'participants_of' && !sourceEventId) {
      setError('Pick an event.');
      return;
    }
    setSending(true);
    const { notifiedCount: count, error: sendError } = await runEvent(event.id, {
      message: message.trim(),
      audience,
      role: audience === 'role' ? role : undefined,
      sourceEventId: audience === 'participants_of' ? sourceEventId : undefined,
    });
    setSending(false);
    if (sendError) {
      setError(sendError.message || 'Could not send this.');
      return;
    }
    setNotifiedCount(count);
  };

  const eventOptions = otherEvents.map((e) => ({ key: e.id, label: e.title }));

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <KeyboardAvoidingView
        style={styles.centerWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
      >
        <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>
              Run Event
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          {notifiedCount !== null ? (
            <View style={styles.doneWrap}>
              <Text style={styles.doneText}>Notified {notifiedCount} people.</Text>
              <Pressable style={styles.submitButton} onPress={onClose}>
                <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.submitFill}>
                  <Text style={styles.submitText}>Done</Text>
                </LinearGradient>
              </Pressable>
            </View>
          ) : (
            <>
              <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <TextInput
                  style={[styles.input, styles.multiline]}
                  placeholder="Message"
                  placeholderTextColor={COLORS.grey500}
                  multiline
                  value={message}
                  onChangeText={setMessage}
                />

                <Text style={styles.label}>Audience</Text>
                <Dropdown
                  options={AUDIENCE_OPTIONS}
                  value={audience}
                  onChange={setAudience}
                  open={audienceOpen}
                  onOpenChange={setAudienceOpen}
                />

                {audience === 'role' && (
                  <>
                    <Text style={styles.label}>Role</Text>
                    <Dropdown
                      options={ROLES}
                      value={role}
                      onChange={setRole}
                      open={roleOpen}
                      onOpenChange={setRoleOpen}
                    />
                  </>
                )}

                {audience === 'participants_of' && (
                  <>
                    <Text style={styles.label}>Event</Text>
                    <Dropdown
                      options={eventOptions}
                      value={sourceEventId}
                      onChange={setSourceEventId}
                      open={eventOpen}
                      onOpenChange={setEventOpen}
                      placeholder="Choose an event"
                    />
                  </>
                )}
              </ScrollView>

              <View style={styles.footer}>
                {!!error && <Text style={styles.error}>{error}</Text>}
                <Pressable style={styles.submitButton} onPress={handleSend} disabled={sending}>
                  <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.submitFill}>
                    {sending ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.submitText}>Send</Text>}
                  </LinearGradient>
                </Pressable>
              </View>
            </>
          )}
        </GlassSurface>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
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
  },
  cardContent: {
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 16,
  },
  title: {
    flex: 1,
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  scroll: {
    maxHeight: 360,
  },
  input: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 14,
  },
  multiline: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLORS.grey500,
    marginBottom: 6,
  },
  dropdownWrap: {
    marginBottom: 14,
  },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 46,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 14,
  },
  dropdownText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  dropdownPanel: {
    marginTop: 6,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated2,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder2,
  },
  dropdownScroll: {
    maxHeight: 220,
  },
  dropdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder2,
  },
  dropdownRowText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  footer: {
    paddingTop: 12,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
    marginBottom: 10,
  },
  submitButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  submitFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
  doneWrap: {
    gap: 16,
    paddingVertical: 10,
  },
  doneText: {
    fontFamily: FONTS.semiBold,
    fontSize: 15,
    color: COLORS.grey100,
    textAlign: 'center',
  },
});
