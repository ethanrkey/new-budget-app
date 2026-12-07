import { act, fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import * as feel from "../lib/haptics";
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

// PRESS AND HOLD TO OPEN, and FOLDING OTHER SCROLLS BACK (2026-12-06).

const head = () => screen.getByTestId("spending-mix-head");
const isOpen = () => head().props.accessibilityState.expanded;

test("holding the closed card opens it the moment it goes through, still held, with one tick", async () => {
  const tick = jest.spyOn(feel, "selection").mockImplementation(() => {});
  await render(<SpendingMix mix={mix} />);
  await act(async () => { fireEvent(head(), "pressIn"); });
  await settle(200);
  expect(tick).not.toHaveBeenCalled();
  expect(isOpen()).toBe(false);
  await act(async () => { fireEvent(head(), "longPress"); });
  expect(tick).toHaveBeenCalledTimes(1);
  // Open at the tick, with the finger still down (OTA 38 waited for release).
  expect(isOpen()).toBe(true);
  await layout();
  await settle(500);
  expect(heightOf()).toBeCloseTo(BODY_H, 0);
  // Letting go afterwards changes nothing.
  await act(async () => { fireEvent(head(), "pressOut"); });
  await settle(300);
  expect(isOpen()).toBe(true);
  expect(heightOf()).toBeCloseTo(BODY_H, 0);
  expect(tick).toHaveBeenCalledTimes(1);
});

test("the real gesture: a long press through Pressable opens it, once", async () => {
  const tick = jest.spyOn(feel, "selection").mockImplementation(() => {});
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  await render(<SpendingMix mix={mix} />);
  await user.longPress(head(), { duration: 600 });
  expect(tick).toHaveBeenCalledTimes(1);
  expect(isOpen()).toBe(true);
});

test("a quick tap still opens it, with no tick", async () => {
  const tick = jest.spyOn(feel, "selection").mockImplementation(() => {});
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  await render(<SpendingMix mix={mix} />);
  await user.press(head());
  expect(isOpen()).toBe(true);
  expect(tick).not.toHaveBeenCalled();
});

test("a press that is let go of without going through does not open it twice or tick", async () => {
  const tick = jest.spyOn(feel, "selection").mockImplementation(() => {});
  await render(<SpendingMix mix={mix} />);
  // A press the list canceled (it became a scroll): in, then out, no press.
  await act(async () => { fireEvent(head(), "pressIn"); });
  await settle(150);
  await act(async () => { fireEvent(head(), "pressOut"); });
  expect(isOpen()).toBe(false);
  expect(tick).not.toHaveBeenCalled();
});

test("an open card has no hold: it closes on a long press exactly as on a tap", async () => {
  const tick = jest.spyOn(feel, "selection").mockImplementation(() => {});
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  await render(<SpendingMix mix={mix} />);
  await user.press(head());
  await layout();
  await settle(500);
  await user.longPress(head(), { duration: 600 });
  expect(isOpen()).toBe(false);
  expect(tick).not.toHaveBeenCalled();
});

test("folding Other tells the Ledger how much the card is about to shrink", async () => {
  const onFoldOther = jest.fn();
  const withOther = {
    ...mix,
    slices: [...mix.slices, { ...slice("other", "Other", 50, 2), bucket: "other", children: [slice("gym", "Gym", 50, 2)] }],
  };
  await render(<SpendingMix mix={withOther} onFoldOther={onFoldOther} />);
  await press();
  await layout();
  await settle(500);
  await act(async () => { fireEvent.press(screen.getByText("Other")); });
  await layout(BODY_H + 120);
  await settle(400);
  // Opening Other is not a fold.
  expect(onFoldOther).not.toHaveBeenCalled();
  await act(async () => { fireEvent.press(screen.getByText("⌃ Fold back into Other")); });
  await layout(BODY_H);
  expect(onFoldOther).toHaveBeenCalledTimes(1);
  expect(onFoldOther.mock.calls[0][1]).toBe(120);
  // The card itself, so the Ledger can measure where it is.
  expect(onFoldOther.mock.calls[0][0]).toBeTruthy();
});

// THROUGH PRESSABILITY ITSELF. RNTL's userEvent.longPress calls the
// handlers directly, so it cannot see the one thing that matters here:
// Pressable decides AT RELEASE whether the release was a tap, by whether
// a long-press handler is still attached. These send the raw responder
// events Pressable handles, with its real long-press timer, so a release
// that closes the card the hold just opened fails here.
function touch(t: number) {
  return {
    persist() {},
    currentTarget: { measure() {} },
    nativeEvent: { timestamp: t, locationX: 10, locationY: 10, pageX: 30, pageY: 30, touches: [], changedTouches: [], identifier: 1, target: 1 },
    touchHistory: { touchBank: [], numberActiveTouches: 1, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: t },
  };
}
async function hold(ms: number) {
  await act(async () => { fireEvent(head(), "responderGrant", touch(0)); });
  await settle(ms);
  await act(async () => { fireEvent(head(), "responderRelease", touch(ms)); });
  await settle(50);
}

test("a real hold opens the card at the tick and the release leaves it open", async () => {
  const tick = jest.spyOn(feel, "selection").mockImplementation(() => {});
  await render(<SpendingMix mix={mix} />);
  await act(async () => { fireEvent(head(), "responderGrant", touch(0)); });
  await settle(300);
  expect(isOpen()).toBe(false);
  expect(tick).not.toHaveBeenCalled();
  await settle(200);
  // Past the hold, finger still down: open already, ticked once.
  expect(isOpen()).toBe(true);
  expect(tick).toHaveBeenCalledTimes(1);
  await settle(300);
  await act(async () => { fireEvent(head(), "responderRelease", touch(800)); });
  await settle(50);
  expect(isOpen()).toBe(true);
  expect(tick).toHaveBeenCalledTimes(1);
});

test("a real short press on the closed card opens it, and on the open card closes it", async () => {
  const tick = jest.spyOn(feel, "selection").mockImplementation(() => {});
  await render(<SpendingMix mix={mix} />);
  await hold(100);
  expect(isOpen()).toBe(true);
  await hold(100);
  expect(isOpen()).toBe(false);
  expect(tick).not.toHaveBeenCalled();
});

test("a real long press on the OPEN card closes it on release, as it always has", async () => {
  const tick = jest.spyOn(feel, "selection").mockImplementation(() => {});
  await render(<SpendingMix mix={mix} />);
  await hold(100);
  expect(isOpen()).toBe(true);
  await hold(700);
  expect(isOpen()).toBe(false);
  expect(tick).not.toHaveBeenCalled();
});
