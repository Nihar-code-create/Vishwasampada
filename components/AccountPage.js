import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Country, State, City } from 'country-state-city';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import SignInPrompt from './SignInPrompt';
import { COLORS, FONTS } from '../constants/theme';
import { PFP_NUMBERS } from '../constants/avatars';
import { useAuth } from '../contexts/AuthContext';
import { useStreak } from '../contexts/StreakContext';
import { deleteAccount, updateAvatar, updateProfileDetails } from '../lib/profile';

const MAX_SUGGESTIONS = 5;

function filterByName(list, query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return list.filter((item) => item.name.toLowerCase().includes(q)).slice(0, MAX_SUGGESTIONS);
}

function formFromProfile(profile) {
  const country = profile?.country ?? '';
  const state = profile?.state ?? '';
  const countryMatch = Country.getAllCountries().find((c) => c.name === country);
  const countryCode = countryMatch?.isoCode ?? '';
  const stateMatch = countryCode
    ? State.getStatesOfCountry(countryCode).find((s) => s.name === state)
    : null;

  return {
    fullName: profile?.full_name ?? '',
    mobileNumber: profile?.mobile_number ?? '',
    country,
    countryCode,
    state,
    stateCode: stateMatch?.isoCode ?? '',
    city: profile?.city ?? '',
  };
}

function DetailRow({ label, value }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value?.trim() ? value : '—'}</Text>
    </View>
  );
}

function LocationField({ label, value, onChangeText, onFocus, active, suggestions, onSelect, editable = true }) {
  return (
    <View style={styles.locationField}>
      <TextInput
        style={[styles.input, styles.locationInput, !editable && styles.inputDisabled]}
        placeholder={label}
        placeholderTextColor="rgba(0,0,0,0.4)"
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        editable={editable}
      />
      {active && suggestions.length > 0 && (
        <View style={styles.suggestions}>
          {suggestions.map((item) => (
            <Pressable
              key={item.isoCode ?? item.name}
              style={styles.suggestionRow}
              onPress={() => onSelect(item)}
            >
              <Text style={styles.suggestionText}>{item.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export default function AccountPage() {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { streak } = useStreak();
  const [mode, setMode] = useState('view');
  const [form, setForm] = useState(() => formFromProfile(profile));
  const [activeField, setActiveField] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectingNumber, setSelectingNumber] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [deleteStage, setDeleteStage] = useState('none');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Reached directly from the bottom bar now, so a signed-out visitor can
  // land here — every hook above still runs unconditionally either way.
  if (!user) {
    return <SignInPrompt message="Sign in to view and manage your account." />;
  }

  const startEditing = () => {
    setForm(formFromProfile(profile));
    setError('');
    setActiveField(null);
    setMode('edit');
  };

  const resetDelete = () => {
    setDeleteStage('none');
    setDeletePassword('');
    setDeleteError('');
    setDeleting(false);
  };

  const cancelEditing = () => {
    setError('');
    setActiveField(null);
    resetDelete();
    setMode('view');
  };

  const confirmDeleteAccount = async () => {
    if (!deletePassword) {
      setDeleteError('Enter your password.');
      return;
    }
    setDeleteError('');
    setDeleting(true);
    const { error: deleteErr } = await deleteAccount(deletePassword);
    setDeleting(false);

    if (deleteErr) {
      setDeleteError(deleteErr.message || 'Could not delete account. Please try again.');
      return;
    }
    await signOut();
  };

  const choosePfp = async (pfpNumber) => {
    if (pfpNumber === profile?.pfp_number) {
      setPickerOpen(false);
      return;
    }
    setError('');
    setSelectingNumber(pfpNumber);
    const { error: updateError } = await updateAvatar(user.id, pfpNumber);
    setSelectingNumber(null);

    if (updateError) {
      setError('Could not update your picture. Please try again.');
      return;
    }
    setPickerOpen(false);
    refreshProfile();
  };

  const countrySuggestions = filterByName(Country.getAllCountries(), form.country);
  const stateSuggestions = form.countryCode
    ? filterByName(State.getStatesOfCountry(form.countryCode), form.state)
    : [];
  const citySuggestions =
    form.countryCode && form.stateCode
      ? filterByName(City.getCitiesOfState(form.countryCode, form.stateCode), form.city)
      : [];

  const selectCountry = (item) => {
    setForm((f) => ({ ...f, country: item.name, countryCode: item.isoCode, state: '', stateCode: '', city: '' }));
    setActiveField(null);
  };

  const selectState = (item) => {
    setForm((f) => ({ ...f, state: item.name, stateCode: item.isoCode, city: '' }));
    setActiveField(null);
  };

  const selectCity = (item) => {
    setForm((f) => ({ ...f, city: item.name }));
    setActiveField(null);
  };

  const saveDetails = async () => {
    const trimmedName = form.fullName.trim();
    if (!trimmedName) {
      setError('Full name is required.');
      return;
    }

    setError('');
    setSaving(true);
    const { error: updateError } = await updateProfileDetails(user.id, {
      fullName: trimmedName,
      mobileNumber: form.mobileNumber.trim(),
      country: form.country.trim(),
      state: form.state.trim(),
      city: form.city.trim(),
    });
    setSaving(false);

    if (updateError) {
      setError('Could not save your details. Please try again.');
      return;
    }
    refreshProfile();
    setMode('view');
  };

  return (
    <View style={styles.container}>
      <GlassSurface radius={22} intensity={45} contentStyle={styles.avatarCard}>
        <View style={styles.avatarWrap}>
          <Avatar pfpNumber={profile?.pfp_number} size={88} />
          <Pressable
            style={styles.editBadge}
            onPress={() => setPickerOpen((v) => !v)}
            hitSlop={8}
          >
            <Ionicons name="pencil" size={13} color="#1c1408" />
          </Pressable>
        </View>
        <Text style={styles.email} numberOfLines={1}>
          {user?.email}
        </Text>

        {pickerOpen && (
          <>
            <Text style={styles.label}>Choose a picture</Text>
            <View style={styles.presetGrid}>
              {PFP_NUMBERS.map((pfpNumber) => {
                const isSelected = pfpNumber === profile?.pfp_number;
                return (
                  <Pressable
                    key={pfpNumber}
                    onPress={() => choosePfp(pfpNumber)}
                    style={[styles.presetSlot, isSelected && styles.presetSlotSelected]}
                  >
                    {selectingNumber === pfpNumber ? (
                      <View style={styles.presetLoading}>
                        <ActivityIndicator size="small" color="#1c1408" />
                      </View>
                    ) : (
                      <Avatar pfpNumber={pfpNumber} size={48} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
      </GlassSurface>

      {mode === 'view' ? (
        <GlassSurface radius={22} intensity={45} contentStyle={styles.formCard}>
          <Text style={styles.label}>Your details</Text>

          <DetailRow label="Full name" value={profile?.full_name} />
          <DetailRow label="Mobile number" value={profile?.mobile_number} />
          <DetailRow label="Country" value={profile?.country} />
          <DetailRow label="State" value={profile?.state} />
          <DetailRow label="City" value={profile?.city} />
          <DetailRow label="Streak" value={String(streak ?? 0)} />
          <DetailRow label="Role" value={profile?.role} />

          <Pressable style={styles.saveButton} onPress={startEditing}>
            <LinearGradient
              colors={COLORS.indicator}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.saveButtonFill}
            >
              <Text style={styles.saveButtonText}>Edit Profile</Text>
            </LinearGradient>
          </Pressable>

          {!!error && <Text style={styles.error}>{error}</Text>}
        </GlassSurface>
      ) : (
        <GlassSurface radius={22} intensity={45} contentStyle={styles.formCard}>
          <Text style={styles.label}>Full name</Text>
          <TextInput
            style={styles.input}
            value={form.fullName}
            onChangeText={(text) => setForm((f) => ({ ...f, fullName: text }))}
            onFocus={() => setActiveField(null)}
            placeholder="Your name"
            placeholderTextColor="rgba(0,0,0,0.4)"
          />

          <Text style={styles.label}>Mobile number</Text>
          <TextInput
            style={styles.input}
            value={form.mobileNumber}
            onChangeText={(text) => setForm((f) => ({ ...f, mobileNumber: text }))}
            onFocus={() => setActiveField(null)}
            keyboardType="phone-pad"
            placeholder="Mobile number"
            placeholderTextColor="rgba(0,0,0,0.4)"
          />

          <Text style={styles.label}>Location</Text>
          <LocationField
            label="Country"
            value={form.country}
            onChangeText={(text) => {
              setForm((f) => ({ ...f, country: text, countryCode: '', state: '', stateCode: '', city: '' }));
              setActiveField('country');
            }}
            onFocus={() => setActiveField('country')}
            active={activeField === 'country'}
            suggestions={countrySuggestions}
            onSelect={selectCountry}
          />
          <LocationField
            label={form.countryCode ? 'State' : 'State (pick a country first)'}
            value={form.state}
            onChangeText={(text) => {
              setForm((f) => ({ ...f, state: text, stateCode: '', city: '' }));
              setActiveField('state');
            }}
            onFocus={() => setActiveField('state')}
            active={activeField === 'state'}
            suggestions={stateSuggestions}
            onSelect={selectState}
            editable={!!form.countryCode}
          />
          <LocationField
            label={form.stateCode ? 'City' : 'City (pick a state first)'}
            value={form.city}
            onChangeText={(text) => {
              setForm((f) => ({ ...f, city: text }));
              setActiveField('city');
            }}
            onFocus={() => setActiveField('city')}
            active={activeField === 'city'}
            suggestions={citySuggestions}
            onSelect={selectCity}
            editable={!!form.stateCode}
          />

          <DetailRow label="Streak" value={String(streak ?? 0)} />
          <DetailRow label="Role" value={profile?.role} />

          <View style={styles.editActions}>
            <Pressable style={styles.cancelButton} onPress={cancelEditing} disabled={saving}>
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </Pressable>
            <Pressable style={[styles.saveButton, styles.saveButtonFlex]} onPress={saveDetails} disabled={saving}>
              <LinearGradient
                colors={COLORS.indicator}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.saveButtonFill}
              >
                {saving ? (
                  <ActivityIndicator color="#1c1408" />
                ) : (
                  <Text style={styles.saveButtonText}>Save</Text>
                )}
              </LinearGradient>
            </Pressable>
          </View>

          {!!error && <Text style={styles.error}>{error}</Text>}

          <View style={styles.dangerZone}>
            {deleteStage === 'none' && (
              <Pressable onPress={() => setDeleteStage('confirm')}>
                <Text style={styles.deleteLink}>Delete Account</Text>
              </Pressable>
            )}

            {deleteStage === 'confirm' && (
              <View style={styles.dangerPanel}>
                <Text style={styles.dangerText}>
                  Are you sure you want to delete your account? You will lose all your data.
                </Text>
                <View style={styles.editActions}>
                  <Pressable style={styles.cancelButton} onPress={resetDelete}>
                    <Text style={styles.cancelButtonText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.deleteButton, styles.saveButtonFlex]}
                    onPress={() => setDeleteStage('password')}
                  >
                    <Text style={styles.deleteButtonText}>Yes, Delete</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {deleteStage === 'password' && (
              <View style={styles.dangerPanel}>
                <Text style={styles.dangerText}>Enter your password to confirm deletion.</Text>
                <TextInput
                  style={styles.input}
                  value={deletePassword}
                  onChangeText={(text) => {
                    setDeletePassword(text);
                    setDeleteError('');
                  }}
                  placeholder="Password"
                  placeholderTextColor="rgba(0,0,0,0.4)"
                  secureTextEntry
                />
                {!!deleteError && <Text style={styles.error}>{deleteError}</Text>}
                <View style={styles.editActions}>
                  <Pressable style={styles.cancelButton} onPress={resetDelete} disabled={deleting}>
                    <Text style={styles.cancelButtonText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.deleteButton, styles.saveButtonFlex]}
                    onPress={confirmDeleteAccount}
                    disabled={deleting}
                  >
                    {deleting ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.deleteButtonText}>Delete Account</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        </GlassSurface>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
  },
  avatarCard: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 10,
  },
  avatarWrap: {
    position: 'relative',
  },
  editBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#f3d98b',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  email: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: 'rgba(0,0,0,0.55)',
    marginBottom: 6,
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 10,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
  },
  presetSlot: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  presetSlotSelected: {
    borderColor: '#d4af37',
  },
  presetLoading: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  formCard: {
    padding: 20,
    gap: 4,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  detailLabel: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
  },
  detailValue: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
    maxWidth: '60%',
    textAlign: 'right',
  },
  input: {
    height: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 12,
  },
  inputDisabled: {
    opacity: 0.5,
  },
  locationField: {
    marginBottom: 12,
  },
  locationInput: {
    marginBottom: 0,
  },
  suggestions: {
    marginTop: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.92)',
    overflow: 'hidden',
  },
  suggestionRow: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  suggestionText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  editActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  cancelButton: {
    flex: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  cancelButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  saveButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  saveButtonFlex: {
    flex: 1,
  },
  saveButtonFill: {
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#1c1408',
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginTop: 10,
  },
  dangerZone: {
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.08)',
    alignItems: 'center',
  },
  deleteLink: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#dc2626',
  },
  dangerPanel: {
    width: '100%',
    gap: 4,
  },
  dangerText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#b91c1c',
    marginBottom: 12,
  },
  deleteButton: {
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    backgroundColor: '#dc2626',
  },
  deleteButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#fff',
  },
});
