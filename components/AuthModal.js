import { useState } from 'react';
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
import { Country, State, City } from 'country-state-city';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';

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
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeField, setActiveField] = useState(null);

  const update = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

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

    setForm(EMPTY_FORM);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} />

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
            style={styles.fieldsScroll}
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
              </>
            )}
          </ScrollView>

          <View style={styles.footer}>
            {!!error && <Text style={styles.error}>{error}</Text>}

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
  footer: {
    paddingTop: 12,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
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
});
