// The same file in Che Campioni, Tiger Wrestling, Tennis Legends, Baba Yaga,
// Slot Car Club and Mini-Z: the screen to try a controller and to set it up.
import { hasPadSetup, hushPads, keepPadSetup, PadSetup, padCertain, PAD_STEPS, readPad, footballGamepads } from "./gamepads";

const STYLE = `
:host{all:initial;position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;overflow:auto;padding:16px;background:rgba(5,10,22,.86);color:#fff;font:16px/1.4 system-ui,sans-serif;text-align:left}
*{box-sizing:border-box}
.card{width:min(680px,100%);padding:22px 24px;border-radius:14px;background:#14213a;box-shadow:0 20px 60px rgba(0,0,0,.6)}
h2{margin:0 0 4px;font:700 25px/1.2 system-ui,sans-serif;color:#fff;text-transform:none;letter-spacing:0}
p{margin:6px 0 12px;color:#c9d6ee;font-size:15px;overflow-wrap:anywhere}
.ask{min-height:62px;margin:12px 0;font:700 22px/1.35 system-ui,sans-serif;color:var(--accent)}
.ask small{display:block;font:400 15px/1.4 system-ui,sans-serif;color:#c9d6ee}
ul{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:12px 0;padding:0;list-style:none}
li{position:relative;overflow:hidden;margin:0;padding:8px 6px;border-radius:8px;background:#243555;color:#dfe8f8;font-size:14px;text-align:center}
li i{position:absolute;inset:0 auto 0 0;width:0;background:var(--accent);opacity:.45}
li.on{outline:2px solid var(--accent);color:#fff;font-weight:700}
.sticks{display:flex;gap:22px;justify-content:center;margin:12px 0}
.sticks span{display:grid;justify-items:center;gap:5px;font-size:13px;color:#c9d6ee}
.sticks b{position:relative;display:block;width:78px;height:78px;border-radius:50%;background:#243555}
.sticks i{position:absolute;left:50%;top:50%;width:20px;height:20px;margin:-10px;border-radius:50%;background:var(--accent)}
nav{display:flex;flex-wrap:wrap;gap:9px;margin-top:14px}
button{flex:1 1 170px;margin:0;padding:12px 14px;border:0;border-radius:9px;background:#2d4370;color:#fff;font:600 16px/1.2 system-ui,sans-serif;cursor:pointer}
button:focus-visible{outline:3px solid #fff}
button.main{background:var(--accent);color:#10192c}
[hidden]{display:none!important}`;
const NAMES = ["A / ✕", "B / ○", "X / □", "Y / △", "LB / L1", "RB / R1", "LT / L2", "RT / R2", "Select", "Start", "L3", "R3", "Su", "Giù", "Sinistra", "Destra"];
const HOLD = 1.2;

export function openPadSetup({ accent = "#ffcd27", closed = () => {} } = {}) {
  if (document.querySelector(".padSetup")) return;
  const root = document.createElement("div");
  root.className = "padSetup";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Prova e configura controller");
  root.style.setProperty("--accent", accent);
  // Apart from the page: the style of the game stays out, and this one in.
  const page = root.attachShadow({ mode: "open" });
  page.innerHTML = `<style>${STYLE}</style><div class="card"><h2>Prova e configura controller</h2><p class="who"></p><div class="ask" aria-live="polite" hidden></div>
<section><ul>${NAMES.map((n) => `<li><i></i><span style="position:relative">${n}</span></li>`).join("")}</ul>
<div class="sticks"><span><b><i></i></b>Levetta sinistra</span><span><b><i></i></b>Levetta destra</span></div></section>
<nav><button class="main" data-do="set">Configura i tasti</button><button data-do="skip">Salta questo tasto</button><button data-do="auto">Torna ai comandi automatici</button><button data-do="close">Chiudi</button></nav></div>`;
  const find = <T extends HTMLElement>(q: string) => page.querySelector<T>(q)!;
  const who = find(".who"), ask = find(".ask"), test = find("section");
  const lamps = Array.from(page.querySelectorAll<HTMLElement>("li")), dots = Array.from(page.querySelectorAll<HTMLElement>(".sticks i"));
  const key = (name: string) => find<HTMLButtonElement>(`[data-do=${name}]`);
  const list = () => Array.from(navigator.getGamepads?.() ?? []);
  let setup: PadSetup | null = null, pad: Gamepad | null = null, last = performance.now(), done = "", open = true;
  const held = [0, 0];
  // A pad the game would not take on its own can still be tried and set up.
  const touched = (p: Gamepad) => p.buttons.some((b) => b.pressed || b.value > 0.4);
  // Only this screen hears the keys.
  const keys = (e: KeyboardEvent) => {
    e.stopImmediatePropagation();
    if (e.type !== "keydown") return;
    if (e.code === "Escape") {
      e.preventDefault();
      if (setup) setup = null;
      else close();
    }
    if (/^Arrow/.test(e.code)) {
      e.preventDefault();
      const all = Array.from(page.querySelectorAll<HTMLButtonElement>("button:not([hidden])")), at = all.indexOf(page.activeElement as HTMLButtonElement);
      all[(at + (/Right|Down/.test(e.code) ? 1 : all.length - 1)) % all.length]?.focus();
    }
  };
  function close() {
    if (!open) return;
    open = false;
    for (const type of ["keydown", "keyup"]) removeEventListener(type, keys as EventListener, true);
    root.remove();
    hushPads(false);
    closed();
  }
  function begin() {
    done = "";
    setup = new PadSetup();
  }
  page.addEventListener("click", (e) => {
    const what = (e.target as HTMLElement).closest<HTMLElement>("[data-do]")?.dataset.do;
    e.stopPropagation();
    if (what === "set") begin();
    else if (what === "skip") setup?.skip();
    else if (what === "auto" && pad) keepPadSetup(pad.id, null), (done = "");
    else if (what === "close") setup ? (setup = null) : close();
  });
  function draw(now: number) {
    if (!open) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const found = list().filter((p): p is Gamepad => !!p?.connected);
    if (setup) {
      setup.update(found, dt);
      if (setup.done && setup.pad) {
        keepPadSetup(setup.pad.id, setup.result);
        pad = setup.pad;
        setup = null;
        done = "Fatto! Il controller resta configurato su questo dispositivo. Prova i tasti qui sotto.";
      }
    }
    pad = found.find((p) => touched(p)) ?? found.find((p) => p.index === pad?.index && p.id === pad?.id) ?? footballGamepads(found)[0] ?? null;
    const step = setup?.ask;
    who.textContent = setup ? setup.pad?.id ?? "" : !pad ? "Collega un controller e premi un suo tasto: il browser lo mostra solo dopo." : pad.id;
    ask.hidden = !setup && !done && (!pad || padCertain(pad));
    const title = setup ? (step ? (step.stick ? "Sposta " : "Premi ") + step.ask : "Premi un tasto qualsiasi del controller")
      : done || "Questo modello non è in elenco: prova i tasti e, se non corrispondono, scegli Configura i tasti.";
    const small = !setup ? "" : !step ? "Così so quale controller stai usando." : `${setup.step + 1} di ${PAD_STEPS.length} · ` +
      (setup.note || (step.optional ? `Se non c’è, aspetta: passo avanti tra ${Math.ceil(setup.left)} secondi.` : "Premi e lascia."));
    if (ask.dataset.now !== title + small) {
      ask.dataset.now = title + small;
      ask.textContent = title;
      if (small) ask.append(Object.assign(document.createElement("small"), { textContent: small }));
    }
    test.hidden = !!setup || !pad;
    key("set").hidden = !!setup;
    key("skip").hidden = !setup?.ask;
    key("auto").hidden = !!setup || !pad || !hasPadSetup(pad.id);
    key("close").textContent = setup ? "Annulla" : pad ? "Chiudi · tieni B / ○" : "Chiudi";
    key("set").textContent = pad ? "Configura i tasti · tieni Y / △" : "Configura i tasti";
    if (!setup && pad) {
      const state = readPad(pad);
      lamps.forEach((lamp, k) => {
        lamp.classList.toggle("on", state.down[k]);
        (lamp.firstElementChild as HTMLElement).style.width = Math.round(state.values[k] * 100) + "%";
      });
      dots.forEach((dot, k) => (dot.style.transform = `translate(${state.axes[k * 2] * 28}px,${state.axes[k * 2 + 1] * 28}px)`));
      [1, 3].forEach((k, i) => (held[i] = state.down[k] ? held[i] + dt : 0));
      if (held[0] > HOLD) close();
      else if (held[1] > HOLD) (held[1] = 0), begin();
    }
    if (open) requestAnimationFrame(draw);
  }
  hushPads(true);
  for (const type of ["keydown", "keyup"]) addEventListener(type, keys as EventListener, true);
  document.body.append(root);
  key("set").focus();
  requestAnimationFrame(draw);
}
