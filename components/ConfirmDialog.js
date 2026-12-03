import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import GlassSurface from './GlassSurface';
import { COLORS } from '../constants/theme';
import { useLanguage } from '../contexts/LanguageContext';

export default function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}) {
  const { t, fonts } = useLanguage();
  if (!visible) return null;

  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable style={styles.backdrop} onPress={onCancel} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface
          radius={22}
          intensity={100}
          overlayOpacity={1}
          style={styles.card}
          contentStyle={styles.cardContent}
        >
          <Text style={[styles.title, { fontFamily: fonts.bold }]}>{title}</Text>
          {!!message && <Text style={[styles.message, { fontFamily: fonts.regular }]}>{message}</Text>}

          <View style={styles.buttonRow}>
            <Pressable style={styles.cancelButton} onPress={onCancel}>
              <Text style={[styles.cancelText, { fontFamily: fonts.semiBold }]}>{cancelLabel ?? t('sideMenu.no')}</Text>
            </Pressable>

            <Pressable style={styles.confirmButton} onPress={onConfirm}>
              <LinearGradient
                colors={COLORS.indicator}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.confirmFill}
              >
                <Text style={[styles.confirmText, { fontFamily: fonts.bold }]}>{confirmLabel ?? t('sideMenu.yes')}</Text>
              </LinearGradient>
            </Pressable>
          </View>
        </GlassSurface>
      </View>
    </View>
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
    paddingHorizontal: 32,
  },
  card: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  title: {
    fontSize: 17,
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  message: {
    fontSize: 13,
    color: 'rgba(0,0,0,0.6)',
    marginBottom: 18,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelButton: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  cancelText: {
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  confirmButton: {
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  confirmFill: {
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: {
    fontSize: 14,
    color: '#1c1408',
  },
});
