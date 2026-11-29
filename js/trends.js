// Phase 6c – Long-term insights: week / month / year trends, records, night shifts vs days off.
// Reads S.sessions and HD only. Saved in S: trP ("w"/"m"/"y"), shx {date: 1 shift | 0 day off} (your corrections; no entry = automatic).
const TR_P = [["w", "Week", 7], ["m", "Month", 30], ["y", "Year", 365]];
const trDays = (a, b) => anDays(a, b);
const trSs = (a, b) => S.sessions.filter(x => x.d >= a && x.d < b);
const trKm = (a, b) => { const v = HD.ex.filter(e => e.start && e.km && (cdIs(e, "walk") || cdIs(e, "run") || cdIs(e, "swim"))).filter(e => { const d = cdDay(e); return d >= a && d < b; }); return v.length ? v.reduce((s, e) => s + e.km, 0) : null; };
const trSleep = d => hdMain(d)?.asleep ? hdMain(d).asleep / 60 : null;
const trDR = d => { const s = hdMain(d), st = s?.stages; return st?.DEEP != null && st?.REM != null && s.asleep ? (st.DEEP + st.REM) / s.asleep * 100 : null; };
// metric rows: [name, getter(a,b), format, unit, better: 1 higher / -1 lower / 0 neither, decimals for change]
const TR_M = [
  ["Workouts", (a, b) => trSs(a, b).length, v => Math.round(v), "", 1, 0],
  ["Sets", (a, b) => trSs(a, b).reduce((s, x) => s + (x.done || 0), 0), v => Math.round(v), "", 1, 0],
  ["Volume", (a, b) => trSs(a, b).reduce((s, x) => s + smVolT(x), 0), anK, " kg", 1, 0],
  ["Cardio distance", trKm, v => v.toFixed(1), " km", 1, 1],
  ["Steps a day", (a, b) => anAvg(trDays(a, b).map(d => HD.days[d]?.steps)), anK, "", 1, 0],
  ["Sleep", (a, b) => anAvg(trDays(a, b).map(trSleep)), v => v.toFixed(1), " h", 1, 1],
  ["Sleep score", (a, b) => anAvg(trDays(a, b).map(d => hdScore(hdMain(d)))), v => Math.round(v), "", 1, 0],
  ["Recovery", (a, b) => anAvg(trDays(a, b).map(anRec)), v => Math.round(v), "", 1, 0],
  ["HRV", (a, b) => anAvg(trDays(a, b).map(d => HD.days[d]?.hrv)), v => Math.round(v), " ms", 1, 0],
  ["Resting HR", (a, b) => anAvg(trDays(a, b).map(d => HD.days[d]?.rhr)), v => Math.round(v), " bpm", -1, 0],
  ["Weight", (a, b) => anAvg(HD.weight.filter(w => w[0] >= a && w[0] < b).map(w => w[1])), v => v.toFixed(1), " kg", 0, 1]];
// change pill: green when better, orange when worse, grey when neither
function trCh(now, pre, better, dp, unit) {
  if (now == null || pre == null) return `<em class="trc n">—</em>`;
  const d = now - pre, r = +d.toFixed(dp); if (!r) return `<em class="trc n">same</em>`;
  const cls = !better ? "n" : d * better > 0 ? "g" : "b", s = (d > 0 ? "▲ " : "▼ ") + (Math.abs(d) >= 1e3 ? anK(Math.abs(d)) : Math.abs(d).toFixed(dp));
  return `<em class="trc ${cls}">${s}${unit.trim() === "kg" || unit.trim() === "h" || unit.trim() === "km" ? " " + unit.trim() : ""}${pre && better ? ` · ${Math.round(Math.abs(d / pre) * 100)}%` : ""}</em>`;
}
// night-shift day = your main sleep that day started between 5 am and 3 pm (sleeping after a night shift)
const shAuto = d => { const s = hdMain(d); if (!s?.start) return null; const h = new Date(s.start).getHours(); return h >= 5 && h < 15 ? 1 : 0; };
const shOf = d => S.shx?.[d] ?? shAuto(d);

function trUI() {
  const P = TR_P.find(p => p[0] === S.trP) || TR_P[0], n = P[2], t1 = anAdd(today(), 1), a1 = anAdd(t1, -n), a0 = anAdd(a1, -n);
  const lab = { w: ["Last 7 days", "7 days before"], m: ["Last 30 days", "30 days before"], y: ["Last 12 months", "12 months before"] }[P[0]];
  let h = `<section class="sec"><div class="sh"><h2>Long-Term Trends</h2></div>
    <div class="seg anseg">${TR_P.map(([v, l]) => `<button class="${v === P[0] ? "on" : ""}" data-trp="${v}">${l}</button>`).join("")}</div>
    <div class="card trt"><div class="trh"><span></span><span>${lab[0]}</span><span>${lab[1]}</span><span>Change</span></div>
    ${TR_M.map(([nm, get, f, u, bt, dp]) => { const v = get(a1, t1), p = get(a0, a1); if (v == null && p == null) return ""; return `<div class="trr"><span>${nm}</span><b>${v == null ? "—" : f(v) + `<small>${u}</small>`}</b><span>${p == null ? "—" : f(p) + `<small>${u}</small>`}</span>${trCh(v, p, bt, dp, u)}</div>`; }).join("")}</div>
    <p class="lf">Totals for workouts, sets, volume and distance; daily averages for the rest. Green = better, orange = worse.</p>`;
  // year at a glance + records
  const mB = anBk(365, "m"), mc = mB.map(k => trSs(k.a, k.b).length);
  h += `<div class="anstack" style="margin-top:10px">${anBar("Workouts per month", "last 12 months", mB, mc, null, "--green", v => v)}${anBar("Volume per month", "kg", mB, mB.map(k => trSs(k.a, k.b).reduce((s, x) => s + smVolT(x), 0)), null, "--orange", anK)}</div>`;
  if (S.sessions.length) {
    const W = {}, M = {}, MV = {}; S.sessions.forEach(x => { const w = cdMon(x.d), m = x.d.slice(0, 7); W[w] = (W[w] || 0) + 1; M[m] = (M[m] || 0) + 1; MV[m] = (MV[m] || 0) + smVolT(x); });
    const top = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0], bw = top(W), bm = top(M), bv = top(MV);
    let run = 0, best = 0; for (let w = cdMon(S.sessions.map(x => x.d).sort()[0]); w <= today(); w = anAdd(w, 7)) { if ((W[w] || 0) >= 3) best = Math.max(best, ++run); else if (w < cdMon(today())) run = 0; }
    const mn = m => new Date(m + "-15T12:00").toLocaleDateString([], { month: "short", year: "numeric" });
    h += `<div class="lh">Records</div><div class="tiles antiles">${[[G.star, "Best week", "--orange", bw[1], "workouts", "Week of " + anDS(bw[0])], [G.check, "Best month", "--green", bm[1], "workouts", mn(bm[0])],
      [G.bolt, "Most volume", "--pink", bv[1] ? anK(bv[1]) : null, "kg", bv[1] ? mn(bv[0]) : ""], [G.flame, "Longest streak", "--red", best, best === 1 ? "week" : "weeks", "3+ workouts a week"]]
      .map(([ic, nm, c, v, u, g]) => `<div class="mt" style="--c:var(${c})"><span class="mk">${ic}${nm}</span><span class="mv ${v == null ? "none" : ""}">${v ?? "—"}${v != null ? `<small>${u}</small>` : ""}</span><span class="mg">${esc(g)}</span></div>`).join("")}</div>`;
  }
  h += `</section>`;
  return h + shUI();
}

function shUI() {
  const n = S.anP || 84, from = daysAgo(n - 1), D = trDays(from, anAdd(today(), 1)), sh = D.filter(d => shOf(d) === 1), off = D.filter(d => shOf(d) === 0);
  const wo = new Set(S.sessions.map(x => x.d)), vol = ds => anAvg(S.sessions.filter(x => ds.includes(x.d)).map(smVolT).filter(v => v));
  const R = [["Sleep", trSleep, v => v.toFixed(1), " h", 1], ["Sleep score", d => hdScore(hdMain(d)), v => Math.round(v), "", 1], ["Deep + REM", trDR, v => Math.round(v), "%", 1],
    ["Recovery", anRec, v => Math.round(v), "", 1], ["HRV", d => HD.days[d]?.hrv, v => Math.round(v), " ms", 1], ["Resting HR", d => HD.days[d]?.rhr, v => Math.round(v), " bpm", -1],
    ["Steps", d => HD.days[d]?.steps, anK, "", 1]].map(([nm, g, f, u, bt]) => [nm, anAvg(sh.map(g)), anAvg(off.map(g)), f, u, bt]);
  R.push(["Days trained", sh.length ? sh.filter(d => wo.has(d)).length / sh.length * 100 : null, off.length ? off.filter(d => wo.has(d)).length / off.length * 100 : null, v => Math.round(v), "%", 1]);
  R.push(["Volume a workout", vol(sh), vol(off), anK, " kg", 1]);
  let h = `<section class="sec"><div class="sh"><h2>Night Shift vs Day Off</h2><span class="hacc">${AN_P.find(p => p[0] === n)?.[1] || ""}</span></div>
    <div class="tiles antiles shtiles">${[["Night-shift days", "--indigo", sh.length], ["Days off", "--green", off.length]].map(([nm, c, v]) => `<div class="mt" style="--c:var(${c})"><span class="mk"><i class="shdot" style="background:var(${c})"></i>${nm}</span><span class="mv">${v}<small>days</small></span></div>`).join("")}</div>`;
  if (sh.length && off.length) {
    h += `<div class="card trt shc"><div class="trh"><span></span><span style="color:var(--indigo)">Night shift</span><span style="color:var(--green)">Day off</span><span>Better</span></div>
      ${R.filter(r => r[1] != null || r[2] != null).map(([nm, a, b, f, u, bt]) => { const w = a == null || b == null || +f(a) === +f(b) ? "" : (a - b) * bt > 0 ? "sh" : "off";
        return `<div class="trr"><span>${nm}</span><b>${a == null ? "—" : f(a) + `<small>${u}</small>`}</b><b>${b == null ? "—" : f(b) + `<small>${u}</small>`}</b><em class="trc ${w ? (w === "sh" ? "i" : "g") : "n"}">${w ? (w === "sh" ? "Shift" : "Day off") : "same"}</em></div>`; }).join("")}</div>`;
    const g = nm => R.find(r => r[0] === nm), tips = [], sl = g("Sleep"), rc = g("Recovery"), tr = g("Days trained"), hv = g("HRV");
    if (sl[1] != null && sl[2] != null && Math.abs(sl[1] - sl[2]) >= .3) tips.push(`You sleep <b>${Math.abs(sl[1] - sl[2]).toFixed(1)} h ${sl[1] < sl[2] ? "less" : "more"}</b> after a night shift.`);
    if (rc[1] != null && rc[2] != null && Math.abs(rc[1] - rc[2]) >= 3) tips.push(`Recovery is <b>${Math.round(Math.abs(rc[1] - rc[2]))} points ${rc[1] < rc[2] ? "lower" : "higher"}</b> on night-shift days.`);
    if (hv[1] != null && hv[2] != null && Math.abs(hv[1] - hv[2]) >= 3) tips.push(`HRV is ${Math.round(Math.abs(hv[1] - hv[2]))} ms ${hv[1] < hv[2] ? "lower" : "higher"} after shifts.`);
    if (tr[1] != null && tr[2] != null) tips.push(`You train on ${Math.round(tr[1])}% of shift days and ${Math.round(tr[2])}% of days off.`);
    if (rc[1] != null && rc[2] != null && rc[1] < rc[2] - 3) tips.push(`Plan heavy sessions on days off; keep shift days light or medium.`);
    if (tips.length) h += `<div class="card shtip">${tips.map(t => `<p>${t}</p>`).join("")}</div>`;
  } else h += `<div class="group" style="margin-top:10px">${emptyCell("Not enough days yet", "Needs Fitbit sleep on both night-shift days and days off in this period. You can also mark days below.")}</div>`;
  // last 5 weeks calendar – tap a day to flip it; taps cycle back to automatic
  const c0 = cdMon(daysAgo(28)), cells = Array.from({ length: 35 }, (_, i) => anAdd(c0, i));
  h += `<div class="chart" style="margin-top:10px"><div class="chh"><b>Last 5 weeks</b><span>tap a day to correct it</span></div>
    <div class="shcal">${["M", "T", "W", "T", "F", "S", "S"].map(x => `<span>${x}</span>`).join("")}${cells.map(d => { const v = d > today() ? -1 : shOf(d), m = S.shx?.[d] != null;
      return d > today() ? `<i></i>` : `<button class="shd ${v === 1 ? "s" : v === 0 ? "o" : ""} ${m ? "m" : ""} ${wo.has(d) ? "w" : ""}" data-shd="${d}" aria-label="${anDS(d)}">${+d.slice(8)}</button>`; }).join("")}</div>
    <p class="ancap"><span><i class="shdot" style="background:var(--indigo)"></i>Shift<i class="shdot" style="background:var(--green)"></i>Off<i class="shdot" style="background:var(--fill2)"></i>No data</span><span>• workout · ring = set by you</span></p></div>
    <p class="lf">A day counts as a night-shift day when your main sleep starts between 5 am and 3 pm. Uses the Analysis period above (${AN_P.find(p => p[0] === n)?.[1] || ""}).</p></section>`;
  return h;
}
document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return; const ds = b.dataset;
  if (ds.trp) { S.trP = ds.trp; save(); renderAll(); }
  if (ds.shd) { const d = ds.shd, x = S.shx || (S.shx = {}); if (x[d] == null) x[d] = shAuto(d) === 1 ? 0 : 1; else if (x[d] === 1) x[d] = 0; else delete x[d]; save(); renderAll(); }
});
