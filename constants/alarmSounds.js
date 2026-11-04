// Built-in alarm sounds for Water Reminders. All bundled with the app (no
// server-hosted/mod-uploaded ringtones anymore — that path was dropped in
// favor of these, which always work offline and need no caching). `url` is
// passed straight into expo-audio's createAudioPlayer, so each entry is a
// require() (resolved module id), not a bare string path.
export const ALARM_SOUNDS = [
  { id: 'classic', label: 'Classic Alarm', url: require('../assets/Sounds/classic.mp3') },
  { id: 'alarm_classic', label: 'Alarm Classic', url: require('../assets/Sounds/alarm_classic.mp3') },
  { id: 'bansuri', label: 'Bansuri', url: require('../assets/Sounds/bansuri.mp3') },
  { id: 'aria_math', label: 'Aria Math', url: require('../assets/Sounds/aria_math.mp3') },
  { id: 'can_you_hear_the_music', label: 'Can You Hear The Music', url: require('../assets/Sounds/can_you_hear_the_music.mp3') },
  { id: 'dance_of_the_water', label: 'Dance Of The Water', url: require('../assets/Sounds/dance_of_the_water.mp3') },
  { id: 'interstellar_chase', label: 'Interstellar Chase', url: require('../assets/Sounds/interstellar_chase.mp3') },
  { id: 'krishna_flute', label: 'Krishna Flute', url: require('../assets/Sounds/krishna_flute.mp3') },
  { id: 'minecraft_nostalgic', label: 'Minecraft Nostalgic', url: require('../assets/Sounds/minecraft_nostalgic.mp3') },
  { id: 'salt_water', label: 'Salt Water', url: require('../assets/Sounds/salt_water.mp3') },
];
