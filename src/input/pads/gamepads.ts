// The same file in Che Campioni, Tiger Wrestling, Tennis Legends, Baba Yaga,
// Volley Legends, Slot Car Club and Mini-Z: a correction made here belongs in
// all of them.
import { PAD_LAYOUTS } from "./padlayouts";

const known = new Map<string, string>();
for (const row of PAD_LAYOUTS) {
  const [platform, layout, ids] = row.split("|");
  for (let i = 0; i < ids.length; i += 8) known.set(platform + ids.slice(i, i + 8), layout);
}
// The maker and model the browser writes in the name: Chrome puts them at the
// end, Firefox and Safari at the start.
const FIREFOX = /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i;
export function padModel(id: string) {
  const m = /vendor:\s*([0-9a-f]{1,4})\s+product:\s*([0-9a-f]{1,4})/i.exec(id) ?? FIREFOX.exec(id);
  return m ? (m[1].padStart(4, "0") + m[2].padStart(4, "0")).toLowerCase() : "";
}
function platform() {
  const name = globalThis.navigator?.userAgent ?? "";
  return /android/i.test(name) ? "a" : /mac|iphone|ipad/i.test(name) ? "m" : /linux|cros|x11/i.test(name) ? "l" : "w";
}
// The wiring most pads without a mapping share: the left button first.
const USUAL = "b1,b2,b0,b3,b4,b5,b6,b7,b8,b9,b10,b11,h,s,a2,a3";
function listed(id: string, system: string) {
  const model = padModel(id);
  return model ? [system, "w", "m", "l", "a"].map((s) => known.get(s + model)).find(Boolean) : undefined;
}
// Pads set up by hand by the player, by name. These speak of buttons and axes
// exactly as the browser numbers them.
let custom: Record<string, string> = {};
export const usePadSetups = (setups: Record<string, string>) => void (custom = setups);
// Whether the buttons are certainly in their places, or only probably.
export const padCertain = (pad: Gamepad) => !!custom[pad.id] || pad.mapping === "standard" || !!listed(pad.id, platform());

// Windows exposes racing wheels, pedals and other HID devices through the
// Gamepad API. FIFA-style controls require a conventional dual-stick pad.
const foreign = /wheel|pedal|hotas|flight stick|flightstick|rudder|throttle|racing|shifter|vjoy|keyboard|mouse/i;
const named = /gamepad|game pad|controller|joypad|joystick|xbox|dualshock|dualsense|playstation|switch pro|8bitdo/i;
// Windows may list one Xbox pad twice, by its standard and raw.
const twin = (pad: Gamepad, sure: Gamepad[]) => sure.some((one) => {
  const make = padModel(pad.id).slice(0, 4), xbox = /xinput|xbox|x-box/i;
  return (make && make === padModel(one.id).slice(0, 4)) || (xbox.test(one.id) && (make === "045e" || xbox.test(pad.id)));
});
export const padKey = (pad: Gamepad) => pad.index + pad.id;
// `used` holds the pads on which a button has been pressed: beside a standard
// pad, any other device counts only once somebody is really playing with it.
export function footballGamepads(list: ArrayLike<Gamepad | null>, used?: Set<string>): Gamepad[] {
  const connected = Array.from(list).filter((pad): pad is Gamepad => !!pad?.connected && (!!custom[pad.id] || !foreign.test(pad.id)));
  const sure = connected.filter((pad) => pad.mapping === "standard" || custom[pad.id]);
  const other = connected.filter((pad) => !sure.includes(pad) && !twin(pad, sure) && pad.axes.length >= 2 && pad.buttons.length >= 8 &&
    (listed(pad.id, platform()) || (pad.axes.length >= 4 && pad.buttons.length >= 10 && named.test(pad.id))));
  return sure.length ? [...sure, ...other.filter((pad) => used?.has(padKey(pad)))] : other;
}

// A worn stick does not come back to zero. Where it stays still for a while
// near the middle, that is its middle.
type Rest = { at: number[]; since: number[]; zero: number[]; low: boolean[]; high: boolean[]; hat: number };
const STILL = 2000, NEAR = 0.2;
const rests = new Map<string, Rest>();
function restOf(pad: Gamepad, now: number) {
  const key = padKey(pad), n = pad.axes.length;
  let rest = rests.get(key);
  if (!rest || rest.at.length !== n)
    rests.set(key, (rest = { at: [...pad.axes], since: Array(n).fill(now), zero: Array(n).fill(0), low: Array(n).fill(false), high: Array(n).fill(false), hat: -1 }));
  pad.axes.forEach((v, i) => {
    if (Math.abs(v - rest.at[i]) > 0.015) {
      rest.at[i] = v;
      rest.since[i] = now;
    } else if (now - rest.since[i] > STILL && Math.abs(v) < NEAR) rest.zero[i] = v;
    if (v < -0.5) rest.low[i] = true;
    if (v > 0.5) rest.high[i] = true;
    // Only a released cross reads outside the range.
    if (Math.abs(v) > 1.05) rest.hat = i;
  });
  return rest;
}

const DEAD = 0.15, FULL = 0.95;
// One round dead zone, and past it the whole range: small movements count and
// directions are not bent towards the axes.
export function stickAxes(x: number, z: number): [number, number] {
  const length = Math.hypot(x, z);
  if (!(length > DEAD)) return [0, 0];
  const scale = Math.min(1, (length - DEAD) / (FULL - DEAD)) / length;
  return [x * scale, z * scale];
}

// `values`: how far each button is pressed, for the triggers of the racing games;
// `sticks`: the sticks as they are, without the dead zone.
export type PadState = { down: boolean[]; values: number[]; axes: number[]; sticks: number[]; stickless?: boolean };
const depth = (b: GamepadButton | undefined) => (b ? Math.min(1, Math.max(b.value || 0, b.pressed && !b.value ? 1 : 0)) : 0);
const firmly = (b: GamepadButton | undefined) => !!b && (b.pressed || b.value > 0.4);
// The cross as one axis: eight steps going round, clockwise from above.
const turnOf = (v: number) => (Math.abs(v) > 0.05 && Math.abs(v) <= 1.05 ? Math.round((v + 1) * 3.5) : -1);
const HAT: Record<string, number[]> = { 1: [7, 0, 1], 2: [1, 2, 3], 4: [3, 4, 5], 8: [5, 6, 7] };
// Buttons and sticks in the standard order, whatever the pad.
export function readPad(pad: Gamepad, now = Date.now(), system = platform()): PadState {
  const rest = restOf(pad, now), n = pad.axes.length, own = custom[pad.id];
  const raw = (i: number) => (pad.axes[i] ?? 0) - (rest.zero[i] ?? 0);
  // As they are: a hand holding a car on a wide bend is as still as a worn stick.
  let down: boolean[], values: number[] | undefined, sticks: number[], centred: number[], stickless = false;
  if (!own && pad.mapping === "standard") {
    down = Array.from({ length: 16 }, (_, i) => firmly(pad.buttons[i]));
    centred = [0, 1, 2, 3].map(raw);
    sticks = [0, 1, 2, 3].map((i) => pad.axes[i] ?? 0);
  } else {
    const part = (own ?? listed(pad.id, system) ?? USUAL).replace(",h,", ",h0.1,h0.4,h0.8,h0.2,").replace(",s,", ",a0,a1,").split(",");
    const firefox = FIREFOX.test(pad.id), joydev = system === "l" || system === "a";
    // The archive numbers the axes one after the other. Chrome, outside Linux,
    // gives each kind its fixed place: the second axis of the right stick is
    // then the sixth, and analogue triggers fill the holes.
    const holes = !own && !firefox && !joydev && n >= 6 && part[18] === "a2" && /^a3~?$/.test(part[19]);
    const axis = (token: string) => {
      const [, sign, index, flip] = /^([+-]?)a(\d+)(~?)$/.exec(token)!;
      const i = holes && index === "3" ? 5 : holes && index === "5" ? 3 : +index;
      return { i, v: raw(i) * (flip ? -1 : 1), plain: (pad.axes[i] ?? 0) * (flip ? -1 : 1), sign };
    };
    const hat = rest.hat >= 0 ? rest.hat : 9, turn = n > hat ? turnOf(pad.axes[hat]) : -1;
    const cross = (side: string) => (joydev && rest.hat < 0
      ? n >= 6 && !!({ 1: pad.axes[n - 1] < -0.5, 4: pad.axes[n - 1] > 0.5, 8: pad.axes[n - 2] < -0.5, 2: pad.axes[n - 2] > 0.5 } as Record<string, boolean>)[side]
      : HAT[side].includes(turn));
    values = [];
    // A pad with only the cross moves with that.
    stickless = !part[16] && !part[17];
    down = part.slice(0, 16).map((token, k) => {
      if (!token) return false;
      if (token[0] === "b") {
        values![k] = depth(pad.buttons[+token.slice(1)]);
        return firmly(pad.buttons[+token.slice(1)]);
      }
      if (token[0] === "h") return cross(token.slice(3));
      const { i, v, sign } = axis(token);
      // A cross wired as the left stick is read there already.
      if (k > 11) return (stickless || i > 1) && (sign === "-" ? v < -0.5 : v > 0.5);
      // A trigger rests at one end, but reads 0 until it is first touched.
      const flip = token.endsWith("~"), full = (flip ? rest.high : rest.low)[i];
      const pull = sign ? (sign === "-" ? -v : v) : full ? (pad.axes[i] * (flip ? -1 : 1) + 1) / 2 : v;
      values![k] = Math.min(1, Math.max(0, pull));
      return sign ? (sign === "-" ? v < -0.4 : v > 0.4) : full ? pad.axes[i] * (flip ? -1 : 1) > -0.2 : v > 0.4;
    });
    centred = part.slice(16, 20).map((token) => (token.includes("a") ? axis(token).v : 0));
    sticks = part.slice(16, 20).map((token) => (token.includes("a") ? axis(token).plain : 0));
    if (stickless) centred = sticks = [Number(down[15]) - Number(down[14]), Number(down[13]) - Number(down[12]), sticks[2], sticks[3]];
  }
  return {
    down, sticks, stickless,
    values: down.map((on, k) => (values ? values[k] ?? Number(!!on) : depth(pad.buttons[k]))),
    axes: [...stickAxes(centred[0], centred[1]), ...stickAxes(centred[2], centred[3])],
  };
}

// The pads as every game would like them: all standard, whatever they are.
export type AnyPad = Gamepad & { raw: Gamepad };
const all = (): (Gamepad | null)[] => Array.from(globalThis.navigator?.getGamepads?.() ?? []);
const idle = new Set<string>(), used = new Set<string>();
// A tap shorter than a frame of the game, on a slow device, is kept for the
// next one: the pads are looked at more often than the picture is drawn. A
// press the game has already seen is let go exactly when the finger lets go.
const latched = new Map<string, number>(), before = new Map<string, boolean[]>();
let frame = 0, watching = false, quiet = false, closing = false;
function look() {
  for (const pad of all()) {
    if (!pad?.connected) continue;
    const key = padKey(pad);
    if (!pad.buttons.some(firmly)) idle.add(key);
    else if (idle.has(key)) used.add(key);
    if (pad.mapping === "standard" && !custom[pad.id] || used.has(key))
      before.set(key, readPad(pad).down.map((on, k) => {
        if (on && !before.get(key)?.[k]) latched.set(key + "#" + k, frame);
        return on;
      }));
  }
}
function watch() {
  if (watching || typeof requestAnimationFrame !== "function") return;
  watching = true;
  const next = () => {
    frame++;
    for (const [k, at] of latched) if (frame - at > 1) latched.delete(k);
    requestAnimationFrame(next);
  };
  requestAnimationFrame(next);
  setInterval(look, 6);
}
// While a pad is tried or set up the game does not feel it, nor afterwards
// until everything has been let go.
export function hushPads(on: boolean) {
  closing = quiet && !on;
  quiet = on;
}
function shape(raw: Gamepad, clean: boolean, latch: boolean, still = false): AnyPad {
  const state = readPad(raw), key = padKey(raw) + "#";
  return {
    raw, id: raw.id, index: raw.index, connected: true, mapping: "standard", timestamp: raw.timestamp,
    vibrationActuator: raw.vibrationActuator,
    axes: still ? [0, 0, 0, 0] : clean ? state.axes : state.sticks,
    buttons: state.down.map((on, k) => {
      // There the cross is already the stick: it does nothing else.
      if (clean && state.stickless && k > 11) return { pressed: false, touched: false, value: 0 };
      const pressed = (on ? (latch && latched.delete(key + k), true) : latch && latched.has(key + k)) && !still;
      return { pressed, touched: pressed, value: still ? 0 : Math.max(state.values[k], pressed && k !== 6 && k !== 7 ? 1 : 0) };
    }),
  } as unknown as AnyPad;
}
function hushed(pads: Gamepad[]) {
  if (closing && !pads.some((p) => readPad(p).down.some(Boolean))) closing = false;
  return quiet || closing;
}
export function standardPads({ clean = true } = {}): AnyPad[] {
  watch();
  look();
  const pads = footballGamepads(all(), used), still = hushed(pads);
  return pads.map((raw) => shape(raw, clean, true, still));
}
// For a game that chooses its pads by itself: this one as a standard pad, or
// as it is when its buttons are not known for certain.
export function certainPad(raw: Gamepad): Gamepad {
  watch();
  look();
  return padCertain(raw) ? shape(raw, false, true) : raw;
}
// For the games with a reading of their own (wheels, radios, calibration):
// every device stays in its place, and only a pad the browser does not know
// but the archive or its owner does is turned into a standard one.
export function adoptPads(list: ArrayLike<Gamepad | null>): (Gamepad | null)[] {
  const pads = Array.from(list), sure = pads.filter((p): p is Gamepad => !!p?.connected && p.mapping === "standard" && !foreign.test(p.id));
  const mine = pads.filter((p): p is Gamepad => !!p?.connected && (!!custom[p.id] ||
    (p.mapping !== "standard" && !foreign.test(p.id) && !!listed(p.id, platform()) && !twin(p, sure))));
  if (!mine.length && !quiet && !closing) return pads;
  const still = hushed([...new Set([...sure, ...mine])]);
  return pads.map((p) => (p && (mine.includes(p) || (still && sure.includes(p))) ? shape(p, false, false, still) : p));
}
// What the player has set up stays on the device.
const KEY = "controller-setup-v1";
export function loadPadSetups(): Record<string, string> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    custom = saved && typeof saved === "object" ? saved : {};
  } catch {
    custom = {};
  }
  return custom;
}
export function keepPadSetup(id: string, layout: string | null) {
  custom = { ...custom };
  if (layout) custom[id] = layout;
  else delete custom[id];
  try {
    localStorage.setItem(KEY, JSON.stringify(custom));
  } catch {
    // It holds until the page is closed.
  }
}
export const hasPadSetup = (id: string) => !!custom[id];

// Setting a pad up by hand: one thing at a time, press it and let go.
export const PAD_STEPS: { ask: string; slot: number; stick?: boolean; optional?: boolean }[] = [
  { ask: "il tasto in basso (A / ✕)", slot: 0 },
  { ask: "il tasto a destra (B / ○)", slot: 1 },
  { ask: "il tasto a sinistra (X / □)", slot: 2 },
  { ask: "il tasto in alto (Y / △)", slot: 3 },
  { ask: "il dorsale sinistro (LB / L1)", slot: 4 },
  { ask: "il dorsale destro (RB / R1)", slot: 5 },
  { ask: "il grilletto sinistro (LT / L2)", slot: 6 },
  { ask: "il grilletto destro (RT / R2)", slot: 7 },
  { ask: "il tasto pausa (Menu / Options / Start)", slot: 9 },
  { ask: "la levetta sinistra verso destra", slot: 16, stick: true },
  { ask: "la levetta sinistra verso il basso", slot: 17, stick: true },
  { ask: "la levetta destra verso destra", slot: 18, stick: true, optional: true },
  { ask: "la levetta destra verso il basso", slot: 19, stick: true, optional: true },
  { ask: "la levetta destra premuta fino al clic (R3)", slot: 11, optional: true },
  { ask: "il tasto indietro (View / Share / Select)", slot: 8, optional: true },
  { ask: "la croce direzionale su", slot: 12, optional: true },
  { ask: "la croce direzionale giù", slot: 13, optional: true },
  { ask: "la croce direzionale a sinistra", slot: 14, optional: true },
  { ask: "la croce direzionale a destra", slot: 15, optional: true },
];
// A button the pad does not have is passed over by itself after this long (s).
export const PAD_SKIP = 8;
export class PadSetup {
  pad: Gamepad | null = null;
  step = -1;
  left = PAD_SKIP;
  note = "";
  layout = Array<string>(20).fill("");
  private base = new Map<number, { buttons: boolean[]; axes: number[] }>();
  private held = "";
  get done() {
    return this.step >= PAD_STEPS.length;
  }
  get ask() {
    return PAD_STEPS[this.step];
  }
  skip() {
    if (this.step >= 0 && !this.done) this.next();
  }
  private next() {
    this.step++;
    this.left = PAD_SKIP;
    this.note = "";
  }
  // What has moved since the pad was at rest.
  private moved(pad: Gamepad, stick: boolean) {
    const base = this.base.get(pad.index)!, button = pad.buttons.findIndex((b, i) => firmly(b) && !base.buttons[i]);
    if (button >= 0 && !stick) return "b" + button;
    let best = "", most = 0.5;
    pad.axes.forEach((v, i) => {
      const from = base.axes[i], change = Math.abs(v - from);
      if (Math.abs(from) > 1.05) {
        const turn = turnOf(v);
        if (!stick && turn >= 0 && turn % 2 === 0) [best, most] = ["h0." + [1, 2, 4, 8][turn / 2], 9];
      } else if (change > most && Math.abs(v) > 0.6 && (!stick || Math.abs(from) < 0.5))
        [best, most] = [stick ? "a" + i + (v < 0 ? "~" : "") : (v > 0 ? "+a" : "-a") + i, change];
    });
    return best;
  }
  update(list: ArrayLike<Gamepad | null>, dt: number) {
    if (this.done) return;
    const pads = Array.from(list).filter((p): p is Gamepad => !!p?.connected);
    for (const p of pads)
      if (!this.base.has(p.index)) this.base.set(p.index, { buttons: p.buttons.map(firmly), axes: [...p.axes] });
    if (!this.pad) {
      this.pad = pads.find((p) => p.buttons.some((b, i) => firmly(b) && !this.base.get(p.index)!.buttons[i])) ?? null;
      // A button already down when the screen opened counts once let go.
      for (const p of pads) p.buttons.forEach((b, i) => { if (!firmly(b)) this.base.get(p.index)!.buttons[i] = false; });
      if (this.pad) this.held = "start";
      return;
    }
    const { index, id } = this.pad, pad = pads.find((p) => p.index === index && p.id === id);
    if (!pad) return void (this.note = "Controller scollegato: ricollegalo.");
    this.pad = pad;
    if (this.held) {
      if (this.moved(pad, false) || this.moved(pad, true)) return;
      if (this.held === "start") this.next();
      this.held = "";
      return;
    }
    const { slot, stick, optional } = this.ask, got = this.moved(pad, !!stick);
    if (!got) {
      if (optional && (this.left -= dt) <= 0) this.next();
      return;
    }
    this.held = got;
    const plain = (t: string) => t.replace(/[+~-]/g, "");
    if (this.layout.some((t) => t && (t === got || (stick && plain(t) === plain(got)))))
      return void (this.note = "Questo l’hai già usato: provane un altro.");
    this.layout[slot] = got;
    this.next();
  }
  get result() {
    return this.layout.join(",");
  }
}
