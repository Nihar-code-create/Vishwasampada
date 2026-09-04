import { StyleSheet, Text } from 'react-native';
import GlassSurface from './GlassSurface';
import SignInPrompt from './SignInPrompt';
import { FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';

export default function VideosPage() {
  const { user } = useAuth();

  if (!user) {
    return <SignInPrompt message="Sign in to watch exclusive videos." />;
  }

  return (
    <GlassSurface radius={22} intensity={45} contentStyle={styles.card}>
      <Text style={styles.empty}>No videos yet — check back soon.</Text>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingVertical: 24,
  },
  empty: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
    textAlign: 'center',
  },
});
