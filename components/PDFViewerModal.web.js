import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FONTS } from '../constants/theme';

// react-native-pdf is a native-only module (its Fabric component imports
// react-native internals that don't exist on web), so it can't be used here.
// The screen-capture/download-blocking protections in the native modal don't
// have a web equivalent anyway, so this just renders the PDF directly via an
// iframe, which is the standard web-native way to display one.
export default function PDFViewerModal({ book, onClose }) {
  if (!book) return null;

  return (
    <Modal visible transparent={false} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Pressable style={styles.closeButton} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={22} color="#ffffff" />
          </Pressable>
          <Text style={styles.title} numberOfLines={1}>
            {book.title}
          </Text>
        </View>

        <iframe title={book.title} src={book.url} style={styles.iframe} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#1a1710',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 50,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  title: {
    flex: 1,
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: '#ffffff',
  },
  iframe: {
    flex: 1,
    width: '100%',
    border: 'none',
    backgroundColor: '#1a1710',
  },
});
