import { Image, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getPfpImage } from '../constants/avatars';

export default function Avatar({ pfpNumber, size = 88, iconRatio = 0.42 }) {
  const source = getPfpImage(pfpNumber);
  const circleStyle = {
    width: size,
    height: size,
    borderRadius: size / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.08)',
  };

  if (!source) {
    return (
      <View style={circleStyle}>
        <Ionicons name="person" size={Math.round(size * iconRatio)} color="rgba(0,0,0,0.32)" />
      </View>
    );
  }

  return (
    <View style={circleStyle}>
      <Image source={source} style={{ width: size, height: size }} resizeMode="cover" />
    </View>
  );
}
