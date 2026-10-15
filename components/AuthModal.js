import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Country, State, City } from 'country-state-city';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { OCCUPATIONS, REQUIRES_SCHOOL, occupationInfo } from '../constants/occupations';
import { useAuth } from '../contexts/AuthContext';
import { clearBaseUrl } from '../lib/serverConfig';

const EMPTY_FORM = {
  email: '',
  password: '',
  confirmPassword: '',
  fullName: '',
  mobileNumber: '',
  country: '',
  countryCode: '',
  state: '',
  stateCode: '',
  city: '',
  occupation: '',
  schoolName: '',
  schoolClass: '',
  rollNumber: '',
  tutorIdPhoto: null,
};

const MAX_SUGGESTIONS = 5;

function filterByName(list, query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return list.filter((item) => item.name.toLowerCase().includes(q)).slice(0, MAX_SUGGESTIONS);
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

function OccupationField({ value, open, onToggle, onSelect }) {
  const selected = occupationInfo(value);
  return (
    <View style={styles.occupationField}>
      <Pressable style={[styles.input, styles.occupationInput]} onPress={onToggle}>
        <Text style={selected ? styles.occupationValueText : styles.occupationPlaceholder}>
          {selected ? selected.label : 'Occupation'}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(0,0,0,0.5)" />
      </Pressable>
      {open && (
        <View style={styles.suggestions}>
          {OCCUPATIONS.map((item) => (
            <Pressable key={item.key} style={styles.suggestionRow} onPress={() => onSelect(item.key)}>
              <Text style={styles.suggestionText}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function TutorIdPhotoField({ photo, onPick, error }) {
  return (
    <View style={styles.tutorPhotoField}>
      <Text style={styles.tutorPhotoLabel}>Photo of your CAP tutor ID card</Text>
      <Pressable style={styles.tutorPhotoBox} onPress={onPick}>
        {photo ? (
          <Image source={{ uri: photo.uri }} style={styles.tutorPhotoPreview} resizeMode="cover" />
        ) : (
          <View style={styles.tutorPhotoPlaceholder}>
            <Ionicons name="camera-outline" size={22} color="rgba(0,0,0,0.4)" />
            <Text style={styles.tutorPhotoPlaceholderText}>Tap to upload</Text>
          </View>
        )}
      </Pressable>
      <Text style={styles.tutorPhotoHint}>
        Your CAP tutor features unlock after a mod verifies your ID (usually within 2 days).
      </Text>
    </View>
  );
}

function PasswordField({ placeholder, value, onChangeText, onFocus }) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.passwordWrap}>
      <TextInput
        style={[styles.input, styles.passwordInput]}
        placeholder={placeholder}
        placeholderTextColor="rgba(0,0,0,0.4)"
        secureTextEntry={!visible}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
      />
      <Pressable style={styles.eyeButton} onPress={() => setVisible((v) => !v)} hitSlop={8}>
        <Ionicons
          name={visible ? 'eye-off-outline' : 'eye-outline'}
          size={18}
          color="rgba(0,0,0,0.5)"
        />
      </Pressable>
    </View>
  );
}

export default function AuthModal({ visible, onClose }) {
  const { signIn, signUp, refreshProfile } = useAuth();
  const { height: windowHeight } = useWindowDimensions();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [fetchingAccount, setFetchingAccount] = useState(false);
  const [error, setError] = useState('');
  const [activeField, setActiveField] = useState(null);
  const [occupationOpen, setOccupationOpen] = useState(false);

  // Without this, AuthModal stays mounted (just invisible) even when
  // visible=false. It's rendered in two places at once — SideMenu (always
  // present) and SignInPrompt (shown on the Account page while signed out)
  // — so without unmounting, Android ends up with two native Modal windows
  // alive simultaneously, which breaks the visible one's layout (the same
  // root cause behind the Strict Mode dialogs' unresponsive touches).
  if (!visible) return null;

  const update = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const selectOccupation = (key) => {
    setForm((f) => ({
      ...f,
      occupation: key,
      // Clear fields that don't apply to the newly chosen occupation.
      schoolName: REQUIRES_SCHOOL.has(key) ? f.schoolName : '',
      schoolClass: key === 'student' ? f.schoolClass : '',
      rollNumber: key === 'student' ? f.rollNumber : '',
      tutorIdPhoto: key === 'cap_tutor' ? f.tutorIdPhoto : null,
    }));
    setOccupationOpen(false);
  };

  const pickTutorIdPhoto = async () => {
    // Imported lazily: this native module only exists once the app has been
    // rebuilt with it included, and a top-level import would crash the whole
    // app on older builds before that rebuild happens.
    let ImagePicker;
    try {
      ImagePicker = await import('expo-image-picker');
    } catch {
      setError('Photo upload needs an app update. Please try again after the app is updated.');
      return;
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Photo library permission is required to upload your ID card.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.5,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setError('');
    setForm((f) => ({
      ...f,
      tutorIdPhoto: { uri: asset.uri, base64: asset.base64, mimeType: asset.mimeType || 'image/jpeg' },
    }));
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
    setForm((f) => ({
      ...f,
      country: item.name,
      countryCode: item.isoCode,
      state: '',
      stateCode: '',
      city: '',
    }));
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

  const handleSubmit = async () => {
    setError('');

    if (!form.email || !form.password) {
      setError('Email and password are required.');
      return;
    }

    if (mode === 'signup' && form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    if (mode === 'signup') {
      if (!form.occupation) {
        setError('Please select your occupation.');
        return;
      }
      if (REQUIRES_SCHOOL.has(form.occupation) && !form.schoolName.trim()) {
        setError('School name is required.');
        return;
      }
      if (form.occupation === 'student' && (!form.schoolClass.trim() || !form.rollNumber.trim())) {
        setError('Class and roll number are required.');
        return;
      }
      if (form.occupation === 'cap_tutor' && !form.tutorIdPhoto) {
        setError('Please upload a photo of your CAP tutor ID card.');
        return;
      }
    }

    setLoading(true);
    const { error: authError } =
      mode === 'login'
        ? await signIn({ email: form.email, password: form.password })
        : await signUp(form);
    setLoading(false);

    if (authError) {
      setError(authError.message);
      return;
    }

    // Pull the account's profile row before letting the app through, so the
    // rest of the UI (role, streak, strict mode, etc.) never renders against
    // a stale or empty profile left over from the previous session.
    setFetchingAccount(true);
    await refreshProfile();
    setFetchingAccount(false);

    setForm(EMPTY_FORM);
    onClose();
  };

  // The Server URL setting lives on the Account page, which requires being
  // signed in — leaving no way back for someone stuck with a wrong/
  // unreachable address (can't log in without a working URL, can't reach
  // the setting to fix it without logging in first). This is that escape
  // hatch: clearing it flips App.js's serverReady check back to false,
  // which sends the whole app back to the "Connect to your server" screen.
  const resetServerUrl = () => {
    Alert.alert(
      'Change server address?',
      "You'll be taken back to the server setup screen to enter a new address.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', onPress: () => clearBaseUrl() },
      ]
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={fetchingAccount ? undefined : onClose}
    >
      <Pressable style={styles.backdrop} onPress={fetchingAccount ? undefined : onClose} />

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
          {fetchingAccount ? (
            <View style={styles.fetchingWrap}>
              <ActivityIndicator size="large" color={COLORS.textPrimary} />
              <Text style={styles.fetchingText}>Fetching account details…</Text>
            </View>
          ) : (
            <>
          <View style={styles.header}>
            <Text style={styles.title}>{mode === 'login' ? 'Log In' : 'Create Account'}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <View style={styles.tabs}>
            <Pressable style={styles.tab} onPress={() => setMode('login')}>
              <Text style={[styles.tabText, mode === 'login' && styles.tabTextActive]}>Log In</Text>
            </Pressable>
            <Pressable style={styles.tab} onPress={() => setMode('signup')}>
              <Text style={[styles.tabText, mode === 'signup' && styles.tabTextActive]}>Sign Up</Text>
            </Pressable>
          </View>

          <ScrollView
            style={[styles.fieldsScroll, { maxHeight: Math.round(windowHeight * 0.55) }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {mode === 'signup' && (
              <TextInput
                style={styles.input}
                placeholder="Full name"
                placeholderTextColor="rgba(0,0,0,0.4)"
                value={form.fullName}
                onChangeText={update('fullName')}
                onFocus={() => setActiveField(null)}
              />
            )}

            <TextInput
              style={styles.input}
              placeholder="Email"
              placeholderTextColor="rgba(0,0,0,0.4)"
              autoCapitalize="none"
              keyboardType="email-address"
              value={form.email}
              onChangeText={update('email')}
              onFocus={() => setActiveField(null)}
            />

            <PasswordField
              placeholder="Password"
              value={form.password}
              onChangeText={update('password')}
              onFocus={() => setActiveField(null)}
            />

            {mode === 'signup' && (
              <>
                <PasswordField
                  placeholder="Re-enter password"
                  value={form.confirmPassword}
                  onChangeText={update('confirmPassword')}
                  onFocus={() => setActiveField(null)}
                />

                <TextInput
                  style={styles.input}
                  placeholder="Mobile number"
                  placeholderTextColor="rgba(0,0,0,0.4)"
                  keyboardType="phone-pad"
                  value={form.mobileNumber}
                  onChangeText={update('mobileNumber')}
                  onFocus={() => setActiveField(null)}
                />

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

                <OccupationField
                  value={form.occupation}
                  open={occupationOpen}
                  onToggle={() => {
                    setActiveField(null);
                    setOccupationOpen((v) => !v);
                  }}
                  onSelect={selectOccupation}
                />

                {REQUIRES_SCHOOL.has(form.occupation) && (
                  <TextInput
                    style={styles.input}
                    placeholder="School name"
                    placeholderTextColor="rgba(0,0,0,0.4)"
                    value={form.schoolName}
                    onChangeText={update('schoolName')}
                    onFocus={() => {
                      setActiveField(null);
                      setOccupationOpen(false);
                    }}
                  />
                )}

                {form.occupation === 'student' && (
                  <>
                    <TextInput
                      style={styles.input}
                      placeholder="Class"
                      placeholderTextColor="rgba(0,0,0,0.4)"
                      value={form.schoolClass}
                      onChangeText={update('schoolClass')}
                      onFocus={() => {
                        setActiveField(null);
                        setOccupationOpen(false);
                      }}
                    />
                    <TextInput
                      style={styles.input}
                      placeholder="Roll number"
                      placeholderTextColor="rgba(0,0,0,0.4)"
                      value={form.rollNumber}
                      onChangeText={update('rollNumber')}
                      onFocus={() => {
                        setActiveField(null);
                        setOccupationOpen(false);
                      }}
                    />
                  </>
                )}

                {form.occupation === 'cap_tutor' && (
                  <TutorIdPhotoField photo={form.tutorIdPhoto} onPick={pickTutorIdPhoto} />
                )}
              </>
            )}
          </ScrollView>

          <View style={styles.footer}>
            {!!error && <Text style={styles.error}>{error}</Text>}

            <Pressable onPress={resetServerUrl} hitSlop={6} style={styles.serverLink}>
              <Text style={styles.serverLinkText}>Wrong server address? Change it</Text>
            </Pressable>

            <Pressable style={styles.submitButton} onPress={handleSubmit} disabled={loading}>
              <LinearGradient
                colors={COLORS.indicator}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.submitFill}
              >
                {loading ? (
                  <ActivityIndicator color="#1c1408" />
                ) : (
                  <Text style={styles.submitText}>{mode === 'login' ? 'Log In' : 'Sign Up'}</Text>
                )}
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
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  fetchingWrap: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  fetchingText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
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
  tabs: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.06)',
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  tabText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
  },
  tabTextActive: {
    color: COLORS.textPrimary,
  },
  fieldsScroll: {
    flexGrow: 0,
  },
  input: {
    height: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  inputDisabled: {
    opacity: 0.5,
  },
  locationField: {
    marginBottom: 10,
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
  passwordWrap: {
    position: 'relative',
    justifyContent: 'center',
    marginBottom: 10,
  },
  passwordInput: {
    marginBottom: 0,
    paddingRight: 44,
  },
  eyeButton: {
    position: 'absolute',
    right: 4,
    top: 0,
    bottom: 0,
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  occupationField: {
    marginBottom: 10,
  },
  occupationInput: {
    marginBottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  occupationValueText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  occupationPlaceholder: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: 'rgba(0,0,0,0.4)',
  },
  tutorPhotoField: {
    marginBottom: 10,
  },
  tutorPhotoLabel: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(0,0,0,0.55)',
    marginBottom: 6,
  },
  tutorPhotoBox: {
    height: 140,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
    overflow: 'hidden',
  },
  tutorPhotoPreview: {
    width: '100%',
    height: '100%',
  },
  tutorPhotoPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  tutorPhotoPlaceholderText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(0,0,0,0.4)',
  },
  tutorPhotoHint: {
    marginTop: 6,
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(0,0,0,0.45)',
  },
  footer: {
    paddingTop: 12,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginBottom: 10,
  },
  serverLink: {
    alignSelf: 'center',
    marginBottom: 10,
  },
  serverLinkText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(0,0,0,0.45)',
    textDecorationLine: 'underline',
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
});
