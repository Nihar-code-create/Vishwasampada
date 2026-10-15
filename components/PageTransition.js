import { useLayoutEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

// "Hero lift" — imported from the Claude Design project's Page Transitions
// prototype (Page Transitions.dc.html), replacing the app's earlier "push"
// transition. The incoming screen grows up into place from slightly below
// and small, reaching full opacity 60% of the way through (the design's
// `60%{opacity:1}` keyframe) while it keeps settling into scale for the
// rest; the outgoing screen keeps growing past full size as it fades, as
// if it's the thing expanding into the next page. Back plays the exact
// reverse, at 0.85x speed. Only two screens are ever mounted at once — the
// outgoing one unmounts when the animation ends (driven by the parent
// clearing `prevPage`).
const EASE = Easing.bezier(0.22, 0.9, 0.18, 1);
const FORWARD_DUR = 900;
const BACK_DUR = Math.round(FORWARD_DUR * 0.85);
const OPACITY_MILESTONE = 0.6;

export default function PageTransition({ activePage, prevPage, direction, renderPage }) {
  const incomingScale = useSharedValue(1);
  const incomingTranslateY = useSharedValue(0);
  const incomingOpacity = useSharedValue(1);
  const outgoingScale = useSharedValue(1);
  const outgoingTranslateY = useSharedValue(0);
  const outgoingOpacity = useSharedValue(1);

  // useLayoutEffect, not useEffect: this fires synchronously right after
  // the new page's content commits but before the browser/UI paints it.
  // With useEffect (which fires after paint), the incoming layer's very
  // first frame briefly rendered with whatever opacity/scale was left over
  // from the last transition — full opacity/scale on the very first
  // transition, since that's the shared values' initial state — so the
  // new page flashed fully visible for a frame before snapping down to
  // hero lift's actual starting point and animating back up. Setting the
  // "from" values here instead means that flash frame is never painted.
  useLayoutEffect(() => {
    if (!prevPage) return;
    const dur = direction === 'fwd' ? FORWARD_DUR : BACK_DUR;

    if (direction === 'fwd') {
      incomingScale.value = 0.88;
      incomingTranslateY.value = 28;
      incomingOpacity.value = 0;
      outgoingScale.value = 1;
      outgoingTranslateY.value = 0;
      outgoingOpacity.value = 1;

      incomingScale.value = withTiming(1, { duration: dur, easing: EASE });
      incomingTranslateY.value = withTiming(0, { duration: dur, easing: EASE });
      incomingOpacity.value = withTiming(1, { duration: dur * OPACITY_MILESTONE, easing: EASE });
      outgoingScale.value = withTiming(1.09, { duration: dur, easing: EASE });
      outgoingOpacity.value = withTiming(0, { duration: dur, easing: EASE });
    } else {
      // The exact reverse: the incoming layer replays the forward
      // transition's outgoing curve backwards; the outgoing layer replays
      // the forward transition's incoming curve backwards — sinking back
      // down small and transparent (reaching that state at the mirrored
      // 40% mark, since the forward opacity arrived early at 60%).
      incomingScale.value = 1.09;
      incomingOpacity.value = 0;
      outgoingScale.value = 1;
      outgoingTranslateY.value = 0;
      outgoingOpacity.value = 1;

      incomingScale.value = withTiming(1, { duration: dur, easing: EASE });
      incomingOpacity.value = withTiming(1, { duration: dur, easing: EASE });
      outgoingScale.value = withTiming(0.88, { duration: dur * (1 - OPACITY_MILESTONE), easing: EASE });
      outgoingTranslateY.value = withTiming(28, { duration: dur * (1 - OPACITY_MILESTONE), easing: EASE });
      outgoingOpacity.value = withTiming(0, { duration: dur * (1 - OPACITY_MILESTONE), easing: EASE });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prevPage, direction]);

  const incomingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: incomingScale.value }, { translateY: incomingTranslateY.value }],
    opacity: incomingOpacity.value,
  }));
  const outgoingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: outgoingScale.value }, { translateY: outgoingTranslateY.value }],
    opacity: outgoingOpacity.value,
  }));

  return (
    <View style={styles.area}>
      {!!prevPage && (
        <Animated.View style={[styles.layer, styles.below, outgoingStyle]} pointerEvents="none">
          {renderPage(prevPage)}
        </Animated.View>
      )}
      {/* Always interactive, even mid-animation — tapping another nav
          target while this screen is still settling in should retarget
          the transition immediately rather than swallow the tap. */}
      <Animated.View style={[styles.layer, styles.above, incomingStyle]}>
        {renderPage(activePage)}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  area: {
    flex: 1,
  },
  layer: {
    ...StyleSheet.absoluteFillObject,
  },
  below: {
    zIndex: 1,
  },
  above: {
    zIndex: 2,
  },
});
