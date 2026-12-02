import * as G from "./game.js";

// ===== Persistencia =====
const KEY_GAME = "bt_game_v2";
const KEY_HIST = "bt_history_v2";
const KEY_CLOCK = "bt_clock_v2";
const KEY_THEME = "bt_theme";
const KEY_V1 = "baseball_tracker_final_center_timer_v1";
const MAX_HISTORY = 150;

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

function loadGame() {
  const s = store.get(KEY_GAME);
  if (s && s.v === 2) return { ...G.newGame(), ...s };
  const old = store.get(KEY_V1);
  if (old) {
    const m = G.migrateV1(old);
    if (old.timer) clock = { running: !!old.timer.running, start: old.timer.startEpoch, elapsed: old.timer.elapsedMs || 0 };
    store.del(KEY_V1);
    return m;
  }
  return G.newGame();
}

let clock = store.get(KEY_CLOCK) || { running: false, start: null, elapsed: 0 };
let state = loadGame();
let history = Array.isArray(store.get(KEY_HIST)) ? store.get(KEY_HIST) : [];

function persist() {
  store.set(KEY_GAME, state);
  store.set(KEY_HIST, history);
  store.set(KEY_CLOCK, clock);
}

// ===== DOM =====
const $ = (id) => document.getElementById(id);
const el = {
  rowVisit: $("rowVisit"), rowHome: $("rowHome"),
  nameVisit: $("nameVisit"), nameHome: $("nameHome"),
  scoreVisit: $("scoreVisit"), scoreHome: $("scoreHome"),
  lsNameVisit: $("lsNameVisit"), lsNameHome: $("lsNameHome"),
  lsInnings: $("lsInnings"),
  rV: $("rV"), hV: $("hV"), eV: $("eV"), rH: $("rH"), hH: $("hH"), eH: $("eH"),
  halfArrow: $("halfArrow"), inningNum: $("inningNum"),
  finalOverlay: $("finalOverlay"), finalScore: $("finalScore"),
  pad: $("pad"), undoBtn: $("undoBtn"),
  clockBtn: $("clockBtn"), clockText: $("clockText"),
  toast: $("toast"), scrim: $("scrim"),
  advBtn: $("advBtn"), baseSheetTitle: $("baseSheetTitle"),
  inningSheetVal: $("inningSheetVal"), prevHalfBtn: $("prevHalfBtn"),
  visitInput: $("visitInput"), homeInput: $("homeInput"), inningsSeg: $("inningsSeg"),
  themeColor: $("themeColor"),
};

// ===== Acciones con deshacer =====
function commit(fn) {
  const before = JSON.stringify(state);
  const wasFinal = state.final;
  const prevHalf = state.half + state.inning;
  const prevRuns = G.total(state, "visit") + G.total(state, "home");
  const result = fn(state);
  if (JSON.stringify(state) === before) return; // nada cambió
  history.push(before);
  if (history.length > MAX_HISTORY) history.shift();

  // Mensajes para lo que pasa "solo"
  if (!wasFinal && state.final) {
    stopClock();
    toast("Final del partido");
  } else if (state.half + state.inning !== prevHalf && result) {
    toast(`3 outs · ${halfLabel(state)}`);
  } else if (result === "walk") toast(G.total(state, "visit") + G.total(state, "home") > prevRuns ? "Base por bolas · carrera" : "Base por bolas");
  else if (result === "strikeout") toast("¡Ponchado!");
  else if (result === "homerun") toast("¡Jonrón!");
  else if (result === "error") toast("Error · llega a 1ª");
  else if (G.total(state, "visit") + G.total(state, "home") > prevRuns) toast("¡Carrera!");

  render();
}

function undo() {
  if (!history.length) return;
  state = JSON.parse(history.pop());
  toast("Deshecho");
  render();
}

// ===== Render =====
const halfLabel = (s) => `${s.half === "top" ? "Alta" : "Baja"} ${s.inning}`;
const abbr = (name) => name.trim().slice(0, 3).toUpperCase() || "—";

function render() {
  const s = state;
  const bat = G.batting(s);
  const rv = G.total(s, "visit");
  const rh = G.total(s, "home");

  el.nameVisit.textContent = s.teams.visit;
  el.nameHome.textContent = s.teams.home;
  el.scoreVisit.textContent = rv;
  el.scoreHome.textContent = rh;
  el.rowVisit.classList.toggle("batting", !s.final && bat === "visit");
  el.rowHome.classList.toggle("batting", !s.final && bat === "home");
  el.rowVisit.classList.toggle("leading", rv > rh);
  el.rowHome.classList.toggle("leading", rh > rv);

  // Tablero por entrada
  el.lsNameVisit.textContent = abbr(s.teams.visit);
  el.lsNameHome.textContent = abbr(s.teams.home);
  const n = G.columns(s);
  const frag = document.createDocumentFragment();
  for (let i = 0; i < n; i++) {
    const head = document.createElement("div");
    head.className = "lsHead" + (i === s.inning - 1 && !s.final ? " curr" : "");
    head.textContent = i + 1;
    frag.append(head);
    for (const t of ["visit", "home"]) {
      const c = document.createElement("div");
      c.className = "lsCell" + (!s.final && i === s.inning - 1 && t === bat ? " now" : "");
      c.textContent = G.cellText(s, t, i);
      frag.append(c);
    }
  }
  el.lsInnings.replaceChildren(frag);
  // dejar visible la entrada actual
  const colW = el.lsInnings.scrollWidth / n;
  el.lsInnings.scrollLeft = Math.max(0, colW * (s.inning - 1) - el.lsInnings.clientWidth + colW * 2);

  el.rV.textContent = rv; el.hV.textContent = s.hits.visit; el.eV.textContent = s.errors.visit;
  el.rH.textContent = rh; el.hH.textContent = s.hits.home; el.eH.textContent = s.errors.home;

  // Diamante y cuenta
  document.querySelectorAll(".base").forEach((b) => {
    const on = s.bases[Number(b.dataset.base)];
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on);
  });
  for (const kind of ["balls", "strikes", "outs"]) {
    document.querySelectorAll(`.countRow[data-kind="${kind}"] .dot`).forEach((d) => {
      d.classList.toggle("on", Number(d.dataset.n) <= s[kind]);
    });
  }
  el.halfArrow.textContent = s.half === "top" ? "▲" : "▼";
  el.inningNum.textContent = s.inning;
  el.inningSheetVal.textContent = halfLabel(s);
  el.prevHalfBtn.disabled = s.inning === 1 && s.half === "top";

  // Final
  el.finalOverlay.hidden = !s.final;
  el.pad.classList.toggle("locked", s.final);
  if (s.final) {
    const [w, wr, lr] = rv > rh ? [s.teams.visit, rv, rh] : [s.teams.home, rh, rv];
    el.finalScore.textContent = rv === rh ? `Empate ${rv}–${rh}` : `Ganó ${w} ${wr}–${lr}`;
  }

  el.undoBtn.disabled = history.length === 0;
  renderClock();
  persist();
}

// ===== Reloj =====
let clockTimer = null;
const clockMs = () => clock.elapsed + (clock.running && clock.start ? Date.now() - clock.start : 0);

function fmt(ms) {
  const t = Math.floor(ms / 1000);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  const p = (x) => String(x).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
}
function renderClock() {
  el.clockText.textContent = fmt(clockMs());
  el.clockBtn.classList.toggle("running", clock.running);
  el.clockBtn.setAttribute("aria-label", clock.running ? "Pausar cronómetro" : "Iniciar cronómetro");
}
function tick(on) {
  clearInterval(clockTimer);
  clockTimer = on ? setInterval(renderClock, 500) : null;
}
function startClock() { clock = { ...clock, running: true, start: Date.now() }; tick(true); }
function stopClock() {
  if (clock.running) clock = { running: false, start: null, elapsed: clockMs() };
  tick(false);
}

// ===== Toast =====
let toastT = null;
function toast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(() => el.toast.classList.remove("show"), 1400);
}

// ===== Háptica =====
// Android: navigator.vibrate. iOS (Safari 17.4+): tocar un <input switch> da un "tick" háptico.
let hapticLabel = null;
function haptic() {
  try { if (navigator.vibrate) { navigator.vibrate(12); return; } } catch {}
  try {
    if (!hapticLabel) {
      hapticLabel = document.createElement("label");
      hapticLabel.style.cssText = "position:fixed;left:-999px;top:0;opacity:0;";
      hapticLabel.setAttribute("aria-hidden", "true");
      const i = document.createElement("input");
      i.type = "checkbox";
      i.setAttribute("switch", "");
      i.tabIndex = -1;
      hapticLabel.append(i);
      document.body.append(hapticLabel);
    }
    hapticLabel.click();
  } catch {}
}
document.addEventListener("click", (e) => {
  if (e.target.closest("button:not(:disabled)")) haptic();
}, true);

// ===== Hojas inferiores =====
let openSheet = null;
function showSheet(id) {
  closeSheet();
  openSheet = $(id);
  openSheet.hidden = false;
  el.scrim.hidden = false;
}
function closeSheet() {
  if (!openSheet) return;
  if (openSheet.id === "menuSheet") commitTeamNames();
  openSheet.hidden = true;
  el.scrim.hidden = true;
  openSheet = null;
}
el.scrim.addEventListener("click", closeSheet);
document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", closeSheet));
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

// ===== Eventos: botonera =====
const ACTIONS = {
  ball: G.ball,
  strike: G.strike,
  foul: G.foul,
  out: G.batterOut,
  error: G.fieldError,
  hit1: (s) => G.hit(s, 1),
  hit2: (s) => G.hit(s, 2),
  hit3: (s) => G.hit(s, 3),
  hit4: (s) => G.hit(s, 4),
  runPlus: (s) => G.addRuns(s, 1),
  runMinus: (s) => G.addRuns(s, -1),
};
el.pad.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (b) commit(ACTIONS[b.dataset.act]);
});
el.undoBtn.addEventListener("click", undo);

// Tocar los puntos de la cuenta la fija directamente (tocar el último encendido lo apaga)
document.querySelectorAll(".countRow").forEach((row) => {
  row.addEventListener("click", (e) => {
    const d = e.target.closest(".dot");
    if (!d) return;
    const kind = row.dataset.kind;
    const n = Number(d.dataset.n);
    commit((s) => G.setCount(s, kind, s[kind] === n ? n - 1 : n));
  });
});

// ===== Eventos: bases =====
const BASE_NAMES = ["1ª", "2ª", "3ª"];
let activeBase = null;
document.querySelectorAll(".base").forEach((b) => {
  b.addEventListener("click", () => {
    if (state.final) return;
    const i = Number(b.dataset.base);
    if (!state.bases[i]) { commit((s) => G.toggleBase(s, i)); return; }
    activeBase = i;
    el.baseSheetTitle.textContent = `Corredor en ${BASE_NAMES[i]}`;
    el.advBtn.textContent = i === 2 ? "Avanza a home" : `Avanza a ${BASE_NAMES[i + 1]}`;
    el.advBtn.disabled = !G.canAdvance(state, i);
    showSheet("baseSheet");
  });
});
$("baseSheet").addEventListener("click", (e) => {
  const b = e.target.closest("[data-runner]");
  if (!b || activeBase == null) return;
  const i = activeBase;
  const fn = { advance: G.advanceRunner, score: G.runnerScores, out: G.runnerOut, remove: (s) => G.toggleBase(s, i) }[b.dataset.runner];
  closeSheet();
  commit((s) => fn(s, i));
});

// ===== Eventos: entrada =====
$("inningBtn").addEventListener("click", () => { if (!state.final) showSheet("inningSheet"); });
$("prevHalfBtn").addEventListener("click", () => commit(G.prevHalf));
$("nextHalfBtn").addEventListener("click", () => commit(G.nextHalf));

// ===== Eventos: final =====
$("resumeBtn").addEventListener("click", () => commit(G.resume));
$("finalNewBtn").addEventListener("click", () => showSheet("confirmSheet"));

// ===== Eventos: menú =====
function buildInningsSeg() {
  el.inningsSeg.replaceChildren(...G.INNING_OPTIONS.map((n) => {
    const b = document.createElement("button");
    b.textContent = n;
    b.className = state.innings === n ? "on" : "";
    b.addEventListener("click", () => {
      commit((s) => { s.innings = n; });
      buildInningsSeg();
    });
    return b;
  }));
}
function commitTeamNames() {
  const v = el.visitInput.value.trim() || "Visita";
  const h = el.homeInput.value.trim() || "Local";
  if (v !== state.teams.visit || h !== state.teams.home) {
    commit((s) => { s.teams = { visit: v, home: h }; });
  }
}
$("menuBtn").addEventListener("click", () => {
  el.visitInput.value = state.teams.visit;
  el.homeInput.value = state.teams.home;
  buildInningsSeg();
  showSheet("menuSheet");
});
el.visitInput.addEventListener("keydown", (e) => { if (e.key === "Enter") el.homeInput.focus(); });
el.homeInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { el.homeInput.blur(); closeSheet(); } });
$("resetClockBtn").addEventListener("click", () => {
  clock = { running: false, start: null, elapsed: 0 };
  tick(false);
  closeSheet();
  render();
  toast("Reloj en cero");
});
$("newGameBtn").addEventListener("click", () => { commitTeamNames(); showSheet("confirmSheet"); });
$("confirmNo").addEventListener("click", closeSheet);
$("confirmYes").addEventListener("click", () => {
  closeSheet();
  // Va al historial: si fue sin querer, "Deshacer" recupera el partido anterior.
  commit((s) => { Object.assign(s, G.newGame(s)); });
  clock = { running: false, start: null, elapsed: 0 };
  tick(false);
  toast("Partido nuevo");
  render();
});

// ===== Reloj y tema =====
el.clockBtn.addEventListener("click", () => {
  if (clock.running) stopClock(); else startClock();
  render();
});

function applyTheme(t) {
  if (t === "sun") document.documentElement.dataset.theme = "sun";
  else delete document.documentElement.dataset.theme;
  el.themeColor.content = t === "sun" ? "#efe9dc" : "#0b1020";
}
$("themeBtn").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "sun" ? "night" : "sun";
  try { localStorage.setItem(KEY_THEME, next); } catch {}
  applyTheme(next);
  toast(next === "sun" ? "Modo sol" : "Modo noche");
});

// ===== Inicio =====
applyTheme(localStorage.getItem(KEY_THEME) || "night");
if (clock.running) tick(true);
render();

// Al volver a la app, refrescar el reloj al instante
document.addEventListener("visibilitychange", () => { if (!document.hidden) renderClock(); });

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
