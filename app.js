import * as G from "./game.js";
import { COLUMNS, computeStats, formatValue, summaryLine } from "./stats.js";

// ===== Guardado =====
const KEY = {
  game: "bt_game_v2",
  history: "bt_history_v2",
  clock: "bt_clock_v2",
  roster: "bt_roster",
  season: "bt_season",
  theme: "bt_theme",
  v1: "baseball_tracker_final_center_timer_v1",
};
const MAX_HISTORY = 100;

const store = {
  get(k, fallback) {
    try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; }
  },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

let clock = store.get(KEY.clock, { running: false, start: null, elapsed: 0 });
let state = loadGame();
let history = store.get(KEY.history, []);
let roster = store.get(KEY.roster, []); // [{ id, name, hidden? }]
let season = store.get(KEY.season, {}); // { [gameId]: { id, date, teams, myTeam, score, events } }

function loadGame() {
  const saved = store.get(KEY.game, null);
  if (saved && saved.v >= 2) return G.normalize(saved);
  const old = store.get(KEY.v1, null); // partido guardado por la primera versión
  if (old) {
    store.del(KEY.v1);
    if (old.timer) clock = { running: !!old.timer.running, start: old.timer.startEpoch, elapsed: old.timer.elapsedMs || 0 };
    return G.migrateV1(old);
  }
  return G.newGame();
}

function persist() {
  // El partido en curso siempre está dentro de la temporada, así las estadísticas están al día.
  if (state.events.length) {
    season[state.id] = {
      id: state.id, date: state.date, teams: state.teams, myTeam: state.myTeam,
      score: { visit: G.total(state, "visit"), home: G.total(state, "home") },
      events: state.events,
    };
  } else delete season[state.id];
  store.set(KEY.game, state);
  store.set(KEY.history, history);
  store.set(KEY.clock, clock);
  store.set(KEY.season, season);
}
const saveRoster = () => store.set(KEY.roster, roster);

// ===== Atajos de DOM =====
const $ = (id) => document.getElementById(id);
const h = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

// ===== Jugadores =====
const playerName = (id) => (id ? roster.find((p) => p.id === id)?.name ?? "Jugador" : "Sin nombre");

function addPlayer(name) {
  const clean = name.trim().slice(0, 18);
  if (!clean) return null;
  const existing = roster.find((p) => p.name.toLowerCase() === clean.toLowerCase());
  if (existing) {
    existing.hidden = false;
    saveRoster();
    return existing.id;
  }
  const id = "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  roster.push({ id, name: clean });
  saveRoster();
  return id;
}

// ===== Acciones con deshacer =====
const MESSAGES = {
  walk: "Base por bolas",
  walkRun: "Base por bolas · carrera",
  hbp: "Golpeado · a 1ª",
  strikeout: "¡Ponchado!",
  homerun: "¡Jonrón!",
  error: "Error · llega a 1ª",
  steal: "¡Base robada!",
  caught: "Out robando",
  run: "¡Carrera!",
};

function commit(fn) {
  const before = JSON.stringify(state);
  const prev = { final: state.final, half: state.half + state.inning, runs: G.total(state, "visit") + G.total(state, "home") };
  const result = fn(state);
  if (JSON.stringify(state) === before) return; // no cambió nada
  history.push(before);
  if (history.length > MAX_HISTORY) history.shift();

  const scored = G.total(state, "visit") + G.total(state, "home") > prev.runs;
  if (!prev.final && state.final) {
    stopClock();
    toast("Final del partido");
  } else if (result && state.half + state.inning !== prev.half) {
    toast(`3 outs · ${halfLabel()}`);
  } else if (MESSAGES[result]) {
    toast(MESSAGES[result]);
  } else if (scored) {
    toast(MESSAGES.run);
  }
  render();
}

function undo() {
  if (!history.length) return;
  state = G.normalize(JSON.parse(history.pop()));
  batterPromptKey = promptKey(); // no volver a preguntar al deshacer
  toast("Deshecho");
  render();
}

// ===== Render =====
const halfLabel = () => `${state.half === "top" ? "Alta" : "Baja"} ${state.inning}`;
const abbr = (name) => name.trim().slice(0, 3).toUpperCase() || "—";

function render() {
  const s = state;
  const bat = G.batting(s);
  const runs = { visit: G.total(s, "visit"), home: G.total(s, "home") };

  for (const [t, suffix] of [["visit", "Visit"], ["home", "Home"]]) {
    $("name" + suffix).textContent = s.teams[t] + (s.myTeam === t ? " ★" : "");
    $("score" + suffix).textContent = runs[t];
    $("row" + suffix).classList.toggle("batting", !s.final && bat === t);
    $("lsName" + suffix).textContent = abbr(s.teams[t]);
  }
  for (const [t, k] of [["visit", "V"], ["home", "H"]]) {
    $("r" + k).textContent = runs[t];
    $("h" + k).textContent = s.hits[t];
    $("e" + k).textContent = s.errors[t];
  }
  renderLinescore();

  // Diamante y cuenta
  document.querySelectorAll(".base").forEach((b) => {
    const on = !!s.bases[Number(b.dataset.base)];
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on);
  });
  document.querySelectorAll(".countRow").forEach((row) => {
    const n = s[row.dataset.kind];
    row.querySelectorAll(".dot").forEach((d) => d.classList.toggle("on", Number(d.dataset.n) <= n));
  });
  $("halfArrow").textContent = s.half === "top" ? "▲" : "▼";
  $("inningNum").textContent = s.inning;
  $("inningSheetVal").textContent = halfLabel();
  $("prevHalfBtn").disabled = s.inning === 1 && s.half === "top";

  // Al bate (solo mi equipo)
  const atBat = $("atBatBtn");
  atBat.hidden = !G.mine(s) || s.final;
  if (!atBat.hidden) {
    const p = s.pa?.p;
    $("atBatName").textContent = p ? playerName(p) : "Elegir bateador";
    $("atBatName").classList.toggle("empty", !p);
    $("atBatPitches").textContent = s.pa?.pitches ? `${s.pa.pitches} lanz.` : "";
  }

  // Final
  $("finalOverlay").hidden = !s.final;
  $("pad").classList.toggle("locked", s.final);
  if (s.final) {
    const v = runs.visit, hm = runs.home;
    $("finalScore").textContent = v === hm ? `Empate ${v}–${hm}`
      : v > hm ? `Ganó ${s.teams.visit} ${v}–${hm}` : `Ganó ${s.teams.home} ${hm}–${v}`;
  }

  $("undoBtn").disabled = history.length === 0;
  renderClock();
  persist();
  maybeAskBatter();
}

function renderLinescore() {
  const s = state;
  const box = $("lsInnings");
  const n = G.columns(s);
  const cells = [];
  for (let i = 0; i < n; i++) {
    const current = !s.final && i === s.inning - 1;
    cells.push(h("div", { className: "lsHead" + (current ? " curr" : ""), textContent: i + 1 }));
    for (const t of ["visit", "home"]) {
      const now = current && t === G.batting(s);
      cells.push(h("div", { className: "lsCell" + (now ? " now" : ""), textContent: G.cellText(s, t, i) }));
    }
  }
  box.replaceChildren(...cells);
  const colW = box.scrollWidth / n;
  box.scrollLeft = Math.max(0, colW * (s.inning + 1) - box.clientWidth);
}

// ===== Reloj =====
let clockTimer = null;
const clockMs = () => clock.elapsed + (clock.running && clock.start ? Date.now() - clock.start : 0);

function renderClock() {
  const t = Math.floor(clockMs() / 1000);
  const p = (x) => String(x).padStart(2, "0");
  const hh = Math.floor(t / 3600), mm = Math.floor((t % 3600) / 60), ss = t % 60;
  $("clockText").textContent = hh ? `${hh}:${p(mm)}:${p(ss)}` : `${p(mm)}:${p(ss)}`;
  $("clockBtn").classList.toggle("running", clock.running);
  $("clockBtn").setAttribute("aria-label", clock.running ? "Pausar cronómetro" : "Iniciar cronómetro");
}
function tick() {
  clearInterval(clockTimer);
  clockTimer = clock.running ? setInterval(renderClock, 500) : null;
}
function startClock() { clock = { ...clock, running: true, start: Date.now() }; tick(); }
function stopClock() { if (clock.running) clock = { running: false, start: null, elapsed: clockMs() }; tick(); }
function resetClock() { clock = { running: false, start: null, elapsed: 0 }; tick(); }

// ===== Aviso corto =====
let toastTimer = null;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 1400);
}

// ===== Vibración =====
// Android: navigator.vibrate. iOS (Safari 17.4+): tocar un <input switch> da un "tick".
let hapticLabel = null;
function haptic() {
  try { if (navigator.vibrate) { navigator.vibrate(12); return; } } catch {}
  try {
    if (!hapticLabel) {
      const input = h("input", { type: "checkbox", tabIndex: -1 });
      input.setAttribute("switch", "");
      hapticLabel = h("label", {}, input);
      hapticLabel.style.cssText = "position:fixed;left:-999px;top:0;opacity:0";
      hapticLabel.setAttribute("aria-hidden", "true");
      document.body.append(hapticLabel);
    }
    hapticLabel.click();
  } catch {}
}
document.addEventListener("click", (e) => { if (e.target.closest("button:not(:disabled)")) haptic(); }, true);

// ===== Hojas inferiores =====
let openSheet = null;
const onClose = {}; // id de hoja → función al cerrarla

function showSheet(id) {
  if (openSheet) closeSheet();
  openSheet = $(id);
  openSheet.hidden = false;
  $("scrim").hidden = false;
}
function closeSheet() {
  if (!openSheet) return;
  const id = openSheet.id;
  openSheet.hidden = true;
  $("scrim").hidden = true;
  openSheet = null;
  onClose[id]?.();
}
$("scrim").addEventListener("click", closeSheet);
document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", closeSheet));
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

// ===== Botonera =====
const ACTIONS = {
  ball: G.ball,
  strike: G.strike,
  foul: G.foul,
  out: G.batterOut,
  error: G.fieldError,
  hbp: G.hitByPitch,
  hit1: (s) => G.hit(s, 1),
  hit2: (s) => G.hit(s, 2),
  hit3: (s) => G.hit(s, 3),
  hit4: (s) => G.hit(s, 4),
};
$("pad").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (b) commit(ACTIONS[b.dataset.act]);
});
$("undoBtn").addEventListener("click", undo);

// Tocar los puntos fija la cuenta (tocar el último encendido lo apaga)
document.querySelectorAll(".countRow").forEach((row) => {
  row.addEventListener("click", (e) => {
    const d = e.target.closest(".dot");
    if (!d) return;
    const kind = row.dataset.kind, n = Number(d.dataset.n);
    commit((s) => G.setCount(s, kind, s[kind] === n ? n - 1 : n));
  });
});

// ===== Bases =====
const BASE_NAMES = ["1ª", "2ª", "3ª"];
let activeBase = null;

document.querySelectorAll(".base").forEach((b) => {
  b.addEventListener("click", () => {
    if (state.final) return;
    const i = Number(b.dataset.base);
    const runner = state.bases[i];
    if (!runner) return commit((s) => G.placeRunner(s, i));
    activeBase = i;
    const who = runner.p ? ` · ${playerName(runner.p)}` : "";
    $("baseSheetTitle").textContent = `Corredor en ${BASE_NAMES[i]}${who}`;
    const next = i === 2 ? "home" : BASE_NAMES[i + 1];
    $("advBtn").textContent = `Avanza a ${next}`;
    $("stealBtn").textContent = `Roba ${next}`;
    $("advBtn").disabled = $("stealBtn").disabled = !G.canAdvance(state, i);
    showSheet("baseSheet");
  });
});
const RUNNER_ACTIONS = {
  steal: G.stealBase,
  caught: G.caughtStealing,
  advance: G.advanceRunner,
  score: G.runnerScores,
  out: G.runnerOut,
  remove: G.removeRunner,
};
$("baseSheet").addEventListener("click", (e) => {
  const b = e.target.closest("[data-runner]");
  if (!b || activeBase == null) return;
  const i = activeBase;
  closeSheet();
  commit((s) => RUNNER_ACTIONS[b.dataset.runner](s, i));
});

// ===== Entrada y correcciones =====
$("inningBtn").addEventListener("click", () => { if (!state.final) showSheet("inningSheet"); });
$("prevHalfBtn").addEventListener("click", () => commit(G.prevHalf));
$("nextHalfBtn").addEventListener("click", () => commit(G.nextHalf));
$("runPlusBtn").addEventListener("click", () => commit((s) => G.addRuns(s, 1)));
$("runMinusBtn").addEventListener("click", () => commit((s) => G.addRuns(s, -1)));

// ===== Final =====
$("resumeBtn").addEventListener("click", () => commit(G.resume));
$("finalNewBtn").addEventListener("click", () => showSheet("confirmSheet"));

// ===== Elegir bateador =====
// Se pregunta una sola vez por turno: si se cierra con "Después", no insiste.
const promptKey = () => `${state.id}:${state.events.length}:${state.inning}${state.half}`;
let batterPromptKey = null;

function maybeAskBatter() {
  if (openSheet || state.final || !G.mine(state) || state.pa?.p) return;
  if (state.pa?.pitches) return; // turno ya empezado sin nombre
  if (batterPromptKey === promptKey()) return;
  batterPromptKey = promptKey();
  openBatterSheet();
}

function openBatterSheet() {
  const order = G.battingOrder(state);
  const current = state.pa?.p;
  const suggested = G.suggestedBatter(state);
  const pick = (id) => () => { closeSheet(); commit((s) => G.setBatter(s, id)); };

  const sb = $("suggestBtn");
  sb.hidden = !suggested || suggested === current;
  if (!sb.hidden) {
    sb.textContent = `▶ ${playerName(suggested)}`;
    sb.onclick = pick(suggested);
  }

  const chip = (id, num) => {
    const b = h("button", { className: "chip" + (id === current ? " on" : "") });
    if (num) b.append(h("span", { className: "num", textContent: num }));
    b.append(playerName(id));
    b.onclick = pick(id);
    return b;
  };
  $("orderChips").replaceChildren(...order.map((id, i) => chip(id, i + 1)));
  const others = roster.filter((p) => !p.hidden && !order.includes(p.id));
  $("otherChips").replaceChildren(...others.map((p) => chip(p.id)));
  $("otherLabel").hidden = !others.length || !order.length;

  $("newPlayerInput").value = "";
  showSheet("batterSheet");
}

$("addPlayerForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const id = addPlayer($("newPlayerInput").value);
  if (!id) return $("newPlayerInput").focus();
  $("newPlayerInput").blur();
  closeSheet();
  commit((s) => G.setBatter(s, id));
});
$("noNameBtn").addEventListener("click", closeSheet);
$("atBatBtn").addEventListener("click", openBatterSheet);

// ===== Estadísticas =====
let statsView = "game";

function statsGames() {
  return statsView === "game" ? [{ id: state.id, events: state.events }] : Object.values(season);
}

function renderStats() {
  document.querySelectorAll("#statsSeg button").forEach((b) => b.classList.toggle("on", b.dataset.view === statsView));
  const games = statsGames();
  const { rows, team } = computeStats(games);
  const named = rows.filter((r) => r.p);
  const unknown = rows.find((r) => !r.p);

  // Orden: en el partido, el orden al bate; en la temporada, más turnos primero.
  if (statsView === "game") {
    const order = G.battingOrder(state);
    named.sort((a, b) => order.indexOf(a.p) - order.indexOf(b.p));
  } else named.sort((a, b) => b.PA - a.PA || playerName(a.p).localeCompare(playerName(b.p)));

  const myName = state.myTeam ? state.teams[state.myTeam] : "Mi equipo";
  $("statsSub").textContent = statsView === "game"
    ? `${myName} vs ${G.opponent(state) || "rival"} · ${team.PA} turnos`
    : `${games.length} ${games.length === 1 ? "partido" : "partidos"} · ${team.PA} turnos`;

  const cols = statsView === "season" ? [["G", "PJ", "Partidos jugados"], ...COLUMNS] : COLUMNS;
  const hl = new Set(["H", "AVG", "OBP"]);
  const head = h("tr", {}, h("th", { textContent: "Jugador" }), ...cols.map(([, label]) => h("th", { textContent: label })));
  const line = (r, nameCell, cls = "") =>
    h("tr", { className: cls }, h("td", {}, nameCell),
      ...cols.map(([k]) => h("td", { className: hl.has(k) ? "hl" : "", textContent: formatValue(k, r[k]) })));
  const body = named.map((r) => {
    const btn = h("button", { textContent: playerName(r.p) });
    btn.onclick = () => openPlayerSheet(r.p);
    return line(r, btn);
  });
  if (unknown) body.push(line(unknown, "Sin nombre"));
  if (rows.length) body.push(line(team, "Total", "total"));
  $("statsTable").replaceChildren(h("thead", {}, head), h("tbody", {}, ...body));
  $("statsTable").hidden = !rows.length;
  $("statsEmpty").hidden = !!rows.length;
  $("statsEmpty").textContent = state.myTeam
    ? "Todavía no hay turnos terminados."
    : 'Elegí "Mi equipo" en el menú ☰ y anotá quién batea.';
  $("shareBtn").disabled = !named.length;

  $("legend").replaceChildren(...cols.flatMap(([, label, desc]) => [h("dt", { textContent: label }), h("dd", { textContent: desc })]));

  // Lista de partidos (temporada)
  $("gamesBox").hidden = statsView !== "season" || !games.length;
  if (statsView === "season") {
    const list = Object.values(season).sort((a, b) => b.date.localeCompare(a.date));
    $("gamesList").replaceChildren(...list.map((g) => {
      const me = g.myTeam || "visit", them = me === "visit" ? "home" : "visit";
      const label = `${g.date.split("-").reverse().slice(0, 2).join("/")} · vs ${g.teams[them]} ${g.score[me]}–${g.score[them]}`;
      const li = h("li", {}, h("span", { textContent: label }));
      if (g.id === state.id) li.append(h("small", { textContent: "en curso" }));
      else {
        const del = h("button", { className: "del", textContent: "Borrar" });
        del.onclick = () => {
          if (del.dataset.armed) { delete season[g.id]; persist(); renderStats(); }
          else { del.dataset.armed = "1"; del.textContent = "¿Seguro?"; }
        };
        li.append(del);
      }
      return li;
    }));
  }
}

function shareText() {
  const { rows } = computeStats(statsGames());
  const me = state.myTeam || "visit", them = me === "visit" ? "home" : "visit";
  const title = statsView === "game"
    ? `${state.teams[me]} ${G.total(state, me)} – ${G.total(state, them)} ${state.teams[them]}`
    : `${state.teams[me]} · temporada (${Object.keys(season).length} partidos)`;
  const lines = rows.filter((r) => r.p).sort((a, b) => b.PA - a.PA).map((r) => summaryLine(r, playerName(r.p)));
  return `⚾ ${title}\n\n${lines.join("\n")}`;
}

$("statsBtn").addEventListener("click", () => { renderStats(); showSheet("statsSheet"); });
$("statsSeg").addEventListener("click", (e) => {
  const b = e.target.closest("[data-view]");
  if (b) { statsView = b.dataset.view; renderStats(); }
});
$("legendBtn").addEventListener("click", () => { $("legend").hidden = !$("legend").hidden; });
$("shareBtn").addEventListener("click", async () => {
  const text = shareText();
  try {
    if (navigator.share) return await navigator.share({ text });
  } catch (err) {
    if (err?.name === "AbortError") return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast("Resumen copiado");
  } catch {
    $("shareText").value = text;
    showSheet("shareSheet");
  }
});
onClose.shareSheet = () => showSheet("statsSheet");

// Corregir o quitar un jugador
let editingPlayer = null;
function openPlayerSheet(id) {
  editingPlayer = id;
  $("playerNameInput").value = playerName(id);
  showSheet("playerSheet");
}
onClose.playerSheet = () => { renderStats(); showSheet("statsSheet"); };
$("savePlayerBtn").addEventListener("click", () => {
  const p = roster.find((x) => x.id === editingPlayer);
  const name = $("playerNameInput").value.trim().slice(0, 18);
  if (p && name) { p.name = name; saveRoster(); render(); }
  closeSheet();
});
$("hidePlayerBtn").addEventListener("click", () => {
  const p = roster.find((x) => x.id === editingPlayer);
  if (p) { p.hidden = true; saveRoster(); toast(`${p.name} quitado de la lista`); }
  closeSheet();
});

// ===== Menú =====
function segmented(box, options, current, onPick) {
  box.replaceChildren(...options.map(([value, label]) => {
    const b = h("button", { textContent: label, className: value === current ? "on" : "" });
    b.onclick = () => { onPick(value); segmented(box, options, value, onPick); };
    return b;
  }));
}
function buildMenu() {
  $("visitInput").value = state.teams.visit;
  $("homeInput").value = state.teams.home;
  segmented($("inningsSeg"), G.INNING_OPTIONS.map((n) => [n, String(n)]), state.innings,
    (n) => commit((s) => { s.innings = n; }));
  buildMySeg();
}
function buildMySeg() {
  segmented($("mySeg"), [[null, "Ninguno"], ["visit", state.teams.visit], ["home", state.teams.home]], state.myTeam,
    (t) => commit((s) => { s.myTeam = t; s.pa = null; }));
}
function commitTeamNames() {
  const v = $("visitInput").value.trim() || "Visita";
  const hm = $("homeInput").value.trim() || "Local";
  if (v !== state.teams.visit || hm !== state.teams.home) commit((s) => { s.teams = { visit: v, home: hm }; });
}
onClose.menuSheet = commitTeamNames;

$("menuBtn").addEventListener("click", () => { buildMenu(); showSheet("menuSheet"); });
$("visitInput").addEventListener("keydown", (e) => { if (e.key === "Enter") $("homeInput").focus(); });
$("homeInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { $("homeInput").blur(); closeSheet(); } });
// Al escribir los nombres, que el selector de "Mi equipo" los muestre al toque
for (const id of ["visitInput", "homeInput"]) {
  $(id).addEventListener("input", () => {
    const [v, hm] = [$("visitInput").value || "Visita", $("homeInput").value || "Local"];
    const btns = $("mySeg").querySelectorAll("button");
    btns[1].textContent = v;
    btns[2].textContent = hm;
  });
}
$("resetClockBtn").addEventListener("click", () => { resetClock(); closeSheet(); render(); toast("Reloj en cero"); });
$("newGameBtn").addEventListener("click", () => showSheet("confirmSheet"));
$("confirmNo").addEventListener("click", closeSheet);
$("confirmYes").addEventListener("click", () => {
  closeSheet();
  // Va al historial: si fue sin querer, "Deshacer" recupera el partido anterior.
  commit((s) => { Object.assign(s, G.newGame(s)); });
  resetClock();
  toast("Partido nuevo");
  render();
});

// ===== Reloj y tema =====
$("clockBtn").addEventListener("click", () => {
  if (clock.running) stopClock(); else startClock();
  render();
});

function applyTheme(t) {
  if (t === "sun") document.documentElement.dataset.theme = "sun";
  else delete document.documentElement.dataset.theme;
  $("themeColor").content = t === "sun" ? "#efe9dc" : "#0b1020";
}
$("themeBtn").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "sun" ? "night" : "sun";
  try { localStorage.setItem(KEY.theme, next); } catch {} // texto plano: lo lee también index.html
  applyTheme(next);
  toast(next === "sun" ? "Modo sol" : "Modo noche");
});

// ===== Inicio =====
try { applyTheme(localStorage.getItem(KEY.theme)); } catch { applyTheme("night"); }
tick();
render();
document.addEventListener("visibilitychange", () => { if (!document.hidden) renderClock(); });

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
