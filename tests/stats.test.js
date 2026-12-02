// Ejecutar con: npm test
import test from "node:test";
import assert from "node:assert/strict";
import * as G from "../game.js";
import { computeStats, formatValue, summaryLine } from "../stats.js";

// Partido donde Elite es visitante: arranca bateando.
function eliteGame() {
  const s = G.newGame();
  s.myTeam = "visit";
  s.teams.visit = "Elite";
  return s;
}
const walk = (s) => { for (let i = 0; i < 4; i++) G.ball(s); };
const statsOf = (s) => {
  const { rows, team } = computeStats([{ id: s.id, events: s.events }]);
  return { by: Object.fromEntries(rows.map((r) => [r.p, r])), team };
};

test("turnos: pitcheos, resultado y CI por jugador", () => {
  const s = eliteGame();
  G.setBatter(s, "mauro");
  G.ball(s); G.strike(s); G.foul(s); G.hit(s, 2); // 4 lanzamientos, doble
  G.setBatter(s, "juan");
  walk(s);
  G.setBatter(s, "pedro");
  G.hit(s, 1); // Mauro (en 2ª) avanza a 3ª, Juan a 2ª
  G.setBatter(s, "luis");
  G.hit(s, 4); // grand slam
  const { by, team } = statsOf(s);
  assert.equal(by.mauro.PIT, 4);
  assert.equal(by.mauro["2B"], 1);
  assert.equal(by.mauro.R, 1);
  assert.equal(by.juan.BB, 1);
  assert.equal(by.juan.AB, 0);
  assert.equal(by.luis.RBI, 4);
  assert.equal(by.luis.R, 1);
  assert.equal(team.R, 4);
  assert.equal(G.total(s, "visit"), 4);
});

test("ponche y out cuentan como VB; error cuenta VB pero no hit", () => {
  const s = eliteGame();
  G.setBatter(s, "a");
  G.strike(s); G.strike(s); G.strike(s);
  G.setBatter(s, "b");
  G.fieldError(s);
  const { by } = statsOf(s);
  assert.equal(by.a.K, 1);
  assert.equal(by.a.AB, 1);
  assert.equal(by.a.PIT, 3);
  assert.equal(by.b.E, 1);
  assert.equal(by.b.H, 0);
  assert.equal(formatValue("ROB", by.b.ROB), "1.000");
  assert.equal(formatValue("AVG", by.b.AVG), ".000");
});

test("robos: exitoso, de home y atrapado", () => {
  const s = eliteGame();
  G.setBatter(s, "mauro");
  walk(s);
  G.setBatter(s, "juan");
  G.stealBase(s, 0); // Mauro roba 2ª
  G.stealBase(s, 1); // roba 3ª
  G.stealBase(s, 2); // roba home
  assert.equal(G.total(s, "visit"), 1);
  walk(s); // Juan a 1ª
  G.setBatter(s, "pedro");
  G.caughtStealing(s, 0);
  const { by } = statsOf(s);
  assert.equal(by.mauro.SB, 3);
  assert.equal(by.mauro.R, 1);
  assert.equal(by.mauro.RBI, 0);
  assert.equal(by.juan.CS, 1);
  assert.equal(s.outs, 1);
});

test("el rival no genera estadísticas", () => {
  const s = eliteGame();
  for (let i = 0; i < 3; i++) G.batterOut(s); // Elite hace 3 outs (sin nombre)
  G.hit(s, 4); // el local batea
  const { team } = statsOf(s);
  assert.equal(team.PA, 3);
  assert.equal(team.HR, 0);
});

test("out robando como 3er out: el bateador abre la próxima entrada", () => {
  const s = eliteGame();
  G.batterOut(s); G.batterOut(s);
  G.setBatter(s, "x"); walk(s);
  G.setBatter(s, "y"); G.ball(s);
  G.caughtStealing(s, 0);
  assert.equal(s.half, "bot");
  assert.equal(s.leadoff, "y");
  for (let i = 0; i < 3; i++) G.batterOut(s); // el rival
  assert.equal(G.suggestedBatter(s), "y");
});

test("sugerencia de próximo bateador según el orden", () => {
  const s = eliteGame();
  for (const p of ["a", "b", "c"]) { G.setBatter(s, p); G.batterOut(s); }
  for (let i = 0; i < 3; i++) G.batterOut(s); // rival
  assert.equal(G.suggestedBatter(s), null, "todavía no se sabe si hay un 4to");
  G.setBatter(s, "a"); G.hit(s, 1);
  assert.equal(G.suggestedBatter(s), "b");
  G.setBatter(s, "b"); G.batterOut(s);
  G.setBatter(s, "c"); G.batterOut(s);
  assert.equal(G.suggestedBatter(s), "a", "ya dio la vuelta: vuelve al primero");
});

test("temporada suma varios partidos y el resumen se lee bien", () => {
  const g1 = eliteGame(); G.setBatter(g1, "m"); G.hit(g1, 1);
  const g2 = eliteGame(); G.setBatter(g2, "m"); walk(g2); G.setBatter(g2, "n"); G.stealBase(g2, 0);
  const { rows } = computeStats([g1, g2]);
  const m = rows.find((r) => r.p === "m");
  assert.equal(m.G, 2);
  assert.equal(summaryLine(m, "Mauro"), "Mauro: 1-1, BB, BR, 5 lanz.");
});

test("normaliza bases viejas (true/false)", () => {
  const s = G.normalize({ ...G.newGame(), v: 2, bases: [true, false, true] });
  assert.deepEqual(s.bases, [{ p: null }, null, { p: null }]);
});
