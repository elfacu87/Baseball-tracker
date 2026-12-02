// Estadísticas por jugador a partir de los eventos de uno o más partidos.
// Sin DOM: se prueba con node (tests/stats.test.js).

export const COLUMNS = [
  // clave, encabezado, explicación (ordenadas por importancia: en el celu se ven las primeras)
  ["PA", "TP", "Turnos al plato"],
  ["AB", "VB", "Veces al bate (sin BB ni golpeado)"],
  ["H", "H", "Hits"],
  ["BB", "BB", "Base por bolas"],
  ["K", "K", "Ponches"],
  ["E", "E", "Llegó a base por error"],
  ["R", "CA", "Carreras anotadas"],
  ["RBI", "CI", "Carreras impulsadas"],
  ["SB", "BR", "Bases robadas"],
  ["CS", "AR", "Atrapado robando"],
  ["AVG", "PRO", "Promedio de bateo: H / VB"],
  ["OBP", "OBP", "Se embasó: (H + BB + GP) / TP"],
  ["ROB", "LB%", "Llegó a base contando errores: (H + BB + GP + E) / TP"],
  ["2B", "2B", "Dobles"],
  ["3B", "3B", "Triples"],
  ["HR", "HR", "Jonrones"],
  ["HBP", "GP", "Golpeado por lanzamiento"],
  ["PIT", "LZ", "Lanzamientos vistos"],
  ["PPA", "L/T", "Lanzamientos por turno"],
];

const COUNTING = ["PA", "AB", "H", "1B", "2B", "3B", "HR", "BB", "HBP", "K", "E", "OUT", "R", "RBI", "SB", "CS", "OB", "PIT"];

function emptyRow(p) {
  const r = { p, games: new Set() };
  for (const k of COUNTING) r[k] = 0;
  return r;
}

function finish(r) {
  r.G = r.games.size;
  delete r.games;
  r.AVG = r.AB ? r.H / r.AB : null;
  r.OBP = r.PA ? (r.H + r.BB + r.HBP) / r.PA : null;
  r.ROB = r.PA ? (r.H + r.BB + r.HBP + r.E) / r.PA : null;
  r.PPA = r.PA ? r.PIT / r.PA : null;
  return r;
}

// games: [{ id, events }] → { rows: [...por jugador], team: fila total }
export function computeStats(games) {
  const by = new Map();
  const team = emptyRow("__team");
  const row = (p) => {
    const k = p ?? "__unknown";
    if (!by.has(k)) by.set(k, emptyRow(p ?? null));
    return by.get(k);
  };
  for (const g of games) {
    for (const e of g.events || []) {
      for (const r of [row(e.p), team]) {
        r.games.add(g.id);
        if (e.t === "PA") {
          r.PA += 1;
          r.PIT += e.pitches || 0;
          r.RBI += e.rbi || 0;
          r[e.res] += 1; // 1B, 2B, 3B, HR, BB, HBP, K, E, OUT
          if (["1B", "2B", "3B", "HR"].includes(e.res)) r.H += 1;
          if (e.res !== "BB" && e.res !== "HBP") r.AB += 1;
        } else if (e.t in r) {
          r[e.t] += 1; // R, SB, CS, OB
        }
      }
    }
  }
  const rows = [...by.values()].map(finish);
  return { rows, team: finish(team) };
}

export function formatValue(key, v) {
  if (v == null) return "—";
  if (key === "AVG" || key === "OBP" || key === "ROB") {
    if (v >= 1) return "1.000";
    return "." + String(Math.round(v * 1000)).padStart(3, "0");
  }
  if (key === "PPA") return v.toFixed(1);
  return String(v);
}

// Resumen de una línea, para mandar por WhatsApp: "Mauro: 2-3, 2B, BB, 2 CA, 1 BR"
export function summaryLine(r, name) {
  const parts = [`${r.H}-${r.AB}`];
  const add = (n, label) => { if (n) parts.push(n > 1 ? `${n} ${label}` : label); };
  add(r["2B"], "2B");
  add(r["3B"], "3B");
  add(r.HR, "HR");
  add(r.BB, "BB");
  add(r.HBP, "GP");
  add(r.E, "E");
  add(r.K, "K");
  add(r.R, "CA");
  add(r.RBI, "CI");
  add(r.SB, "BR");
  add(r.CS, "AR");
  if (r.PIT) parts.push(`${r.PIT} lanz.`);
  return `${name}: ${parts.join(", ")}`;
}
