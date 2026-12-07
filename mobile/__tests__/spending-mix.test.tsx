import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, StyleSheet } from "react-native";
import SpendingMix from "../components/SpendingMix";

// THE PLANNED SPENDING CARD OPENS AND CLOSES, IT DOES NOT POP (2026-12-06).
//
// The owner, on iOS: the card on the Ledger "expands and collapses too
// abruptly". The body mounted and unmounted in a single frame, so it and
// every row under it jumped by the body's whole height. Now the body's
// measured height eases in and out. This pins the mechanics a renderer
// can see: the clip's height over time, the body staying mounted until
// it has finished closing, VoiceOver's view of it, and Reduce Motion.
// How it LOOKS was checked by rendering it through react-native-web
// and sampling frames; see the spec.

const slice = (key: string, label: string, amount: number, percent: number) =>
  ({ key, label, amount, percent, bucket: "bill", role: "spend" }) as any;

const mix = {
  slices: [slice("rent", "Rent", 1450, 70), slice("phone", "Phone", 620, 30)],
  total: 2070,
  from: "2026-12-01",
  to: "2026-12-31",
} as any;

const BODY_H = 180;
const heightOf = () => StyleSheet.flatten(screen.getByTestId("spending-mix-body", { includeHiddenElements: true }).props.style).height;

async function settle(ms: number) {
  await act(async () => { jest.advanceTimersByTime(ms); });
}
async function press() {
  await act(async () => { fireEvent.press(screen.getByTestId("spending-mix-head")); });
}
async function layout(h = BODY_H) {
  // The body is the clip's only child; its onLayout is what gets measured.
  const body = screen.getByTestId("spending-mix-body", { includeHiddenElements: true }).children[0] as any;
  await act(async () => { fireEvent(body, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 340, height: h } } }); });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("closed, the body is not there at all", async () => {
  await render(<SpendingMix mix={mix} />);
  expect(screen.queryByTestId("spending-mix-body", { includeHiddenElements: true })).toBeNull();
  expect(screen.getByTestId("spending-mix-head").props.accessibilityState).toEqual({ expanded: false });
});

test("opening eases the height from 0 to the measured body, not in one frame", async () => {
  await render(<SpendingMix mix={mix} />);
  await press();
  expect(screen.getByTestId("spending-mix-head").props.accessibilityState).toEqual({ expanded: true });
  await layout();
  expect(heightOf()).toBe(0);
  await settle(100);
  const mid = heightOf();
  expect(mid).toBeGreaterThan(0);
  expect(mid).toBeLessThan(BODY_H);
  await settle(400);
  expect(heightOf()).toBeCloseTo(BODY_H, 0);
  expect(screen.getByText("Rent")).toBeTruthy();
});

test("closing shrinks it first and only then unmounts it", async () => {
  await render(<SpendingMix mix={mix} />);
  await press();
  await layout();
  await settle(500);
  await press();
  await settle(80);
  // Still on screen, part way down, and already hidden from VoiceOver.
  const body = screen.getByTestId("spending-mix-body", { includeHiddenElements: true });
  expect(heightOf()).toBeGreaterThan(0);
  expect(heightOf()).toBeLessThan(BODY_H);
  expect(body.props.accessibilityElementsHidden).toBe(true);
  expect(body.props.pointerEvents).toBe("none");
  await settle(400);
  expect(screen.queryByTestId("spending-mix-body", { includeHiddenElements: true })).toBeNull();
});

test("reopening while it is still closing turns it around", async () => {
  await render(<SpendingMix mix={mix} />);
  await press();
  await layout();
  await settle(500);
  await press();
  await settle(80);
  await press();
  await settle(500);
  expect(screen.getByTestId("spending-mix-body", { includeHiddenElements: true })).toBeTruthy();
  expect(heightOf()).toBeCloseTo(BODY_H, 0);
});

test("opening Other changes the height smoothly too", async () => {
  const withOther = {
    ...mix,
    slices: [...mix.slices, { ...slice("other", "Other", 50, 2), bucket: "other", children: [slice("gym", "Gym", 50, 2)] }],
  };
  await render(<SpendingMix mix={withOther} />);
  await press();
  await layout();
  await settle(500);
  await act(async () => { fireEvent.press(screen.getByText("Other")); });
  await layout(BODY_H + 40);
  await settle(60);
  expect(heightOf()).toBeGreaterThan(BODY_H);
  expect(heightOf()).toBeLessThan(BODY_H + 40);
  await settle(400);
  expect(heightOf()).toBeCloseTo(BODY_H + 40, 0);
});

test("with Reduce Motion on, it opens at once", async () => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  await render(<SpendingMix mix={mix} />);
  await act(async () => {}); // let the setting arrive
  await press();
  await layout();
  await settle(20);
  expect(heightOf()).toBeCloseTo(BODY_H, 0);
});
