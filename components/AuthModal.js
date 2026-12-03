import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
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
import PasswordField from './PasswordField';
import ForgotPasswordModal from './ForgotPasswordModal';
import BirthdayDatePicker from './BirthdayDatePicker';
import BirthdayCelebrationDialog from './BirthdayCelebrationDialog';
import SchoolPicker from './SchoolPicker';
import { COLORS, FONTS } from '../constants/theme';
import { OCCUPATIONS, REQUIRES_SCHOOL, occupationInfo } from '../constants/occupations';
import { PRIVACY_POLICY_URL, TERMS_URL } from '../constants/legal';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { postForgotPasswordRequest } from '../lib/api';
import { updateBirthday } from '../lib/profile';
import { calculateAge, toISODate } from '../lib/birthday';

const DEFAULT_BIRTHDAY_YEAR = new Date().getFullYear() - 20;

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
  schoolId: null,
  schoolName: '',
  schoolArea: '',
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
  const { fonts } = useLanguage();
  return (
    <View style={styles.locationField}>
      <TextInput
        style={[styles.input, styles.locationInput, { fontFamily: fonts.regular }, !editable && styles.inputDisabled]}
        placeholder={label}
        placeholderTextColor="rgba(0,0,0,0.4)"
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        editable={editable}
      />
      {/* Suggestion names come from country-state-city (country/state/city
          names), not our translation dictionaries — that library has no
          i18n of its own, so these stay in English regardless of app
          language. */}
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
  const { t, fonts } = useLanguage();
  const selected = occupationInfo(value);
  return (
    <View style={styles.occupationField}>
      <Pressable style={[styles.input, styles.occupationInput]} onPress={onToggle}>
        <Text style={[selected ? styles.occupationValueText : styles.occupationPlaceholder, { fontFamily: fonts.regular }]}>
          {selected ? t(`occupations.${selected.labelKey}`) : t('auth.occupationPlaceholder')}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(0,0,0,0.5)" />
      </Pressable>
      {open && (
        <View style={styles.suggestions}>
          {OCCUPATIONS.map((item) => (
            <Pressable key={item.key} style={styles.suggestionRow} onPress={() => onSelect(item.key)}>
              <Text style={[styles.suggestionText, { fontFamily: fonts.regular }]}>{t(`occupations.${item.labelKey}`)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

// Nesting a tappable <Text> inside a plain (non-Pressable) <Text> is RN's
// standard way to make just a substring tappable — the checkbox itself is
// a separate Pressable so toggling it never fights with opening a link.
function TermsAgreement({ checked, onToggle }) {
  const { t, fonts } = useLanguage();
  const openLink = (url) => Linking.openURL(url).catch(() => {});
  const suffix = t('auth.agreementSuffix');

  return (
    <View style={styles.agreementRow}>
      <Pressable
        style={[styles.checkbox, checked && styles.checkboxChecked]}
        onPress={onToggle}
        hitSlop={8}
      >
        {checked && <Ionicons name="checkmark" size={13} color="#ffffff" />}
      </Pressable>
      <Text style={[styles.agreementText, { fontFamily: fonts.regular }]}>
        {t('auth.agreementPrefix')}{' '}
        <Text style={styles.agreementLink} onPress={() => openLink(TERMS_URL)}>
          {t('auth.termsLink')}
        </Text>{' '}
        {t('auth.agreementJoiner')}{' '}
        <Text style={styles.agreementLink} onPress={() => openLink(PRIVACY_POLICY_URL)}>
          {t('auth.privacyLink')}
        </Text>
        {suffix ? ` ${suffix}` : ''}
      </Text>
    </View>
  );
}

function TutorIdPhotoField({ photo, onPick, error }) {
  const { t, fonts } = useLanguage();
  return (
    <View style={styles.tutorPhotoField}>
      <Text style={[styles.tutorPhotoLabel, { fontFamily: fonts.medium }]}>{t('auth.tutorIdLabel')}</Text>
      <Pressable style={styles.tutorPhotoBox} onPress={onPick}>
        {photo ? (
          <Image source={{ uri: photo.uri }} style={styles.tutorPhotoPreview} resizeMode="cover" />
        ) : (
          <View style={styles.tutorPhotoPlaceholder}>
            <Ionicons name="camera-outline" size={22} color="rgba(0,0,0,0.4)" />
            <Text style={[styles.tutorPhotoPlaceholderText, { fontFamily: fonts.regular }]}>{t('auth.tutorIdTapToUpload')}</Text>
          </View>
        )}
      </Pressable>
      <Text style={[styles.tutorPhotoHint, { fontFamily: fonts.regular }]}>{t('auth.tutorIdHint')}</Text>
    </View>
  );
}

export default function AuthModal({ visible, onClose }) {
  const { signIn, signUp, refreshProfile, setPostSignupFlowActive } = useAuth();
  const { t, fonts } = useLanguage();
  const { height: windowHeight } = useWindowDimensions();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [fetchingAccount, setFetchingAccount] = useState(false);
  const [error, setError] = useState('');
  const [activeField, setActiveField] = useState(null);
  const [occupationOpen, setOccupationOpen] = useState(false);
  const [forgotPasswordVisible, setForgotPasswordVisible] = useState(false);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState('');
  const [sendingResetCode, setSendingResetCode] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  // Unquittable post-signup flow: null while the normal login/signup form
  // shows, 'birthday' while asking for it, 'celebration' while the confetti
  // plays. Only ever entered right after a successful sign-UP (not login) —
  // see handleSubmit. The username step that follows birthday for brand-new
  // signups isn't handled here — it's UsernameGate, mounted once at the App
  // level, which also covers every existing account that still has no
  // username; doing it there instead of as a third step in this same flow
  // avoids this Modal and UsernameGate's ever needing to be visible at once
  // (same Android double-Modal issue as the comment above this component).
  const [postSignupStep, setPostSignupStep] = useState(null);
  const [birthdayDate, setBirthdayDate] = useState({ day: 1, month: 0, year: DEFAULT_BIRTHDAY_YEAR });
  const [birthdaySaving, setBirthdaySaving] = useState(false);
  const [birthdayError, setBirthdayError] = useState('');
  const [celebrationAge, setCelebrationAge] = useState(null);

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
      schoolId: REQUIRES_SCHOOL.has(key) ? f.schoolId : null,
      schoolName: REQUIRES_SCHOOL.has(key) ? f.schoolName : '',
      schoolArea: REQUIRES_SCHOOL.has(key) ? f.schoolArea : '',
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
      setError(t('auth.errors.photoUpdateNeeded'));
      return;
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(t('auth.errors.photoPermissionRequired'));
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
      setError(t('auth.errors.emailPasswordRequired'));
      return;
    }

    if (mode === 'signup' && form.password !== form.confirmPassword) {
      setError(t('auth.errors.passwordsDontMatch'));
      return;
    }

    if (mode === 'signup') {
      if (!form.occupation) {
        setError(t('auth.errors.occupationRequired'));
        return;
      }
      // Requires an actual selection (schoolId set via SchoolPicker), not
      // just typed text — that's what keeps school-targeted notifications
      // meaningful (see aws/schema.sql's notifications.target_school_id).
      if (REQUIRES_SCHOOL.has(form.occupation) && !form.schoolId) {
        setError(t('auth.errors.schoolNameRequired'));
        return;
      }
      if (form.occupation === 'student' && (!form.schoolClass.trim() || !form.rollNumber.trim())) {
        setError(t('auth.errors.classRollRequired'));
        return;
      }
      if (form.occupation === 'cap_tutor' && !form.tutorIdPhoto) {
        setError(t('auth.errors.tutorIdRequired'));
        return;
      }
      if (!agreedToTerms) {
        setError(t('auth.errors.termsRequired'));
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

    const wasSignup = mode === 'signup';
    setForm(EMPTY_FORM);
    setAgreedToTerms(false);

    if (wasSignup) {
      // Tells UsernameGate (mounted separately, at the App level) to stay
      // hidden until this unquittable flow actually closes — see its own
      // comment and setPostSignupFlowActive's in AuthContext for why.
      setPostSignupFlowActive(true);
      setBirthdayDate({ day: 1, month: 0, year: DEFAULT_BIRTHDAY_YEAR });
      setBirthdayError('');
      setPostSignupStep('birthday');
      return;
    }
    onClose();
  };

  const handleSaveBirthday = async () => {
    const { day, month, year } = birthdayDate;
    const currentYear = new Date().getFullYear();
    if (!year || year < 1900 || year > currentYear) {
      setBirthdayError('Please enter a valid year.');
      return;
    }
    setBirthdayError('');
    setBirthdaySaving(true);
    const isoDate = toISODate({ day, month, year });
    const { error: saveError } = await updateBirthday(isoDate);
    setBirthdaySaving(false);
    if (saveError) {
      setBirthdayError(saveError.message || 'Could not save your birthday. Please try again.');
      return;
    }
    await refreshProfile();
    setCelebrationAge(calculateAge(isoDate));
    setPostSignupStep('celebration');
  };

  const handleCelebrationDone = () => {
    setPostSignupStep(null);
    setPostSignupFlowActive(false);
    onClose();
  };

  // Uses whatever's already typed in the email field above — no separate
  // "enter your email" step. Checks it against the backend silently and
  // only surfaces a dialog once a code has actually been sent.
  const handleForgotPassword = async () => {
    const email = form.email.trim();
    if (!email) {
      setError(t('auth.errors.enterEmailFirst'));
      return;
    }
    setError('');
    setSendingResetCode(true);
    try {
      await postForgotPasswordRequest(email);
      setForgotPasswordEmail(email);
      setForgotPasswordVisible(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSendingResetCode(false);
    }
  };

  const unquittable = fetchingAccount || postSignupStep === 'birthday';

  return (
    <>
    <Modal
      visible={visible && postSignupStep !== 'celebration'}
      transparent
      animationType="fade"
      onRequestClose={unquittable ? undefined : onClose}
    >
      <Pressable style={styles.backdrop} onPress={unquittable ? undefined : onClose} />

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
          {postSignupStep === 'birthday' ? (
            <View style={styles.birthdayWrap}>
              <Text style={[styles.title, { fontFamily: fonts.bold }]}>When's your birthday?</Text>
              <Text style={styles.birthdaySubtitle}>
                We'll use this to wish you on your birthday — you can edit it later from Account.
              </Text>
              <BirthdayDatePicker
                day={birthdayDate.day}
                month={birthdayDate.month}
                year={birthdayDate.year}
                onChange={setBirthdayDate}
              />
              {!!birthdayError && <Text style={styles.error}>{birthdayError}</Text>}
              <Pressable style={styles.submitButton} onPress={handleSaveBirthday} disabled={birthdaySaving}>
                <LinearGradient
                  colors={COLORS.indicator}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.submitFill}
                >
                  {birthdaySaving ? (
                    <ActivityIndicator color="#1c1408" />
                  ) : (
                    <Text style={[styles.submitText, { fontFamily: fonts.bold }]}>Continue</Text>
                  )}
                </LinearGradient>
              </Pressable>
            </View>
          ) : fetchingAccount ? (
            <View style={styles.fetchingWrap}>
              <ActivityIndicator size="large" color={COLORS.textPrimary} />
              <Text style={[styles.fetchingText, { fontFamily: fonts.semiBold }]}>{t('auth.fetchingAccount')}</Text>
            </View>
          ) : (
            <>
          <View style={styles.header}>
            <Text style={[styles.title, { fontFamily: fonts.bold }]}>
              {mode === 'login' ? t('auth.logInTitle') : t('auth.createAccountTitle')}
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <View style={styles.tabs}>
            <Pressable style={styles.tab} onPress={() => setMode('login')}>
              <Text style={[styles.tabText, { fontFamily: fonts.semiBold }, mode === 'login' && styles.tabTextActive]}>
                {t('auth.logInTab')}
              </Text>
            </Pressable>
            <Pressable style={styles.tab} onPress={() => setMode('signup')}>
              <Text style={[styles.tabText, { fontFamily: fonts.semiBold }, mode === 'signup' && styles.tabTextActive]}>
                {t('auth.signUpTab')}
              </Text>
            </Pressable>
          </View>

          <ScrollView
            style={[styles.fieldsScroll, { maxHeight: Math.round(windowHeight * 0.55) }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {mode === 'signup' && (
              <TextInput
                style={[styles.input, { fontFamily: fonts.regular }]}
                placeholder={t('auth.fullNamePlaceholder')}
                placeholderTextColor="rgba(0,0,0,0.4)"
                value={form.fullName}
                onChangeText={update('fullName')}
                onFocus={() => setActiveField(null)}
              />
            )}

            <TextInput
              style={[styles.input, { fontFamily: fonts.regular }]}
              placeholder={t('auth.emailPlaceholder')}
              placeholderTextColor="rgba(0,0,0,0.4)"
              autoCapitalize="none"
              keyboardType="email-address"
              value={form.email}
              onChangeText={update('email')}
              onFocus={() => setActiveField(null)}
            />

            <PasswordField
              placeholder={t('auth.passwordPlaceholder')}
              value={form.password}
              onChangeText={update('password')}
              onFocus={() => setActiveField(null)}
            />

            {mode === 'signup' && (
              <>
                <PasswordField
                  placeholder={t('auth.reEnterPasswordPlaceholder')}
                  value={form.confirmPassword}
                  onChangeText={update('confirmPassword')}
                  onFocus={() => setActiveField(null)}
                />

                <TextInput
                  style={[styles.input, { fontFamily: fonts.regular }]}
                  placeholder={t('auth.mobileNumberPlaceholder')}
                  placeholderTextColor="rgba(0,0,0,0.4)"
                  keyboardType="phone-pad"
                  value={form.mobileNumber}
                  onChangeText={update('mobileNumber')}
                  onFocus={() => setActiveField(null)}
                />

                <LocationField
                  label={t('auth.countryLabel')}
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
                  label={form.countryCode ? t('auth.stateLabel') : t('auth.stateLabelNeedsCountry')}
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
                  label={form.stateCode ? t('auth.cityLabel') : t('auth.cityLabelNeedsState')}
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
                  <SchoolPicker
                    selected={form.schoolId ? { id: form.schoolId, name: form.schoolName, area: form.schoolArea } : null}
                    onSelect={(school) =>
                      setForm((f) => ({ ...f, schoolId: school.id, schoolName: school.name, schoolArea: school.area || '' }))
                    }
                    onClear={() => setForm((f) => ({ ...f, schoolId: null, schoolArea: '' }))}
                    onFocus={() => {
                      setActiveField(null);
                      setOccupationOpen(false);
                    }}
                    placeholder={t('auth.schoolNamePlaceholder')}
                  />
                )}

                {form.occupation === 'student' && (
                  <>
                    <TextInput
                      style={[styles.input, { fontFamily: fonts.regular }]}
                      placeholder={t('auth.classPlaceholder')}
                      placeholderTextColor="rgba(0,0,0,0.4)"
                      value={form.schoolClass}
                      onChangeText={update('schoolClass')}
                      onFocus={() => {
                        setActiveField(null);
                        setOccupationOpen(false);
                      }}
                    />
                    <TextInput
                      style={[styles.input, { fontFamily: fonts.regular }]}
                      placeholder={t('auth.rollNumberPlaceholder')}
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

                <TermsAgreement checked={agreedToTerms} onToggle={() => setAgreedToTerms((v) => !v)} />
              </>
            )}
          </ScrollView>

          <View style={styles.footer}>
            {!!error && <Text style={[styles.error, { fontFamily: fonts.medium }]}>{error}</Text>}

            {mode === 'login' && (
              <Pressable
                onPress={handleForgotPassword}
                hitSlop={6}
                disabled={sendingResetCode}
                style={styles.forgotLink}
              >
                <Text style={[styles.forgotLinkText, { fontFamily: fonts.medium }]}>
                  {sendingResetCode ? t('auth.sendingCode') : t('auth.forgotPassword')}
                </Text>
              </Pressable>
            )}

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
                  <Text style={[styles.submitText, { fontFamily: fonts.bold }]}>
                    {mode === 'login' ? t('auth.logInButton') : t('auth.signUpButton')}
                  </Text>
                )}
              </LinearGradient>
            </Pressable>
          </View>
            </>
          )}
        </GlassSurface>
      </KeyboardAvoidingView>

      <ForgotPasswordModal
        visible={forgotPasswordVisible}
        email={forgotPasswordEmail}
        onClose={() => setForgotPasswordVisible(false)}
      />
    </Modal>

    <BirthdayCelebrationDialog
      visible={postSignupStep === 'celebration'}
      age={celebrationAge}
      onDone={handleCelebrationDone}
    />
    </>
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
  agreementRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 4,
    marginBottom: 10,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxChecked: {
    backgroundColor: COLORS.textAccent,
    borderColor: COLORS.textAccent,
  },
  agreementText: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 12,
    lineHeight: 17,
    color: 'rgba(0,0,0,0.6)',
  },
  agreementLink: {
    color: COLORS.textAccent,
    textDecorationLine: 'underline',
  },
  footer: {
    paddingTop: 12,
  },
  birthdayWrap: {
    paddingVertical: 8,
  },
  birthdaySubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.6)',
    marginBottom: 18,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginBottom: 10,
  },
  forgotLink: {
    alignSelf: 'center',
    marginBottom: 10,
  },
  forgotLinkText: {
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
