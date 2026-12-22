import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { G, Line, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';

const CHART_WIDTH = 300;
const BOX_WIDTH = 230;
const BOX_MIN_HEIGHT = 64;
const BOX_GAP = 46;
const GOAL_CHIP_WIDTH = 150;
const GOAL_CHIP_MIN_HEIGHT = 30;
const GOAL_CHIP_LINE_HEIGHT = 12;
const GOAL_CHIP_VERTICAL_PADDING = 16;
const PADDING = 24;
const TITLE_TOP_OFFSET = 24;
const TITLE_LINE_HEIGHT = 15;
const NOTE_GAP = 12;
const NOTE_LINE_HEIGHT = 12;
const TEXT_BOTTOM_PADDING = 16;

// This chart is captured to a PNG by react-native-view-shot, so its canvas
// stays a plain opaque white card rather than the app's dark glass (see the
// `captureArea` style below) — it needs its own light-mode ink/grey palette
// instead of the app's COLORS tokens, which are all tuned for dark
// backgrounds. Kept grey-scale (no accent hue), matching the rest of the
// app's text/icon colors — node vs. goal is told apart by fill shade and
// the goal connector's dashed line, not by color.
const CHART_INK = '#201e1b';
const CHART_INK_MUTED = '#6f685f';
const CHART_LINE = '#9a9389';
const CHART_NODE_FILL = '#ffffff';
const CHART_GOAL_FILL = '#f3f1ec';

// Gemini is asked to keep titles/notes short, but nothing stops a reply from
// drifting long — wrapping defensively here is what actually keeps the
// rendered chart "error-less" rather than trusting the model's word count.
// Builds every line first (never stopping mid-word-accumulation), only then
// trims to maxLines and ellipsizes the last kept line — the previous
// version broke out of the loop as soon as maxLines was reached, which
// could strand a line that had barely started (e.g. a single short word)
// right before a long next word, making THAT short fragment look like the
// cut-off text ("for…") instead of truncating the actual overflowing line.
function wrapText(text, maxCharsPerLine, maxLines) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];

  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && candidate.length > maxCharsPerLine) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);

  if (lines.length <= maxLines) return lines;

  const kept = lines.slice(0, maxLines);
  const lastIndex = maxLines - 1;
  kept[lastIndex] = `${kept[lastIndex].slice(0, maxCharsPerLine - 1)}…`;
  return kept;
}

// The box has to be at least as tall as the text actually drawn inside it
// (title lines, then the note lines below them) — a fixed box height cut
// off anything past 2-3 lines of wrapped text, however short wrapText kept
// each line.
function computeBoxHeight(titleLines, noteLines) {
  const lastTextY = noteLines.length
    ? TITLE_TOP_OFFSET + titleLines.length * TITLE_LINE_HEIGHT + NOTE_GAP + (noteLines.length - 1) * NOTE_LINE_HEIGHT
    : TITLE_TOP_OFFSET + (titleLines.length - 1) * TITLE_LINE_HEIGHT;
  return Math.max(BOX_MIN_HEIGHT, lastTextY + TEXT_BOTTOM_PADDING);
}

function layoutChart(result) {
  const nodes = Array.isArray(result?.nodes) ? result.nodes : [];
  const goals = Array.isArray(result?.goals) ? result.goals : [];
  const centerX = PADDING + BOX_WIDTH / 2;

  let cursorY = PADDING;
  const nodePositions = nodes.map((node) => {
    const titleLines = wrapText(node.title, 26, 3);
    const noteLines = wrapText(node.note, 32, 5);
    const boxHeight = computeBoxHeight(titleLines, noteLines);
    const y = cursorY;
    cursorY += boxHeight + BOX_GAP;
    return { ...node, x: PADDING, y, boxHeight, titleLines, noteLines };
  });
  const contentBottom = nodePositions.length ? cursorY - BOX_GAP : PADDING;

  const positionById = new Map(nodePositions.map((n) => [n.id, n]));
  const goalChips = goals.map((goal, index) => {
    const linked = positionById.get(goal.linkedNodeId) || nodePositions[0];
    const titleLines = wrapText(goal.title, 20, 3);
    const chipHeight = Math.max(GOAL_CHIP_MIN_HEIGHT, titleLines.length * GOAL_CHIP_LINE_HEIGHT + GOAL_CHIP_VERTICAL_PADDING);
    const anchorY = linked ? linked.y + linked.boxHeight / 2 : PADDING + index * (chipHeight + 16);
    return {
      ...goal,
      titleLines,
      chipHeight,
      anchorX: centerX + BOX_WIDTH / 2,
      anchorY,
      x: PADDING + BOX_WIDTH + 36,
      y: anchorY - chipHeight / 2,
    };
  });

  const chartHeight = contentBottom + PADDING;
  const chartWidth = goalChips.length ? PADDING + BOX_WIDTH + 36 + GOAL_CHIP_WIDTH + PADDING : CHART_WIDTH;

  return { nodePositions, goalChips, chartWidth, chartHeight: Math.max(chartHeight, PADDING * 2 + BOX_MIN_HEIGHT) };
}

export default function FlowChartView({ result }) {
  const captureTargetRef = useRef(null);
  const [downloading, setDownloading] = useState(false);

  const { nodePositions, goalChips, chartWidth, chartHeight } = layoutChart(result);

  // Hands the captured PNG to the system share sheet (which includes "Save
  // to Photos"/"Save to Files" and every other target) rather than writing
  // it into the photo library directly.
  //
  // Writing directly needed expo-media-library, and that one call site was
  // the only thing in the whole app pulling in READ_MEDIA_IMAGES,
  // READ_MEDIA_VIDEO and requestLegacyExternalStorage — broad photo/video
  // access, which Google Play gates behind a Photo & Video Permissions
  // declaration and actively pushes apps off. The share sheet needs no
  // storage permission at all, so the feature survives and the entire
  // permission category disappears from the manifest.
  const handleDownload = async () => {
    setDownloading(true);
    try {
      let captureRef;
      let Sharing;
      let FileSystem;
      try {
        captureRef = (await import('react-native-view-shot')).captureRef;
        Sharing = await import('expo-sharing');
        FileSystem = await import('expo-file-system/legacy');
      } catch {
        Alert.alert('Update needed', 'Saving needs an app update. Please try again after the app is updated.');
        return;
      }

      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Not available', 'Sharing is not available on this device.');
        return;
      }

      const uri = await captureRef(captureTargetRef, { format: 'png', quality: 1 });
      // captureRef's own temp file is named ReactNative-snapshot-image<n>.png;
      // copying it under a real name is what the user ends up seeing in the
      // share sheet and in whatever app they save it to. Deleted on the way
      // in rather than on the way out: whichever app the user picks may
      // still be reading the file after shareAsync resolves, and the cache
      // directory is the OS's to reclaim anyway.
      const destination = `${FileSystem.cacheDirectory}vishwasampada-career-plan.png`;
      await FileSystem.deleteAsync(destination, { idempotent: true });
      await FileSystem.copyAsync({ from: uri, to: destination });

      await Sharing.shareAsync(destination, {
        mimeType: 'image/png',
        UTI: 'public.png',
        dialogTitle: 'Save your flow chart',
      });
    } catch (err) {
      Alert.alert('Could not save', err.message || 'Something went wrong. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <View>
      <View style={styles.scrollHint}>
        <Text style={styles.scrollHintText}>Scroll to see the full plan</Text>
      </View>

      <View style={styles.chartFrame}>
        <ScrollView nestedScrollEnabled>
          <ScrollView horizontal nestedScrollEnabled>
            <View ref={captureTargetRef} collapsable={false} style={[styles.captureArea, { width: chartWidth }]}>
              <Svg width={chartWidth} height={chartHeight}>
            {nodePositions.map((node, index) => {
              const next = nodePositions[index + 1];
              if (!next) return null;
              const fromX = node.x + BOX_WIDTH / 2;
              const fromY = node.y + node.boxHeight;
              const toY = next.y;
              return (
                <G key={`edge-${node.id}`}>
                  <Line x1={fromX} y1={fromY} x2={fromX} y2={toY - 8} stroke={CHART_LINE} strokeWidth={2} />
                  <Polygon
                    points={`${fromX - 5},${toY - 8} ${fromX + 5},${toY - 8} ${fromX},${toY}`}
                    fill={CHART_LINE}
                  />
                </G>
              );
            })}

            {goalChips.map((goal, index) => (
              <Line
                key={`goal-line-${index}`}
                x1={goal.anchorX}
                y1={goal.anchorY}
                x2={goal.x}
                y2={goal.y + goal.chipHeight / 2}
                stroke={CHART_LINE}
                strokeWidth={1.5}
                strokeDasharray="4,3"
              />
            ))}

            {nodePositions.map((node) => (
              <G key={node.id}>
                <Rect
                  x={node.x}
                  y={node.y}
                  width={BOX_WIDTH}
                  height={node.boxHeight}
                  rx={14}
                  fill={CHART_NODE_FILL}
                  stroke={CHART_LINE}
                  strokeWidth={1.5}
                />
                {node.titleLines.map((line, i) => (
                  <SvgText
                    key={`title-${i}`}
                    x={node.x + BOX_WIDTH / 2}
                    y={node.y + 24 + i * 15}
                    fontSize={13}
                    fontWeight="700"
                    fill={CHART_INK}
                    textAnchor="middle"
                  >
                    {line}
                  </SvgText>
                ))}
                {node.noteLines.map((line, i) => (
                  <SvgText
                    key={`note-${i}`}
                    x={node.x + BOX_WIDTH / 2}
                    y={node.y + 24 + node.titleLines.length * 15 + 12 + i * 12}
                    fontSize={10.5}
                    fill={CHART_INK_MUTED}
                    textAnchor="middle"
                  >
                    {line}
                  </SvgText>
                ))}
              </G>
            ))}

            {goalChips.map((goal, index) => (
              <G key={`goal-${index}`}>
                <Rect
                  x={goal.x}
                  y={goal.y}
                  width={GOAL_CHIP_WIDTH}
                  height={goal.chipHeight}
                  rx={10}
                  fill={CHART_GOAL_FILL}
                  stroke={CHART_LINE}
                  strokeWidth={1.2}
                />
                {goal.titleLines.map((line, i) => (
                  <SvgText
                    key={i}
                    x={goal.x + GOAL_CHIP_WIDTH / 2}
                    y={goal.y + goal.chipHeight / 2 - (goal.titleLines.length - 1) * 6 + i * 12 + 4}
                    fontSize={10}
                    fontWeight="600"
                    fill={CHART_INK}
                    textAnchor="middle"
                  >
                    {line}
                  </SvgText>
                ))}
              </G>
            ))}
              </Svg>
            </View>
          </ScrollView>
        </ScrollView>
      </View>

      <Pressable style={styles.downloadButton} onPress={handleDownload} disabled={downloading}>
        {downloading ? (
          <ActivityIndicator color="#ffffff" />
        ) : (
          <>
            <Ionicons name="share-outline" size={18} color="#ffffff" />
            <Text style={styles.downloadButtonText}>Save flow chart</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  scrollHint: {
    alignItems: 'center',
    marginBottom: 8,
  },
  scrollHintText: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: COLORS.grey500,
  },
  chartFrame: {
    maxHeight: 420,
    borderRadius: 16,
    overflow: 'hidden',
  },
  // Plain white, no blur/gradient — react-native-view-shot captures a
  // native view's bitmap, and a BlurView underneath (GlassSurface) is not
  // guaranteed to snapshot correctly on every platform, so this area stays
  // deliberately simple.
  captureArea: {
    backgroundColor: '#ffffff',
  },
  downloadButton: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 14,
    backgroundColor: COLORS.crimson,
  },
  downloadButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#ffffff',
  },
});
