import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native";
import Svg, { Path } from "react-native-svg";
import { HBar } from "../lib/charts";
import * as feel from "../lib/haptics";
import { T, money } from "../lib/theme";
import { sliceFill, DEGRADED_SOLID } from "../../src/engine/palette.ts";
import type { SpendingMix as Mix, SpendingSlice } from "../../src/engine/types.ts";
import { fmtDate } from "../../src/shared/dates.ts";
import { SPENDING_COPY as COPY } from "../../src/content/spending.ts";

// The web panel, same data and same rules, different primitives.
// Carried over verbatim because they are rules, not layout:
//   - every slice carries its label inline (identity never rests on color)
//   - item slices carry their parent's name ("Rent · Fixed bill")
//   - the pie NEVER re-shapes; Other expands in the legend only
//   - the bar expands rows in place
//   - open replaces the Other row rather than nesting under it

// THE CARD OPENS AND CLOSES, it does not pop (2026-12-06, the owner's
// report: "too abrupt"). The body used to mount and unmount in one
// frame, so the card and every Ledger row under it jumped by its whole
// height. Now:
//   - the body is measured once it mounts and its height eases between
//     0 and that measurement, so the rows below slide instead of jump;
//   - it fades with the height, and the chevron turns rather than
//     swapping glyphs;
//   - opening "Other" changes the measured height, and that eases too;
//   - closing keeps the body mounted until it has finished shrinking,
//     then unmounts it, so a closed card costs nothing and VoiceOver
//     cannot reach rows nobody can see.
// Core Animated, not Reanimated: height is a layout property, and the
// JS-driven timing here is the same one CalendarView uses for its month
// slide, so nothing new has to exist in the native build.
// Reduce Motion skips the animation entirely.
const OPEN_MS = 280;
const CLOSE_MS = 220;
const RESIZE_MS = 220;
const EASE_OPEN = Easing.out(Easing.cubic);
const EASE_CLOSE = Easing.inOut(Easing.cubic);

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { if (live) setReduce(!!v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", (v: boolean) => setReduce(!!v));
    return () => { live = false; sub?.remove?.(); };
  }, []);
  return reduce;
}

// PRESS AND HOLD (2026-12-06, the owner's request; closing too since
// 2026-12-09). A press squeezes the card in for as long as it is held,
// slowly at first so a touch that becomes a scroll barely moves it. At
// HOLD_MS it "goes through": one selection tick, and the card opens, or
// closes, THEN, under the finger, springing back out to full size as it
// does. Letting go afterwards does nothing more (the owner, after OTA
// 38, which opened on release: "I don't like that"). A quick tap still
// opens and closes it as before. A press that turns into a scroll is
// canceled by the list and the card springs back as it was.
// The squeeze is a transform, so it runs on the native driver and never
// touches the height animation, which lives on a different view.
//
// The long-press handler is ALWAYS attached. Pressable decides at
// release whether the release was a tap, by whether a long-press handler
// is attached and the long press fired; with one always there, the
// release after a hold is never also a tap, so it cannot undo the hold.
const HOLD_MS = 400;
const SQUEEZE = 0.035;

export default function SpendingMix({ mix, onFoldOther }: {
  mix: Mix;
  /**
   * Other was just folded back. The card's view, and how much shorter
   * it is about to get, so the Ledger can scroll it wholly into view
   * while it shrinks rather than after.
   */
  onFoldOther?: (card: View, shrinkBy: number) => void;
}) {
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [otherOpen, setOtherOpen] = useState(false);
  // Mounted while open AND while it is still closing.
  const [mounted, setMounted] = useState(false);
  const reduce = useReduceMotion();

  // 0 = closed, 1 = open. The clip's height is this times the measured body height.
  const progress = useRef(new Animated.Value(0)).current;
  const bodyH = useRef(new Animated.Value(0)).current;
  const measured = useRef(0);
  const wantOpen = useRef(false);
  const panel = useRef<View>(null);
  const folding = useRef(false);
  // 0 = at rest, 1 = fully squeezed.
  const squeeze = useRef(new Animated.Value(0)).current;
  const release = () =>
    Animated.spring(squeeze, { toValue: 0, useNativeDriver: true, speed: 22, bounciness: 6 }).start();

  function pressIn() {
    if (reduce) return;
    Animated.timing(squeeze, {
      toValue: 1, duration: HOLD_MS, easing: Easing.in(Easing.quad), useNativeDriver: true,
    }).start();
  }
  function wentThrough() {
    feel.selection();
    release();
    toggle();
  }

  function run(toOpen: boolean) {
    Animated.timing(progress, {
      toValue: toOpen ? 1 : 0,
      duration: reduce ? 0 : toOpen ? OPEN_MS : CLOSE_MS,
      easing: toOpen ? EASE_OPEN : EASE_CLOSE,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished && !toOpen && !wantOpen.current) {
        measured.current = 0;
        setMounted(false);
      }
    });
  }

  function toggle() {
    const next = !open;
    wantOpen.current = next;
    setOpen(next);
    if (!next) { run(false); return; }
    // Reopened while still closing: the body is there and measured.
    if (mounted && measured.current > 0) run(true);
    else setMounted(true); // opens from onLayout, once there is a height
  }

  function onBodyLayout(e: LayoutChangeEvent) {
    const h = e.nativeEvent.layout.height;
    const first = measured.current === 0;
    if (Math.abs(h - measured.current) < 0.5) return;
    const before = measured.current;
    measured.current = h;
    // Folding Other: tell the Ledger now, with the height it will end
    // at, so the scroll and the shrink happen together.
    if (folding.current && !first && h < before) {
      folding.current = false;
      if (panel.current) onFoldOther?.(panel.current, before - h);
    }
    if (first) {
      bodyH.setValue(h);
      if (wantOpen.current) run(true);
      return;
    }
    Animated.timing(bodyH, {
      toValue: h, duration: reduce ? 0 : RESIZE_MS, easing: EASE_OPEN, useNativeDriver: false,
    }).start();
  }

  const clipHeight = Animated.multiply(progress, bodyH);
  const fade = progress.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0.6, 1] });
  const turn = progress.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] });
  const scale = squeeze.interpolate({ inputRange: [0, 1], outputRange: [1, 1 - SQUEEZE] });

  // The account's own hue, one color for every loan, slate for spending,
  // gray for Other — from the same function the web calls, so the two
  // clients cannot disagree about what color an account is. The phone is
  // hardcoded dark. A null fill is an account past the eighth hue.
  const fill = (sl: SpendingSlice) => sliceFill(sl, true);
  const slices = mix.slices;
  const empty = slices.length === 0;
  const barWidth = Math.min(width - 64, 420);

  // Opening Other replaces its row with its parts, in place.
  const shown = otherOpen ? slices.flatMap((sl) => sl.children ?? [sl]) : slices;

  return (
    <Animated.View ref={panel} style={[styles.panel, { transform: [{ scale }] }]} testID="spending-mix">
      <Pressable
        style={styles.head}
        onPress={toggle}
        onPressIn={pressIn}
        onPressOut={release}
        onLongPress={wentThrough}
        delayLongPress={HOLD_MS}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        testID="spending-mix-head"
      >
        <Text style={styles.headLabel}>Planned spending</Text>
        <Text style={styles.headTotal}>{money(mix.total)}</Text>
        {/* The collapsed caret sat low beside the words (the owner,
            2026-12-09: "up a tad"). It was the "⌄" glyph, which a font
            draws near the bottom of its line. Drawn, it centers on the
            words, open or closed, since a turned chevron is the same shape. */}
        <Animated.View style={{ transform: [{ rotate: turn }] }} testID="spending-mix-caret">
          <Caret size={14} />
        </Animated.View>
      </Pressable>

      {mounted && (
        <Animated.View
          style={[styles.clip, { height: clipHeight, opacity: fade }]}
          pointerEvents={open ? "auto" : "none"}
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? "auto" : "no-hide-descendants"}
          testID="spending-mix-body"
        >
        <View style={styles.body} onLayout={onBodyLayout}>
          <Text style={styles.caption}>{COPY.caption(fmtDate(mix.from), fmtDate(mix.to))}</Text>

          {empty ? (
            <Text style={styles.empty}>{COPY.empty}</Text>
          ) : (
            <>
              {shown.map((sl) => {
                if (sl.children) {
                  return (
                    // The whole row, bar and all, and half the gap above
                    // and below it, so no tap on it falls through.
                    <Pressable
                      key={sl.key}
                      onPress={() => setOtherOpen(true)}
                      hitSlop={{ top: 4, bottom: 4 }}
                      style={({ pressed }) => pressed && styles.pressed}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: false }}
                      testID="spending-mix-other"
                    >
                      <Row s={sl} fill={fill(sl)} chevron bar={barWidth} total={mix.total} />
                    </Pressable>
                  );
                }
                return <Row key={sl.key} s={sl} fill={fill(sl)} bar={barWidth} total={mix.total} />;
              })}

              {otherOpen && (
                <Pressable
                  onPress={() => { folding.current = true; setOtherOpen(false); }}
                  hitSlop={{ top: 4, bottom: 4 }}
                  style={({ pressed }) => [styles.fold, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: true }}
                  testID="spending-mix-fold"
                >
                  <Text style={styles.foldText}>⌃ Fold back into Other</Text>
                </Pressable>
              )}
            </>
          )}
        </View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

function Row({
  s, fill, chevron, bar = 0, total = 0,
}: { s: SpendingSlice; fill: string | null; chevron?: boolean; bar?: number; total?: number }) {
  // A null fill is an account past the eighth hue: an OUTLINE rather than
  // a color that already belongs to another account. No fill can collide
  // with a fill, and the row's label carries the identity regardless.
  const swatch = fill
    ? { backgroundColor: fill }
    : { borderWidth: 1.5, borderColor: DEGRADED_SOLID.dark };
  return (
    <View style={styles.rowWrap}>
      <View style={styles.row}>
        <View style={[styles.swatch, swatch]} />
        <Text style={styles.label} numberOfLines={1}>
          {s.label}
          {s.parentLabel ? <Text style={styles.parent}> · {s.parentLabel}</Text> : null}
        </Text>
        {/* Right after "Other (14)", not out by the amount (the owner,
            2026-12-09: "badly placed"). Drawn, not a glyph, so it centers
            on the words' line rather than wherever a font puts "⌄". */}
        {chevron && <Caret size={12} testID="spending-mix-other-caret" />}
        <View style={styles.spacer} />
        <Text style={styles.amount}>{money(s.amount)}</Text>
        <Text style={styles.pct}>{s.percent}%</Text>
      </View>
      {bar > 0 && <HBar pct={total > 0 ? s.amount / total : 0} color={fill ?? DEGRADED_SOLID.dark} width={bar} />}
    </View>
  );
}

// The web's chevron, the same path: its stroke is centered in its box,
// so centering the box centers the mark.
function Caret({ size, testID }: { size: number; testID?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID={testID}>
      <Path d="M6 9l6 6 6-6" stroke={T.faint} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: T.border, borderRadius: 14, marginHorizontal: 16, marginBottom: 10, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  headLabel: { color: T.faint, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.6 },
  headTotal: { color: T.dim, fontSize: 12, flex: 1 },
  // The body sits on top of a clip that grows; positioned absolutely so
  // it lays out at its natural height whatever the clip's is, which is
  // what gets measured.
  clip: { overflow: "hidden" },
  body: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: 12, paddingBottom: 12, gap: 8 },
  caption: { color: T.faint, fontSize: 11, lineHeight: 15 },
  empty: { color: T.faint, textAlign: "center", paddingVertical: 14 },
  rowWrap: { gap: 3, paddingVertical: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: 7 },
  swatch: { width: 9, height: 9, borderRadius: 2 },
  // Only as wide as its words, so the caret can follow them; the spacer
  // after it is what pushes the amount right. Shrinks before it wraps.
  label: { color: T.text, fontSize: 13, flexShrink: 1 },
  spacer: { flex: 1 },
  pressed: { opacity: 0.6 },
  parent: { color: T.faint },
  amount: { color: T.dim, fontSize: 12, fontVariant: ["tabular-nums"] },
  pct: { color: T.faint, fontSize: 11, width: 44, textAlign: "right", fontVariant: ["tabular-nums"] },
  fold: { paddingVertical: 7 },
  foldText: { color: T.faint, fontSize: 11 },
});
