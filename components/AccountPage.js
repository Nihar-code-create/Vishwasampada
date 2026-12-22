import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Country, State, City } from 'country-state-city';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import SignInPrompt from './SignInPrompt';
import AvatarCropperModal from './AvatarCropperModal';
import BirthdayDatePicker from './BirthdayDatePicker';
import { COLORS, FONTS } from '../constants/theme';
import { PFP_NUMBERS } from '../constants/avatars';
import { REQUIRES_SCHOOL, occupationInfo } from '../constants/occupations';
import { useAuth } from '../contexts/AuthContext';
import { useStreak } from '../contexts/StreakContext';
import { useLanguage } from '../contexts/LanguageContext';
import { deleteAccount, updateAvatar, updateAvatarPhoto, updateBirthday, updateProfileDetails, updateProfileVisibility } from '../lib/profile';
import { calculateAge, formatBirthday, fromISODate, toISODate } from '../lib/birthday';
import { getBaseUrl, setBaseUrl, SERVER_URL_OVERRIDE_ENABLED } from '../lib/serverConfig';

const DEFAULT_BIRTHDAY_YEAR = new Date().getFullYear() - 20;

const MAX_SUGGESTIONS = 5;

// Picks a photo from the gallery — no native crop here, since
// AvatarCropperModal below is the in-app drag-to-reposition/pinch-to-zoom
// cropper the user adjusts the square framing with. Imported lazily: this
// native module only exists once the app has been rebuilt with it
// included, and a top-level import would crash older builds.
async function pickAvatarPhoto() {
  let ImagePicker;
  try {
    ImagePicker = await import('expo-image-picker');
  } catch {
    return { error: new Error('Photo upload needs an app update. Please try again after the app is updated.') };
  }
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { error: new Error('Photo library permission is required to choose a picture.') };
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 1,
  });
  if (result.canceled || !result.assets?.[0]) return { uri: null, error: null };
  return { uri: result.assets[0].uri, error: null };
}

// Resizes + compresses the already-cropped photo right before it's
// uploaded (triggered by the user tapping Upload, not right after cropping).
async function compressAvatarPhoto(uri) {
  let ImageManipulator, SaveFormat;
  try {
    ({ ImageManipulator, SaveFormat } = await import('expo-image-manipulator'));
  } catch {
    return { error: new Error('Photo upload needs an app update. Please try again after the app is updated.') };
  }
  const rendered = await ImageManipulator.manipulate(uri).resize({ width: 512, height: 512 }).renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.6, base64: true });
  return { asset: { base64: saved.base64, mimeType: 'image/jpeg' }, error: null };
}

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
    schoolName: profile?.school_name ?? '',
    schoolClass: profile?.school_class ?? '',
    rollNumber: profile?.roll_number ?? '',
    birthdayDate: fromISODate(profile?.date_of_birth) ?? { day: 1, month: 0, year: DEFAULT_BIRTHDAY_YEAR },
  };
}

const TUTOR_STATUS_LABEL = {
  pending: 'Pending verification',
  verified: 'Verified',
  denied: 'Not approved',
};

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
        placeholderTextColor="rgba(255,255,255,0.35)"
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
  const { user, profile, profileError, refreshProfile, signOut } = useAuth();
  const { streak } = useStreak();
  const { t } = useLanguage();
  const [mode, setMode] = useState('view');
  const [form, setForm] = useState(() => formFromProfile(profile));
  const [activeField, setActiveField] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectingNumber, setSelectingNumber] = useState(null);
  const [cropperUri, setCropperUri] = useState(null);
  const [pendingPhotoUri, setPendingPhotoUri] = useState(null);
  const [pickingPhoto, setPickingPhoto] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [updatingVisibility, setUpdatingVisibility] = useState(false);

  const [deleteStage, setDeleteStage] = useState('none');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const [serverUrl, setServerUrl] = useState('');
  const [editingServerUrl, setEditingServerUrl] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState('');
  const [serverUrlError, setServerUrlError] = useState('');
  const [savingServerUrl, setSavingServerUrl] = useState(false);

  useEffect(() => {
    getBaseUrl().then((url) => setServerUrl(url || ''));
  }, []);

  const startEditingServerUrl = () => {
    setServerUrlInput(serverUrl);
    setServerUrlError('');
    setEditingServerUrl(true);
  };

  const saveServerUrl = async () => {
    const trimmed = serverUrlInput.trim();
    if (!trimmed) {
      setServerUrlError('Enter a server address.');
      return;
    }
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
    setSavingServerUrl(true);
    // Switching backends means the current session's tokens belong to a
    // different server than the one we're about to talk to, so sign out
    // rather than leave the app sending a now-meaningless token.
    await setBaseUrl(withScheme);
    await signOut();
    setServerUrl(withScheme);
    setSavingServerUrl(false);
    setEditingServerUrl(false);
  };

  // Reached directly from the bottom bar now, so a signed-out visitor can
  // land here — every hook above still runs unconditionally either way.
  if (!user) {
    return <SignInPrompt message="Sign in to view and manage your account." />;
  }

  // Previously fell straight through to the normal view even when the
  // profile fetch had failed, rendering every field as an empty "—" with
  // no indication anything was wrong. Show the actual error instead, with
  // a way to retry, while still signed in.
  if (!profile) {
    return (
      <GlassSurface radius={22} intensity={45} contentStyle={styles.errorCard}>
        {profileError ? (
          <>
            <Text style={styles.errorTitle}>Couldn&rsquo;t load your account</Text>
            <Text style={styles.errorMessage}>{profileError.message || 'Something went wrong.'}</Text>
            <Pressable style={styles.retryButton} onPress={refreshProfile}>
              <Text style={styles.retryButtonText}>Retry</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={COLORS.grey300} />
        )}
      </GlassSurface>
    );
  }

  const startEditing = () => {
    setForm(formFromProfile(profile));
    setError('');
    setActiveField(null);
    setMode('edit');
  };

  const handleToggleVisibility = async () => {
    setUpdatingVisibility(true);
    const { error: visibilityError } = await updateProfileVisibility(!profile?.is_public);
    setUpdatingVisibility(false);
    if (!visibilityError) refreshProfile();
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

  // Step 1: pick, then hand off to the interactive cropper (drag/pinch).
  const handlePickPhoto = async () => {
    setError('');
    setPickingPhoto(true);
    const { uri, error: pickError } = await pickAvatarPhoto();
    setPickingPhoto(false);
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (!uri) return;
    setCropperUri(uri);
  };

  // Step 2: the cropper hands back the cropped square — shows a preview
  // with Upload/Cancel instead of uploading right away.
  const handleCropped = (croppedUri) => {
    setCropperUri(null);
    setPendingPhotoUri(croppedUri);
  };

  // Step 3: only compresses + uploads once the user confirms the crop.
  const handleConfirmUploadPhoto = async () => {
    setError('');
    setUploadingPhoto(true);
    const { asset, error: compressError } = await compressAvatarPhoto(pendingPhotoUri);
    if (compressError) {
      setUploadingPhoto(false);
      setError(compressError.message);
      return;
    }

    const { error: uploadError } = await updateAvatarPhoto(asset.base64, asset.mimeType);
    setUploadingPhoto(false);

    if (uploadError) {
      setError('Could not update your picture. Please try again.');
      return;
    }
    setPendingPhotoUri(null);
    setPickerOpen(false);
    refreshProfile();
  };

  const handleCancelPendingPhoto = () => {
    setPendingPhotoUri(null);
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
      schoolName: form.schoolName.trim(),
      schoolClass: form.schoolClass.trim(),
      rollNumber: form.rollNumber.trim(),
    });

    // Only actually writes a birthday if one already existed (editing it) or
    // the user touched the picker away from its default placeholder value —
    // otherwise opening "Edit Profile" to change something unrelated would
    // silently invent a birthday for an account that never set one.
    const originalBirthday = fromISODate(profile?.date_of_birth);
    const birthdayChanged = JSON.stringify(originalBirthday) !== JSON.stringify(form.birthdayDate);
    let birthdayError = null;
    if (profile?.date_of_birth || birthdayChanged) {
      ({ error: birthdayError } = await updateBirthday(toISODate(form.birthdayDate)));
    }

    setSaving(false);

    if (updateError || birthdayError) {
      setError('Could not save your details. Please try again.');
      return;
    }
    refreshProfile();
    setMode('view');
  };

  const isPublic = profile?.is_public ?? true;

  return (
    <View style={styles.container}>
      <Pressable
        style={styles.visibilityRow}
        onPress={handleToggleVisibility}
        disabled={updatingVisibility}
      >
        <View style={styles.visibilityText}>
          <Text style={styles.visibilityLabel}>Profile visibility</Text>
          <Text style={styles.visibilityHint}>
            {isPublic ? 'Anyone can view your full profile.' : 'Others only see your name and picture.'}
          </Text>
        </View>
        {updatingVisibility ? (
          <ActivityIndicator size="small" color={COLORS.grey300} />
        ) : (
          <View style={[styles.visibilityPill, isPublic ? styles.visibilityPillPublic : styles.visibilityPillPrivate]}>
            <Ionicons name={isPublic ? 'earth' : 'lock-closed'} size={13} color="#ffffff" />
            <Text style={styles.visibilityPillText}>{isPublic ? 'Public' : 'Private'}</Text>
          </View>
        )}
      </Pressable>

      <GlassSurface radius={22} intensity={45} contentStyle={styles.avatarCard}>
        <View style={styles.avatarWrap}>
          <Avatar pfpNumber={profile?.pfp_number} pfpUrl={profile?.pfp_url} size={88} />
          <Pressable
            style={styles.editBadge}
            onPress={() => {
              setPickerOpen((v) => !v);
              setPendingPhotoUri(null);
              setCropperUri(null);
            }}
            hitSlop={8}
          >
            <Ionicons name="pencil" size={13} color="#1c1408" />
          </Pressable>
        </View>
        <Text style={styles.email} numberOfLines={1}>
          {user?.email}
        </Text>

        {pickerOpen && pendingPhotoUri && (
          <>
            <Text style={styles.label}>Use this picture?</Text>
            <View style={styles.photoPreviewWrap}>
              <Image source={{ uri: pendingPhotoUri }} style={styles.photoPreview} />
            </View>
            <View style={styles.photoConfirmActions}>
              <Pressable
                style={styles.photoCancelButton}
                onPress={handleCancelPendingPhoto}
                disabled={uploadingPhoto}
              >
                <Text style={styles.photoCancelButtonText}>Choose another</Text>
              </Pressable>
              <Pressable
                style={[styles.photoUploadButton, styles.photoActionFlex]}
                onPress={handleConfirmUploadPhoto}
                disabled={uploadingPhoto}
              >
                {uploadingPhoto ? (
                  <ActivityIndicator size="small" color="#1c1408" />
                ) : (
                  <Text style={styles.photoUploadButtonText}>Upload</Text>
                )}
              </Pressable>
            </View>
          </>
        )}

        {pickerOpen && !pendingPhotoUri && (
          <>
            <Text style={styles.label}>Choose a picture</Text>
            <View style={styles.presetGrid}>
              <Pressable
                onPress={handlePickPhoto}
                disabled={pickingPhoto}
                style={styles.presetSlot}
              >
                {pickingPhoto ? (
                  <View style={styles.presetLoading}>
                    <ActivityIndicator size="small" color={COLORS.grey300} />
                  </View>
                ) : (
                  <View style={styles.uploadSlot}>
                    <Ionicons name="image-outline" size={20} color={COLORS.grey300} />
                  </View>
                )}
              </Pressable>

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

          {!!profile?.username && <DetailRow label="Username" value={`@${profile.username}`} />}
          <DetailRow label="Full name" value={profile?.full_name} />
          <DetailRow label="Mobile number" value={profile?.mobile_number} />
          <DetailRow label="Country" value={profile?.country} />
          <DetailRow label="State" value={profile?.state} />
          <DetailRow label="City" value={profile?.city} />
          <DetailRow
            label="Occupation"
            value={occupationInfo(profile?.occupation) ? t(`occupations.${occupationInfo(profile?.occupation).labelKey}`) : null}
          />
          {REQUIRES_SCHOOL.has(profile?.occupation) && (
            <DetailRow label="School name" value={profile?.school_name} />
          )}
          {profile?.occupation === 'student' && (
            <>
              <DetailRow label="Class" value={profile?.school_class} />
              <DetailRow label="Roll number" value={profile?.roll_number} />
            </>
          )}
          {profile?.occupation === 'cap_tutor' && (
            <DetailRow
              label="Tutor verification"
              value={TUTOR_STATUS_LABEL[profile?.tutor_status] || 'Pending verification'}
            />
          )}
          <DetailRow
            label="Birthday"
            value={
              profile?.date_of_birth
                ? `${formatBirthday(profile.date_of_birth)} (${calculateAge(profile.date_of_birth)} yrs)`
                : null
            }
          />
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
            placeholderTextColor="rgba(255,255,255,0.35)"
          />

          <Text style={styles.label}>Mobile number</Text>
          <TextInput
            style={styles.input}
            value={form.mobileNumber}
            onChangeText={(text) => setForm((f) => ({ ...f, mobileNumber: text }))}
            onFocus={() => setActiveField(null)}
            keyboardType="phone-pad"
            placeholder="Mobile number"
            placeholderTextColor="rgba(255,255,255,0.35)"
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

          <DetailRow
            label="Occupation"
            value={occupationInfo(profile?.occupation) ? t(`occupations.${occupationInfo(profile?.occupation).labelKey}`) : null}
          />

          {REQUIRES_SCHOOL.has(profile?.occupation) && (
            <>
              <Text style={styles.label}>School name</Text>
              <TextInput
                style={styles.input}
                value={form.schoolName}
                onChangeText={(text) => setForm((f) => ({ ...f, schoolName: text }))}
                onFocus={() => setActiveField(null)}
                placeholder="School name"
                placeholderTextColor="rgba(255,255,255,0.35)"
              />
            </>
          )}

          {profile?.occupation === 'student' && (
            <>
              <Text style={styles.label}>Class</Text>
              <TextInput
                style={styles.input}
                value={form.schoolClass}
                onChangeText={(text) => setForm((f) => ({ ...f, schoolClass: text }))}
                onFocus={() => setActiveField(null)}
                placeholder="Class"
                placeholderTextColor="rgba(255,255,255,0.35)"
              />

              <Text style={styles.label}>Roll number</Text>
              <TextInput
                style={styles.input}
                value={form.rollNumber}
                onChangeText={(text) => setForm((f) => ({ ...f, rollNumber: text }))}
                onFocus={() => setActiveField(null)}
                placeholder="Roll number"
                placeholderTextColor="rgba(255,255,255,0.35)"
              />
            </>
          )}

          {profile?.occupation === 'cap_tutor' && (
            <DetailRow
              label="Tutor verification"
              value={TUTOR_STATUS_LABEL[profile?.tutor_status] || 'Pending verification'}
            />
          )}

          <Text style={styles.label}>Birthday</Text>
          <View style={styles.birthdayPickerRow}>
            <BirthdayDatePicker
              day={form.birthdayDate.day}
              month={form.birthdayDate.month}
              year={form.birthdayDate.year}
              onChange={(birthdayDate) => setForm((f) => ({ ...f, birthdayDate }))}
            />
          </View>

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

          {/* Development affordance only — see lib/serverConfig.js. A release
              build always uses its own baked-in backend, so there is nothing
              here for a user to change (and exposing it would mean shipping
              a way to point the app at an arbitrary host). */}
          {SERVER_URL_OVERRIDE_ENABLED && (
          <View style={styles.serverZone}>
            <Text style={styles.serverLabel}>Server URL</Text>
            {editingServerUrl ? (
              <>
                <TextInput
                  style={styles.input}
                  value={serverUrlInput}
                  onChangeText={(text) => {
                    setServerUrlInput(text);
                    setServerUrlError('');
                  }}
                  placeholder="http://192.168.1.5:3000"
                  placeholderTextColor="rgba(255,255,255,0.35)"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  editable={!savingServerUrl}
                />
                {!!serverUrlError && <Text style={styles.error}>{serverUrlError}</Text>}
                <Text style={styles.serverHint}>Changing this signs you out so you can sign back in on the new server.</Text>
                <View style={styles.editActions}>
                  <Pressable style={styles.cancelButton} onPress={() => setEditingServerUrl(false)} disabled={savingServerUrl}>
                    <Text style={styles.cancelButtonText}>Cancel</Text>
                  </Pressable>
                  <Pressable style={[styles.saveButton, styles.saveButtonFlex]} onPress={saveServerUrl} disabled={savingServerUrl}>
                    <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.saveButtonFill}>
                      {savingServerUrl ? (
                        <ActivityIndicator color="#1c1408" />
                      ) : (
                        <Text style={styles.saveButtonText}>Save</Text>
                      )}
                    </LinearGradient>
                  </Pressable>
                </View>
              </>
            ) : (
              <View style={styles.serverRow}>
                <Text style={styles.serverValue} numberOfLines={1}>{serverUrl || 'Not set'}</Text>
                <Pressable onPress={startEditingServerUrl}>
                  <Text style={styles.serverChangeLink}>Change</Text>
                </Pressable>
              </View>
            )}
          </View>
          )}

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
                  placeholderTextColor="rgba(255,255,255,0.35)"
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

      <AvatarCropperModal
        visible={!!cropperUri}
        uri={cropperUri}
        onCancel={() => setCropperUri(null)}
        onCropped={handleCropped}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
  },
  visibilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  visibilityText: {
    flex: 1,
  },
  visibilityLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#ffffff',
  },
  visibilityHint: {
    marginTop: 2,
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(255,255,255,0.75)',
  },
  visibilityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  visibilityPillPublic: {
    backgroundColor: '#16a34a',
  },
  visibilityPillPrivate: {
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  visibilityPillText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#ffffff',
  },
  avatarCard: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 10,
  },
  errorCard: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 20,
    gap: 8,
  },
  errorTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  errorMessage: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.grey300,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.textAccent,
  },
  retryButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#1c1408',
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
    color: COLORS.grey300,
    marginBottom: 6,
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLORS.grey500,
    marginBottom: 10,
  },
  birthdayPickerRow: {
    marginBottom: 14,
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
  uploadSlot: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.glassTop,
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder2,
    borderStyle: 'dashed',
  },
  photoPreviewWrap: {
    alignItems: 'center',
  },
  photoPreview: {
    width: 96,
    height: 96,
    borderRadius: 16,
    backgroundColor: COLORS.glassTop,
  },
  photoConfirmActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    width: '100%',
  },
  photoActionFlex: {
    flex: 1,
  },
  photoCancelButton: {
    flex: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    backgroundColor: COLORS.glassTop,
  },
  photoCancelButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  photoUploadButton: {
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    backgroundColor: '#f3d98b',
  },
  photoUploadButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#1c1408',
  },
  presetLoading: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.glassTop,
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
    borderBottomColor: COLORS.glassBorder2,
  },
  detailLabel: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.grey500,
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
    backgroundColor: COLORS.glassTop,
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
    backgroundColor: COLORS.bgElevated2,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
    overflow: 'hidden',
  },
  suggestionRow: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder2,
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
    backgroundColor: COLORS.glassTop,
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
    color: COLORS.grey100,
    marginTop: 10,
  },
  serverZone: {
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.glassBorder2,
  },
  serverLabel: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  serverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  serverValue: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.mutedInk,
  },
  serverChangeLink: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.grey300,
  },
  serverHint: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: COLORS.mutedInk,
    marginBottom: 10,
  },
  dangerZone: {
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.glassBorder2,
    alignItems: 'center',
  },
  deleteLink: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.grey100,
  },
  dangerPanel: {
    width: '100%',
    gap: 4,
  },
  dangerText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.grey100,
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
