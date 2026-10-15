import { Text } from 'react-native';
import { FONTS } from '../constants/theme';

// Checked in this order so the combined bold+italic form (*-...-*) is
// matched before the plain bold form (*...*) would otherwise grab it.
const PATTERN = /\*-(.+?)-\*|\*(.+?)\*|_(.+?)_|-(.+?)-/g;

function parseSegments(text) {
  const segments = [];
  let lastIndex = 0;
  let match;
  PATTERN.lastIndex = 0;
  while ((match = PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) segments.push({ text: text.slice(lastIndex, match.index) });
    if (match[1] !== undefined) segments.push({ text: match[1], bold: true, italic: true });
    else if (match[2] !== undefined) segments.push({ text: match[2], bold: true });
    else if (match[3] !== undefined) segments.push({ text: match[3], underline: true });
    else segments.push({ text: match[4], italic: true });
    lastIndex = PATTERN.lastIndex;
  }
  if (lastIndex < text.length) segments.push({ text: text.slice(lastIndex) });
  return segments;
}

// Renders a mod's lightweight inline markup inside a service description:
// *text* bold, -text- italic, *-text-* bold+italic, _text_ underline. Not
// real markdown — just four plain-text delimiter pairs, each independently
// optional, with no nesting beyond the explicit bold+italic combo.
export default function FormattedText({ text, style }) {
  if (!text) return null;
  const segments = parseSegments(text);

  return (
    <Text style={style}>
      {segments.map((seg, i) => (
        <Text
          key={i}
          style={[
            seg.bold && { fontFamily: FONTS.bold },
            seg.italic && { fontStyle: 'italic' },
            seg.underline && { textDecorationLine: 'underline' },
          ]}
        >
          {seg.text}
        </Text>
      ))}
    </Text>
  );
}
