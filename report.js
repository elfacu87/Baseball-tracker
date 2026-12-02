// PDFs del partido y de la temporada. Usa jsPDF (copiado en vendor/, para que
// funcione sin conexión) y se carga recién cuando se pide el primer PDF.
import { COLUMNS, computeStats, formatValue } from "./stats.js";

const RESULT = {
  "1B": "Sencillo", "2B": "Doble", "3B": "Triple", HR: "Jonrón",
  BB: "Base por bolas", HBP: "Golpeado", K: "Ponche", OUT: "Out", E: "Llegó por error",
};
const INK = [16, 20, 32];
const MUTED = [110, 116, 132];
const ACCENT = [23, 71, 201];
const STRIPE = [243, 239, 230];

let loading = null;
function loadLibs() {
  if (window.jspdf?.jsPDF?.API?.autoTable) return Promise.resolve();
  const add = (src) => new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = ok;
    s.onerror = () => fail(new Error("No se pudo cargar " + src));
    document.head.append(s);
  });
  loading ??= add("vendor/jspdf.umd.min.js").then(() => add("vendor/jspdf.plugin.autotable.min.js"));
  return loading;
}

const fmtDate = (iso) => iso.split("-").reverse().join("/");
const sides = (g) => {
  const me = g.myTeam || "visit";
  return { me, them: me === "visit" ? "home" : "visit" };
};

function newDoc(orientation = "portrait") {
  const doc = new window.jspdf.jsPDF({ orientation, unit: "mm", format: "a4" });
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...INK);
  return doc;
}

function header(doc, title, subtitle) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text(title, 14, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...MUTED);
  doc.text(subtitle, 14, 27);
  doc.setTextColor(...INK);
  return 34;
}

function sectionTitle(doc, text, y) {
  if (y > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); y = 20; }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(text, 14, y);
  doc.setFont("helvetica", "normal");
  return y + 3;
}

function footer(doc, label) {
  const n = doc.getNumberOfPages();
  const w = doc.internal.pageSize.getWidth(), hgt = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(label, 14, hgt - 8);
    doc.text(`${i} / ${n}`, w - 14, hgt - 8, { align: "right" });
  }
}

const tableStyle = {
  theme: "grid",
  styles: { font: "helvetica", fontSize: 8.5, cellPadding: 1.6, textColor: INK, lineColor: [210, 205, 195], lineWidth: 0.2, halign: "center" },
  headStyles: { fillColor: INK, textColor: 255, fontStyle: "bold" },
  alternateRowStyles: { fillColor: STRIPE },
  margin: { left: 14, right: 14 },
};

// Tabla de bateo: una fila por jugador más el total.
function battingTable(doc, y, games, nameOf, order, extraCols = []) {
  const { rows, team } = computeStats(games);
  const named = rows.filter((r) => r.p);
  if (order) named.sort((a, b) => order.indexOf(a.p) - order.indexOf(b.p));
  else named.sort((a, b) => b.PA - a.PA || nameOf(a.p).localeCompare(nameOf(b.p)));
  const unknown = rows.find((r) => !r.p);
  const cols = [...extraCols, ...COLUMNS];
  const line = (r, name) => [name, ...cols.map(([k]) => formatValue(k, r[k]))];
  const body = named.map((r) => line(r, nameOf(r.p)));
  if (unknown) body.push(line(unknown, "Sin nombre"));
  doc.autoTable({
    ...tableStyle,
    startY: y,
    head: [["Jugador", ...cols.map(([, label]) => label)]],
    body,
    foot: rows.length ? [line(team, "Total")] : undefined,
    footStyles: { fillColor: [225, 220, 210], textColor: INK, fontStyle: "bold" },
    columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 26 } },
  });
  return { y: doc.lastAutoTable.finalY + 8, named };
}

function legend(doc, y, cols) {
  y = sectionTitle(doc, "Referencias", y) + 2;
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  const half = Math.ceil(cols.length / 2);
  cols.forEach(([, label, desc], i) => {
    const x = i < half ? 14 : 110;
    const yy = y + (i % half) * 4.2;
    doc.setFont("helvetica", "bold");
    doc.text(label, x, yy);
    doc.setFont("helvetica", "normal");
    doc.text(desc, x + 11, yy, { maxWidth: 82 });
  });
  doc.setTextColor(...INK);
  return y + half * 4.2 + 4;
}

// ---- Partido ----

export async function gamePDF(g, nameOf) {
  await loadLibs();
  const doc = newDoc();
  const { me, them } = sides(g);
  const score = g.score;
  const result = score[me] > score[them] ? "Ganó" : score[me] < score[them] ? "Perdió" : "Empató";
  let y = header(doc, `${g.teams[me]} ${score[me]} - ${score[them]} ${g.teams[them]}`,
    `${fmtDate(g.date)} · ${g.teams[me]} ${result.toLowerCase()}${g.endedEarly ? ` · terminado por tiempo en la ${(g.runs ? Math.max(g.runs.visit.length, g.runs.home.length) : "")}ª entrada` : ""} · ${g.teams[me]} fue ${me === "visit" ? "visitante" : "local"}`);

  // Tablero por entrada
  if (g.runs) {
    const n = Math.max(g.innings || 0, g.runs.visit.length, g.runs.home.length);
    const cell = (t, i) => (g.runs[t][i] == null ? (g.final && !g.endedEarly && t === "home" && i === n - 1 && g.runs.visit[i] != null ? "X" : "") : String(g.runs[t][i]));
    const row = (t) => [g.teams[t], ...Array.from({ length: n }, (_, i) => cell(t, i)), score[t], g.hits?.[t] ?? "", g.errors?.[t] ?? ""];
    doc.autoTable({
      ...tableStyle,
      styles: { ...tableStyle.styles, fontSize: 10 },
      startY: y,
      head: [["", ...Array.from({ length: n }, (_, i) => String(i + 1)), "R", "H", "E"]],
      body: [row("visit"), row("home")],
      columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 36 } },
      didParseCell: (d) => { if (d.section === "body" && d.column.index >= n + 1) d.cell.styles.fontStyle = "bold"; },
    });
    y = doc.lastAutoTable.finalY + 10;
  }

  // Tabla de bateo
  y = sectionTitle(doc, `Bateo de ${g.teams[me]}`, y);
  const order = [];
  for (const e of g.events) if (e.t === "PA" && e.p && !order.includes(e.p)) order.push(e.p);
  const bt = battingTable(doc, y + 2, [g], nameOf, order);
  y = bt.y;

  // Detalle de cada jugador: sus turnos y lo que hizo en las bases
  y = sectionTitle(doc, "Detalle por jugador", y);
  const body = [...bt.named.map((r) => r.p), ...(g.events.some((e) => !e.p) ? [null] : [])].map((p) => {
    const mineEv = g.events.filter((e) => (e.p ?? null) === p);
    const turns = mineEv.filter((e) => e.t === "PA").map((e) => {
      const extra = [`${e.pitches} lanz.`];
      if (e.rbi) extra.push(`${e.rbi} CI`);
      return `${e.inn}ª entrada: ${RESULT[e.res] || e.res} (${extra.join(", ")})`;
    });
    const count = (t) => mineEv.filter((e) => e.t === t).length;
    const bases = [];
    if (count("R")) bases.push(`Anotó ${count("R")} ${count("R") === 1 ? "carrera" : "carreras"}`);
    if (count("SB")) bases.push(`Robó ${count("SB")} ${count("SB") === 1 ? "base" : "bases"}`);
    if (count("CS")) bases.push(`Out robando: ${count("CS")}`);
    if (count("OB")) bases.push(`Out en las bases: ${count("OB")}`);
    return [p ? nameOf(p) : "Sin nombre", turns.join("\n") || "-", bases.join("\n") || "-"];
  });
  doc.autoTable({
    ...tableStyle,
    startY: y + 2,
    head: [["Jugador", "Turnos al bate", "En las bases"]],
    body,
    styles: { ...tableStyle.styles, fontSize: 9, halign: "left", valign: "top", cellPadding: 2 },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 32 }, 2: { cellWidth: 48 } },
  });
  y = doc.lastAutoTable.finalY + 10;

  legend(doc, y, COLUMNS);
  footer(doc, `Baseball Tracker · ${g.teams[me]} vs ${g.teams[them]} · ${fmtDate(g.date)}`);
  return { doc, filename: `${slug(g.teams[me])}-vs-${slug(g.teams[them])}-${g.date}.pdf` };
}

// ---- Temporada ----

export async function seasonPDF(games, nameOf) {
  await loadLibs();
  const doc = newDoc("landscape");
  const sorted = [...games].sort((a, b) => a.date.localeCompare(b.date));
  const myName = sorted.length ? sorted[sorted.length - 1].teams[sides(sorted[sorted.length - 1]).me] : "Mi equipo";
  const rec = { w: 0, l: 0, t: 0 };
  for (const g of sorted) {
    const { me, them } = sides(g);
    if (g.score[me] > g.score[them]) rec.w++; else if (g.score[me] < g.score[them]) rec.l++; else rec.t++;
  }
  let y = header(doc, `${myName} · Temporada`,
    `${sorted.length} ${sorted.length === 1 ? "partido" : "partidos"} · ${rec.w} ganados, ${rec.l} perdidos${rec.t ? `, ${rec.t} empatados` : ""}`);

  y = sectionTitle(doc, "Bateo acumulado", y);
  y = battingTable(doc, y + 2, sorted, nameOf, null, [["G", "PJ", "Partidos jugados"]]).y;

  y = sectionTitle(doc, "Partidos", y);
  doc.autoTable({
    ...tableStyle,
    startY: y + 2,
    head: [["Fecha", "Rival", "Resultado", "Turnos", "Hits", "BB", "K", "Carreras"]],
    body: sorted.map((g) => {
      const { me, them } = sides(g);
      const { team } = computeStats([g]);
      const res = g.score[me] > g.score[them] ? "G" : g.score[me] < g.score[them] ? "P" : "E";
      return [fmtDate(g.date), g.teams[them], `${res} ${g.score[me]}-${g.score[them]}`, team.PA, team.H, team.BB, team.K, g.score[me]];
    }),
    columnStyles: { 1: { halign: "left" } },
  });
  y = doc.lastAutoTable.finalY + 10;
  legend(doc, y, [["G", "PJ", "Partidos jugados"], ...COLUMNS]);
  footer(doc, `Baseball Tracker · ${myName} · temporada`);
  return { doc, filename: `${slug(myName)}-temporada.pdf` };
}

const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "equipo";

// Compartir (WhatsApp, Archivos, Mail…) o, si no se puede, descargar.
export async function deliverFile(blob, filename) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return "shared";
    } catch (err) {
      if (err?.name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return "downloaded";
}
