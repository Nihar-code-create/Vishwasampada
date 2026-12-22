import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';
import { useLanguage } from '../contexts/LanguageContext';

// Extracted out of AuthModal so ForgotPasswordModal can reuse the same
// show/hide password input instead of duplicating it.
export default function PasswordField({ placeholder, value, onChangeText, onFocus, style }) {
  const [visible, setVisible] = useState(false);
  const { fonts } = useLanguage();
  return (
    <View style={[styles.wrap, style]}>
      <TextInput
        style={[styles.input, { fontFamily: fonts.regular }]}
        placeholder={placeholder}
        placeholderTextColor="rgba(255,255,255,0.35)"
        secureTextEntry={!visible}
        autoCapitalize="none"
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
      />
      <Pressable style={styles.eyeButton} onPress={() => setVisible((v) => !v)} hitSlop={8}>
        <Ionicons
          name={visible ? 'eye-off-outline' : 'eye-outline'}
          size={18}
          color={COLORS.grey500}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    justifyContent: 'center',
    marginBottom: 10,
  },
  input: {
    height: 46,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 14,
    paddingRight: 44,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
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
});
