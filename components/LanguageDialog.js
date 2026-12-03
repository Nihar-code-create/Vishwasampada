import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS } from '../constants/theme';
import { useLanguage } from '../contexts/LanguageContext';

export default function LanguageDialog({ visible, onClose }) {
  const { language, setLanguage, t, fonts, languages } = useLanguage();

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} intensity={100} overlayOpacity={1} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={[styles.title, { fontFamily: fonts.bold }]}>{t('languageDialog.title')}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <Text style={[styles.subtitle, { fontFamily: fonts.regular }]}>{t('languageDialog.subtitle')}</Text>

          {languages.map((item) => {
            const active = item.code === language;
            return (
              <Pressable key={item.code} style={styles.row} onPress={() => setLanguage(item.code)}>
                <Text style={[styles.rowLabel, { fontFamily: active ? fonts.bold : fonts.regular }]}>
                  {item.nativeLabel}
                </Text>
                {active && <Ionicons name="checkmark-circle" size={20} color={COLORS.crimson} />}
              </Pressable>
            );
          })}
        </GlassSurface>
      </View>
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
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: {
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: 'rgba(0,0,0,0.55)',
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.08)',
  },
  rowLabel: {
    fontSize: 16,
    color: COLORS.textPrimary,
  },
});
