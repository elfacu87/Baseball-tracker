// Ejecutar con: node --test tests/*.test.js
import test from "node:test";
import assert from "node:assert/strict";
import * as G from "../game.js";

const outs = (s, n) => { for (let i = 0; i < n; i++) G.batterOut(s); };
const occ = (s) => s.bases.map(Boolean);
const walk = (s) => { for (let i = 0; i < 4; i++) G.ball(s); };

test("cuarta bola: base por bolas con avance forzado", () => {
  const s = G.newGame();
  walk(s);
  assert.deepEqual(occ(s), [true, false, false]);
  assert.equal(s.balls, 0);
  s.bases = [null, { p: null }, null]; // corredor en 2ª, no forzado
  walk(s);
  assert.deepEqual(occ(s), [true, true, false]);
  s.bases = [{ p: null }, { p: null }, { p: null }];
  walk(s);
  assert.equal(G.total(s, "visit"), 1, "con bases llenas entra una");
});

test("foul con 2 strikes no suma; tercer strike es out", () => {
  const s = G.newGame();
  G.strike(s); G.foul(s); G.foul(s);
  assert.equal(s.strikes, 2);
  G.strike(s);
  assert.equal(s.outs, 1);
  assert.equal(s.strikes, 0);
});

test("3 outs cambia de lado y limpia bases", () => {
  const s = G.newGame();
  G.hit(s, 2);
  outs(s, 3);
  assert.equal(s.half, "bot");
  assert.deepEqual(occ(s), [false, false, false]);
  assert.equal(G.cellText(s, "visit", 0), "0");
});

test("hits avanzan corredores y cuentan H", () => {
  const s = G.newGame();
  G.hit(s, 1); G.hit(s, 1);
  assert.deepEqual(occ(s), [true, true, false]);
  G.hit(s, 2); // los dos corredores avanzan 2: de 2ª anota, de 1ª a 3ª
  assert.equal(G.total(s, "visit"), 1);
  assert.deepEqual(occ(s), [false, true, true]);
  G.hit(s, 4);
  assert.equal(G.total(s, "visit"), 4);
  assert.equal(s.hits.visit, 4);
});

test("error se anota al equipo que defiende", () => {
  const s = G.newGame();
  G.fieldError(s);
  assert.equal(s.errors.home, 1);
  assert.deepEqual(occ(s), [true, false, false]);
});

test("out de corredor no resetea la cuenta del bateador", () => {
  const s = G.newGame();
  G.ball(s); G.strike(s);
  G.placeRunner(s, 0);
  G.runnerOut(s, 0);
  assert.equal(s.outs, 1);
  assert.equal(s.balls, 1);
  assert.equal(s.strikes, 1);
});

test("si el local gana después de la alta de la última, termina con X", () => {
  const s = G.newGame();
  s.innings = 6;
  for (let i = 0; i < 5; i++) { outs(s, 3); outs(s, 3); }
  outs(s, 3); // alta 6 → baja 6
  G.addRuns(s, 1); // local 1-0 en la baja 6 → walk-off
  assert.equal(s.final, true);

  const t = G.newGame();
  t.innings = 6;
  outs(t, 3); G.addRuns(t, 2); outs(t, 3); // local 2-0
  for (let i = 0; i < 4; i++) { outs(t, 3); outs(t, 3); }
  outs(t, 3); // alta 6 terminada, local gana
  assert.equal(t.final, true);
  assert.equal(G.cellText(t, "home", 5), "X");
});

test("empate tras la última entrada va a extras", () => {
  const s = G.newGame();
  s.innings = 5;
  for (let i = 0; i < 5; i++) { outs(s, 3); outs(s, 3); }
  assert.equal(s.final, false);
  assert.equal(s.inning, 6);
  assert.equal(G.columns(s), 6);
  G.addRuns(s, 1); outs(s, 3); outs(s, 3);
  assert.equal(s.final, true, "visita gana en el 6to");
});

test("terminar por tiempo: queda final sin X y se puede retomar", () => {
  const s = G.newGame();
  s.innings = 6;
  outs(s, 3); G.addRuns(s, 2); outs(s, 3); // local 2-0
  G.hit(s, 1); // alta 2 en curso
  G.endGame(s);
  assert.equal(s.final, true);
  assert.deepEqual(occ(s), [false, false, false]);
  assert.equal(G.cellText(s, "visit", 1), "0");
  assert.equal(G.cellText(s, "home", 1), "", "sin X: no se jugó por tiempo");
  G.resume(s);
  assert.equal(s.final, false);
  assert.equal(s.endedEarly, false);
});

test("mover corredores a mano: adelante, atrás y a home", () => {
  const s = G.newGame();
  G.placeRunner(s, 0);
  G.moveRunner(s, 0, 2); // de 1ª a 3ª
  assert.deepEqual(occ(s), [false, false, true]);
  G.moveRunner(s, 2, 1); // vuelve a 2ª
  assert.deepEqual(occ(s), [false, true, false]);
  G.placeRunner(s, 0);
  assert.equal(G.moveRunner(s, 0, 1), null, "2ª ocupada: no se mueve");
  assert.deepEqual(occ(s), [true, true, false]);
  G.moveRunner(s, 1, G.HOME);
  assert.equal(G.total(s, "visit"), 1);
  assert.deepEqual(occ(s), [true, false, false]);
});

test("final bloquea jugadas; resume las habilita", () => {
  const s = G.newGame();
  s.final = true;
  G.ball(s);
  assert.equal(s.balls, 0);
  G.resume(s);
  G.ball(s);
  assert.equal(s.balls, 1);
});

test("migración desde la v1", () => {
  const old = { inning: 3, half: "bot", outs: 1, balls: 2, strikes: 1,
    teams: { visit: "Tigres", home: "Leones" },
    runs: { visit: [1, 0, 2, 0, 0, 0, 0, 0, 0], home: [0, 3, 0, 0, 0, 0, 0, 0, 0] } };
  const s = G.migrateV1(old);
  assert.equal(G.total(s, "visit"), 3);
  assert.equal(G.total(s, "home"), 3);
  assert.equal(s.teams.home, "Leones");
  assert.equal(G.cellText(s, "visit", 4), "", "entradas futuras quedan vacías");
});
