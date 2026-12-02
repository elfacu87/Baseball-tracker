// Reglas del partido. Funciones puras sobre un objeto de estado: no tocan el DOM,
// así se pueden probar sin navegador. Cada acción modifica `s` en el lugar y
// devuelve, si corresponde, un texto corto de lo que pasó (para avisar en pantalla).
//
// Bases: null (vacía) o { p } con el id del jugador que corre (null si no se sabe).
// Si batea "mi equipo" (s.myTeam), se arma un turno en s.pa y cada jugada queda
// en s.events, que es de donde salen las estadísticas (ver stats.js).

export const INNING_OPTIONS = [5, 6, 7, 9];

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function localDate() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function newGame(prev) {
  return {
    v: 3,
    id: newId(),
    date: localDate(),
    innings: prev?.innings ?? 9,
    teams: prev?.teams ? { ...prev.teams } : { visit: "Visita", home: "Local" },
    myTeam: prev?.myTeam ?? null, // "visit" | "home" | null
    inning: 1,
    half: "top", // "top" = alta (batea visita), "bot" = baja (batea local)
    outs: 0,
    balls: 0,
    strikes: 0,
    bases: [null, null, null], // 1ª, 2ª, 3ª
    runs: { visit: [], home: [] }, // carreras por entrada; undefined = no jugada aún
    hits: { visit: 0, home: 0 },
    errors: { visit: 0, home: 0 },
    final: false,
    endedEarly: false, // terminado a mano (por tiempo), antes de las entradas pactadas
    pa: null, // turno en curso de mi equipo: { p, pitches }
    leadoff: null, // bateador que quedó a mitad de turno por el 3er out
    events: [],
  };
}

// Acepta estados guardados por versiones anteriores de la app.
export function normalize(s) {
  const n = { ...newGame(s), ...s, v: 3 };
  n.bases = (s.bases || []).slice(0, 3).map((b) => (b ? (typeof b === "object" ? b : { p: null }) : null));
  while (n.bases.length < 3) n.bases.push(null);
  n.events = Array.isArray(s.events) ? s.events : [];
  return n;
}

export const batting = (s) => (s.half === "top" ? "visit" : "home");
export const fielding = (s) => (s.half === "top" ? "home" : "visit");
export const total = (s, team) => s.runs[team].reduce((a, b) => a + (b || 0), 0);
export const columns = (s) => Math.max(s.innings, s.inning);
export const mine = (s) => !!s.myTeam && batting(s) === s.myTeam;
export const opponent = (s) => (s.myTeam ? s.teams[s.myTeam === "visit" ? "home" : "visit"] : "");

function log(s, ev) {
  if (mine(s)) s.events.push({ ...ev, inn: s.inning });
}

function resetCount(s) {
  s.balls = 0;
  s.strikes = 0;
}

// ---- Turno al bate (solo mi equipo) ----

function ensurePA(s) {
  if (!s.pa) s.pa = { p: null, pitches: 0 };
  return s.pa;
}

export function setBatter(s, playerId) {
  if (s.final || !mine(s)) return;
  ensurePA(s).p = playerId;
  s.leadoff = null;
}

function pitch(s) {
  if (mine(s)) ensurePA(s).pitches += 1;
}

function endPA(s, res, rbi = 0) {
  if (mine(s)) {
    const pa = ensurePA(s);
    s.events.push({ t: "PA", p: pa.p, inn: s.inning, res, pitches: pa.pitches, rbi });
    s.leadoff = null;
  }
  s.pa = null;
  resetCount(s);
}

// Si la media entrada termina con un turno a medias (out robando, por ejemplo),
// ese bateador abre la próxima entrada de su equipo.
function dropPA(s) {
  if (s.pa && mine(s)) s.leadoff = s.pa.p;
  s.pa = null;
}

// ---- Carreras y fin de media entrada ----

export function addRuns(s, n = 1) {
  if (s.final || n === 0) return;
  const t = batting(s);
  const i = s.inning - 1;
  s.runs[t][i] = Math.max(0, (s.runs[t][i] || 0) + n);
  // Walk-off: el local pasa adelante en la baja de la última entrada (o extras).
  if (s.half === "bot" && s.inning >= s.innings && total(s, "home") > total(s, "visit")) {
    s.final = true;
  }
}

// Anota uno o más corredores. Las carreras se suman juntas, así un jonrón
// con bases llenas en un walk-off cuenta todas.
function score(s, runners) {
  for (const r of runners) log(s, { t: "R", p: r?.p ?? null });
  addRuns(s, runners.length);
  return runners.length;
}

// Marca con 0 la media entrada que se cierra, para que el tablero muestre "0" y no vacío.
function closeHalfCell(s) {
  const t = batting(s);
  if (s.runs[t][s.inning - 1] == null) s.runs[t][s.inning - 1] = 0;
}

function clearHalf(s) {
  closeHalfCell(s);
  dropPA(s);
  s.outs = 0;
  s.bases = [null, null, null];
  resetCount(s);
}

function endHalf(s) {
  clearHalf(s);
  const last = s.inning >= s.innings;
  if (s.half === "top") {
    // Si el local ya va ganando, no necesita batear la baja.
    if (last && total(s, "home") > total(s, "visit")) s.final = true;
    else s.half = "bot";
  } else if (last && total(s, "home") !== total(s, "visit")) {
    s.final = true;
  } else {
    s.inning += 1;
    s.half = "top";
  }
}

function recordOut(s) {
  s.outs += 1;
  if (s.outs >= 3) endHalf(s);
}

// El bateador llega a 1ª y solo avanzan los corredores forzados. Devuelve carreras.
function batterToFirstForced(s) {
  const b = s.bases;
  const batter = { p: s.pa?.p ?? null };
  let scored = 0;
  if (b[0]) {
    if (b[1]) {
      if (b[2]) scored = score(s, [b[2]]);
      b[2] = b[1];
    }
    b[1] = b[0];
  }
  b[0] = batter;
  return scored;
}

// ---- Jugadas del bateador ----

export function ball(s) {
  if (s.final) return null;
  pitch(s);
  s.balls += 1;
  if (s.balls < 4) return null;
  const rbi = batterToFirstForced(s);
  endPA(s, "BB", rbi);
  return rbi ? "walkRun" : "walk";
}

export function hitByPitch(s) {
  if (s.final) return null;
  pitch(s);
  const rbi = batterToFirstForced(s);
  endPA(s, "HBP", rbi);
  return "hbp";
}

export function strike(s) {
  if (s.final) return null;
  pitch(s);
  s.strikes += 1;
  if (s.strikes < 3) return null;
  endPA(s, "K");
  recordOut(s);
  return "strikeout";
}

export function foul(s) {
  if (s.final) return null;
  pitch(s);
  if (s.strikes < 2) s.strikes += 1;
  return null;
}

export function batterOut(s) {
  if (s.final) return null;
  pitch(s);
  endPA(s, "OUT");
  recordOut(s);
  return "out";
}

// n = bases del hit: 1 sencillo, 2 doble, 3 triple, 4 jonrón.
// Los corredores avanzan la misma cantidad de bases que el bateador
// (aproximación estándar; después se corrige tocando las bases).
export function hit(s, n) {
  if (s.final) return null;
  pitch(s);
  s.hits[batting(s)] += 1;
  const batter = { p: s.pa?.p ?? null };
  const nb = [null, null, null];
  const scoring = [];
  for (let i = 2; i >= 0; i--) {
    const r = s.bases[i];
    if (!r) continue;
    if (i + n >= 3) scoring.push(r);
    else nb[i + n] = r;
  }
  if (n >= 4) scoring.push(batter);
  else nb[n - 1] = batter;
  s.bases = nb;
  score(s, scoring);
  endPA(s, ["1B", "2B", "3B", "HR"][n - 1], scoring.length);
  return n >= 4 ? "homerun" : "hit";
}

export function fieldError(s) {
  if (s.final) return null;
  pitch(s);
  s.errors[fielding(s)] += 1;
  batterToFirstForced(s); // las carreras por error no son impulsadas
  endPA(s, "E");
  return "error";
}

// ---- Corredores (tocando una base) ----

export function placeRunner(s, i) {
  if (s.final || s.bases[i]) return;
  s.bases[i] = { p: null };
}

export function removeRunner(s, i) {
  if (s.final) return;
  s.bases[i] = null;
}

export function canAdvance(s, i) {
  return !!s.bases[i] && (i === 2 || !s.bases[i + 1]);
}

function moveUp(s, i) {
  const r = s.bases[i];
  s.bases[i] = null;
  if (i === 2) {
    score(s, [r]);
    return "run";
  }
  s.bases[i + 1] = r;
  return null;
}

// Mover a mano a cualquier base libre (adelante o atrás); 3 = home (anota).
// No cuenta como robo: para eso está stealBase.
export const HOME = 3;
export function canMoveTo(s, from, to) {
  return !s.final && !!s.bases[from] && from !== to && (to === HOME || !s.bases[to]);
}
export function moveRunner(s, from, to) {
  if (!canMoveTo(s, from, to)) return null;
  const r = s.bases[from];
  s.bases[from] = null;
  if (to === HOME) {
    score(s, [r]);
    return "run";
  }
  s.bases[to] = r;
  return null;
}

// Avanza sin robo: wild pitch, passed ball, error en tiro, etc.
export function advanceRunner(s, i) {
  if (s.final || !canAdvance(s, i)) return null;
  return moveUp(s, i);
}

export function stealBase(s, i) {
  if (s.final || !canAdvance(s, i)) return null;
  log(s, { t: "SB", p: s.bases[i].p });
  return moveUp(s, i) || "steal";
}

export function caughtStealing(s, i) {
  if (s.final || !s.bases[i]) return null;
  log(s, { t: "CS", p: s.bases[i].p });
  s.bases[i] = null;
  recordOut(s);
  return "caught";
}

export function runnerOut(s, i) {
  if (s.final || !s.bases[i]) return null;
  log(s, { t: "OB", p: s.bases[i].p });
  s.bases[i] = null;
  recordOut(s);
  return "runnerOut";
}

export function runnerScores(s, i) {
  if (s.final || !s.bases[i]) return null;
  const r = s.bases[i];
  s.bases[i] = null;
  score(s, [r]);
  return "run";
}

// ---- Ajustes manuales ----

export function setCount(s, kind, n) {
  if (s.final) return;
  const max = { balls: 3, strikes: 2, outs: 2 }[kind];
  s[kind] = Math.max(0, Math.min(max, n));
}

export function nextHalf(s) {
  if (s.final) return;
  clearHalf(s);
  if (s.half === "top") s.half = "bot";
  else {
    s.inning += 1;
    s.half = "top";
  }
}

export function prevHalf(s) {
  if (s.final || (s.inning === 1 && s.half === "top")) return;
  dropPA(s);
  s.outs = 0;
  s.bases = [null, null, null];
  resetCount(s);
  if (s.half === "bot") s.half = "top";
  else {
    s.inning -= 1;
    s.half = "bot";
  }
}

// Terminar antes de tiempo (en ligas de chicos muchas veces se corta por hora).
// Queda como está: la media entrada en curso cuenta con lo que se anotó.
export function endGame(s) {
  if (s.final) return null;
  closeHalfCell(s);
  dropPA(s);
  s.bases = [null, null, null];
  resetCount(s);
  s.final = true;
  s.endedEarly = true;
  return "ended";
}

export function resume(s) {
  s.final = false;
  s.endedEarly = false;
}

// ---- Orden al bate ----

// Jugadores de mi equipo en el orden en que batearon por primera vez en este partido.
export function battingOrder(s) {
  const order = [];
  for (const e of s.events) if (e.t === "PA" && e.p && !order.includes(e.p)) order.push(e.p);
  return order;
}

// Quién debería batear ahora, si se puede deducir.
export function suggestedBatter(s) {
  if (s.leadoff) return s.leadoff;
  const pas = s.events.filter((e) => e.t === "PA" && e.p);
  if (!pas.length) return null;
  const order = battingOrder(s);
  const last = pas[pas.length - 1].p;
  const idx = order.indexOf(last);
  if (idx + 1 < order.length) return order[idx + 1];
  // Se vuelve al primero solo si ya se vio la vuelta completa del orden.
  const wrapped = pas.some((e, i) => i > 0 && order.indexOf(e.p) < order.indexOf(pas[i - 1].p));
  return wrapped ? order[0] : null;
}

// ---- Tablero ----

export function cellText(s, team, inningIdx) {
  const v = s.runs[team][inningIdx];
  const isCurrent = inningIdx === s.inning - 1 && batting(s) === team && !s.final;
  if (isCurrent) return String(v || 0);
  if (v != null) return String(v);
  // El local no bateó la baja final porque ya ganaba.
  if (s.final && !s.endedEarly && team === "home" && inningIdx === s.inning - 1 && s.half === "top") return "X";
  return "";
}

// ---- Migración desde la versión vieja (un solo index.html) ----

export function migrateV1(old) {
  const s = newGame();
  if (!old || typeof old !== "object") return s;
  if (old.teams) {
    s.teams.visit = String(old.teams.visit || "Visita");
    s.teams.home = String(old.teams.home || "Local");
  }
  s.inning = Math.max(1, Number(old.inning) || 1);
  s.half = old.half === "bot" ? "bot" : "top";
  s.outs = Math.min(2, Number(old.outs) || 0);
  s.balls = Math.min(3, Number(old.balls) || 0);
  s.strikes = Math.min(2, Number(old.strikes) || 0);
  for (const t of ["visit", "home"]) {
    const arr = Array.isArray(old.runs?.[t]) ? old.runs[t] : [];
    arr.forEach((v, i) => {
      // en la v1 las entradas sin jugar también eran 0: solo copiamos las ya jugadas
      const played = i < s.inning - 1 || (i === s.inning - 1 && (t === "visit" || s.half === "bot"));
      if (played || v) s.runs[t][i] = Number(v) || 0;
    });
  }
  return s;
}
