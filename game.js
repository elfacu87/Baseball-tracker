// Reglas del partido. Funciones puras sobre un objeto de estado: no tocan el DOM,
// así se pueden probar sin navegador. Cada acción modifica `s` en el lugar.

export const INNING_OPTIONS = [5, 6, 7, 9];

export function newGame(prev) {
  return {
    v: 2,
    innings: prev?.innings ?? 9,
    teams: prev?.teams ? { ...prev.teams } : { visit: "Visita", home: "Local" },
    inning: 1,
    half: "top", // "top" = alta (batea visita), "bot" = baja (batea local)
    outs: 0,
    balls: 0,
    strikes: 0,
    bases: [false, false, false], // 1ª, 2ª, 3ª
    runs: { visit: [], home: [] }, // carreras por entrada; undefined = no jugada aún
    hits: { visit: 0, home: 0 },
    errors: { visit: 0, home: 0 },
    final: false,
  };
}

export const batting = (s) => (s.half === "top" ? "visit" : "home");
export const fielding = (s) => (s.half === "top" ? "home" : "visit");
export const total = (s, team) => s.runs[team].reduce((a, b) => a + (b || 0), 0);
export const columns = (s) => Math.max(s.innings, s.inning);

function resetCount(s) {
  s.balls = 0;
  s.strikes = 0;
}

// Marca con 0 la media entrada que se cierra, para que el tablero muestre "0" y no vacío.
function closeHalfCell(s) {
  const t = batting(s);
  if (s.runs[t][s.inning - 1] == null) s.runs[t][s.inning - 1] = 0;
}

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

function endHalf(s) {
  closeHalfCell(s);
  s.outs = 0;
  s.bases = [false, false, false];
  resetCount(s);
  const last = s.inning >= s.innings;
  if (s.half === "top") {
    // Si el local ya va ganando, no necesita batear la baja.
    if (last && total(s, "home") > total(s, "visit")) s.final = true;
    else s.half = "bot";
  } else {
    if (last && total(s, "home") !== total(s, "visit")) s.final = true;
    else {
      s.inning += 1;
      s.half = "top";
    }
  }
}

function recordOut(s) {
  s.outs += 1;
  if (s.outs >= 3) endHalf(s);
}

// El bateador llega a 1ª y solo avanzan los corredores forzados.
function batterToFirstForced(s) {
  const b = s.bases;
  if (b[0]) {
    if (b[1]) {
      if (b[2]) addRuns(s, 1);
      b[2] = true;
    }
    b[1] = true;
  }
  b[0] = true;
  resetCount(s);
}

// ---- Acciones del bateador ----

export function ball(s) {
  if (s.final) return null;
  s.balls += 1;
  if (s.balls >= 4) {
    batterToFirstForced(s);
    return "walk";
  }
  return null;
}

export function strike(s) {
  if (s.final) return null;
  s.strikes += 1;
  if (s.strikes >= 3) {
    resetCount(s);
    recordOut(s);
    return "strikeout";
  }
  return null;
}

export function foul(s) {
  if (s.final) return null;
  if (s.strikes < 2) s.strikes += 1;
  return null;
}

export function batterOut(s) {
  if (s.final) return null;
  resetCount(s);
  recordOut(s);
  return "out";
}

// n = bases del hit: 1 sencillo, 2 doble, 3 triple, 4 jonrón.
// Los corredores avanzan la misma cantidad de bases que el bateador
// (aproximación estándar; después se puede corregir tocando las bases).
export function hit(s, n) {
  if (s.final) return null;
  s.hits[batting(s)] += 1;
  const nb = [false, false, false];
  let scored = 0;
  for (let i = 2; i >= 0; i--) {
    if (!s.bases[i]) continue;
    const dest = i + n;
    if (dest >= 3) scored += 1;
    else nb[dest] = true;
  }
  if (n >= 4) scored += 1;
  else nb[n - 1] = true;
  s.bases = nb;
  resetCount(s);
  addRuns(s, scored);
  return n >= 4 ? "homerun" : "hit";
}

export function fieldError(s) {
  if (s.final) return null;
  s.errors[fielding(s)] += 1;
  batterToFirstForced(s);
  return "error";
}

// ---- Corredores (tocando una base) ----

export function toggleBase(s, i) {
  if (s.final) return;
  s.bases[i] = !s.bases[i];
}

export function canAdvance(s, i) {
  return i === 2 || !s.bases[i + 1];
}

export function advanceRunner(s, i) {
  if (s.final || !s.bases[i] || !canAdvance(s, i)) return null;
  s.bases[i] = false;
  if (i === 2) {
    addRuns(s, 1);
    return "run";
  }
  s.bases[i + 1] = true;
  return null;
}

export function runnerScores(s, i) {
  if (s.final || !s.bases[i]) return null;
  s.bases[i] = false;
  addRuns(s, 1);
  return "run";
}

export function runnerOut(s, i) {
  if (s.final || !s.bases[i]) return null;
  s.bases[i] = false;
  recordOut(s); // la cuenta del bateador sigue, salvo que sea el 3er out
  return "out";
}

// ---- Ajustes manuales ----

export function setCount(s, kind, n) {
  if (s.final) return;
  const max = { balls: 3, strikes: 2, outs: 2 }[kind];
  s[kind] = Math.max(0, Math.min(max, n));
}

export function nextHalf(s) {
  if (s.final) return;
  closeHalfCell(s);
  s.outs = 0;
  s.bases = [false, false, false];
  resetCount(s);
  if (s.half === "top") s.half = "bot";
  else {
    s.inning += 1;
    s.half = "top";
  }
}

export function prevHalf(s) {
  if (s.final) return;
  if (s.inning === 1 && s.half === "top") return;
  s.outs = 0;
  s.bases = [false, false, false];
  resetCount(s);
  if (s.half === "bot") s.half = "top";
  else {
    s.inning -= 1;
    s.half = "bot";
  }
}

export function resume(s) {
  s.final = false;
}

// Texto de una celda del tablero por entrada.
export function cellText(s, team, inningIdx) {
  const v = s.runs[team][inningIdx];
  const isCurrent = inningIdx === s.inning - 1 && batting(s) === team && !s.final;
  if (isCurrent) return String(v || 0);
  if (v != null) return String(v);
  // El local no bateó la baja final porque ya ganaba.
  if (s.final && team === "home" && inningIdx === s.inning - 1 && s.half === "top") return "X";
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
      const played = i < s.inning - 1 || (i === s.inning - 1 && (t === "visit" ? true : s.half === "bot"));
      if (played || v) s.runs[t][i] = Number(v) || 0;
    });
  }
  return s;
}
