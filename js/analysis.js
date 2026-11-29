// Phase 6b – Analysis in Insights: recovery, sleep, HRV / resting HR, training frequency, volume, muscles, strength.
// Reads only S.sessions and HD (Google Health). Filters saved in S: anP (days 28/84/182/365), anK (day key or "all"), anEx (exercise).
const AN_P = [[28, "4W"], [84, "12W"], [182, "6M"], [365, "1Y"]];
const anDS = d => fmtD(d, { day: "numeric", month: "short" });
const anAvg = a => { const v = a.filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
const anAdd = (d, n) => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + n); return ymd(x); };
// buckets over the last n days: "d" days, "w" Monday weeks, "m" months → [{a, b (exclusive), lab}]
function anBk(n, kind) {
  const start = daysAgo(n - 1), end = anAdd(today(), 1), out = [];
  if (kind === "d") for (let i = 0; i < n; i++) { const a = anAdd(start, i); out.push({ a, b: anAdd(a, 1), lab: anDS(a) }); }
  if (kind === "w") for (let a = cdMon(start); a < end; a = anAdd(a, 7)) out.push({ a, b: anAdd(a, 7), lab: anDS(a) });
  if (kind === "m") { const x = new Date(start + "T12:00"); x.setDate(1); for (let a = ymd(x); a < end;) { const y = new Date(a + "T12:00"); y.setMonth(y.getMonth() + 1); const b = ymd(y); out.push({ a, b, lab: y.getMonth() === 1 ? String(new Date(a + "T12:00").getFullYear()) : new Date(a + "T12:00").toLocaleDateString([], { month: "short" }) }); a = b; } }
  return out;
}
const anDays = (a, b) => { const o = []; for (let d = a; d < b && d <= today(); d = anAdd(d, 1)) o.push(d); return o; };
// recovery score for a day – same weights as the gym readiness (sleep 40, HRV 30, resting HR 20, rest 10)
function anRec(d) {
  const D0 = HD.days, base = k => { const v = []; for (let i = 1; i <= 30; i++) { const x = D0[anAdd(d, -i)]?.[k]; if (x != null) v.push(+x); } return v.length >= 3 ? anAvg(v) : null; };
  const parts = [], ss = hdScore(hdMain(d)); if (ss != null) parts.push([ss / 100, 40]);
  const hv = D0[d]?.hrv, ha = base("hrv"); if (hv != null && ha) parts.push([Math.max(0, Math.min(1, (hv / ha - .85) / .2)), 30]);
  const rh = D0[d]?.rhr, ra = base("rhr"); if (rh != null && ra) parts.push([Math.max(0, Math.min(1, (ra + 5 - rh) / 7)), 20]);
  if (!parts.length) return null;
  const n2 = S.sessions.filter(x => x.d >= anAdd(d, -2) && x.d < d).length; parts.push([[1, .6, .2][Math.min(n2, 2)], 10]);
  return Math.round(parts.reduce((a, [v, w]) => a + v * w, 0) / parts.reduce((a, [, w]) => a + w, 0) * 100);
}
// line chart over buckets with a getter per day (averaged per bucket)
function anLine(title, B, get, c, fmt, unit, sub) {
  const pts = B.map((k, i) => ({ x: i, v: anAvg(anDays(k.a, k.b).map(get)) })).filter(p => p.v != null);
  if (!pts.length) return "";
  return `<div class="chart"><div class="chh"><b>${title}</b><span>${sub ?? "avg " + fmt(anAvg(pts.map(p => p.v))) + unit}</span></div>${lineChart(pts, B.length, [B[0].lab, "Now"], c, fmt)}</div>`;
}
const anLabs = B => { const s = Math.ceil(B.length / 6); return B.map((k, i) => i % s === 0 || i === B.length - 1 && B.length < 9 ? k.lab : ""); };
const anBar = (title, sub, B, vals, goal, c, fmt) => vals.some(v => v) ? `<div class="chart"><div class="chh"><b>${title}</b><span>${sub}</span></div>${barChart(vals, anLabs(B), goal, c, fmt)}</div>` : "";
const anK = v => v >= 1e4 ? Math.round(v / 1e3) + "k" : v >= 1e3 ? (v / 1e3).toFixed(1) + "k" : Math.round(v);

function anUI() {
  const n = S.anP || 84, K = S.anK || "all", from = daysAgo(n - 1);
  const ss = S.sessions.filter(x => x.d >= from && (K === "all" || x.k === K));
  const hB = anBk(n, n <= 28 ? "d" : "w"), tB = anBk(n, n <= 84 ? "w" : "m"), wB = anBk(n, "w");
  const dk = [...new Set(DAYS.map(d => d.key))], seg = (arr, cur, a) => `<div class="seg anseg">${arr.map(([v, l]) => `<button class="${String(v) === String(cur) ? "on" : ""}" data-${a}="${v}">${esc(l)}</button>`).join("")}</div>`;
  let h = `<section class="sec"><div class="sh"><h2>Analysis</h2><span class="hacc">${anDS(from)} – Today</span></div>
    ${seg(AN_P, n, "anp")}${seg([["all", "All"], ...dk.map(k => [k, dname(dayByKey(k))])], K, "ank")}`;

  // Recovery
  const r = typeof gymReady === "function" ? gymReady() : null, rec = hB.map(k => anAvg(anDays(k.a, k.b).map(anRec)));
  const rd = anDays(from, anAdd(today(), 1)).map(anRec).filter(v => v != null);
  h += `<div class="lh">Recovery</div><div class="card anrec"><div class="anbig" style="--c:var(${r?.c || "--label3"})"><b>${r ? r.sc : "—"}</b><span>${r ? "Today · " + r.lv + " day" : "No Fitbit data yet"}</span></div>
    <div class="anstat">${[["Average", rd.length ? Math.round(anAvg(rd)) : "—"], ["Green days", rd.filter(v => v >= 75).length], ["Low days", rd.filter(v => v < 50).length]].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join("")}</div>
    ${r ? `<p class="anwhy">${esc(r.why)}</p>` : ""}</div>`;
  if (rec.some(v => v != null)) h += `<div class="chart" style="margin-top:10px"><div class="chh"><b>Recovery score</b><span>${n <= 28 ? "daily" : "weekly avg"}</span></div>${lineChart(rec.map((v, i) => ({ x: i, v })).filter(p => p.v != null), hB.length, [hB[0].lab, "Now"], "--green", v => Math.round(v))}</div>`;

  // Sleep
  const nights = HD.sleep.filter(s => s.end >= from && !s.nap && s.main !== false && s.asleep);
  const bed = nights.map(s => { const t = new Date(s.start); let m = t.getHours() * 60 + t.getMinutes(); if (m < 720) m += 1440; return m; });
  const sd = bed.length > 2 ? Math.sqrt(anAvg(bed.map(m => (m - anAvg(bed)) ** 2))) : null, dr = anAvg(nights.map(s => s.stages?.DEEP != null && s.stages?.REM != null ? (s.stages.DEEP + s.stages.REM) / s.asleep * 100 : null));
  h += `<div class="lh">Sleep</div>${anLine("Time asleep", hB, d => hdMain(d)?.asleep ? hdMain(d).asleep / 60 : null, "--indigo", v => v.toFixed(1), " h")}
    <div class="tiles antiles" style="margin-top:10px">${[[G.moon, "Sleep score", "--indigo", anAvg(nights.map(hdScore)), v => Math.round(v), ""], [G.wave, "Deep + REM", "--cyan", dr, v => Math.round(v), "%"],
      [G.pulse, "Bedtime", "--mint", bed.length ? anAvg(bed) : null, v => { const m = Math.round(v) % 1440; return new Date(2000, 0, 1, Math.floor(m / 60), m % 60).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }, ""],
      [G.bolt, "Bedtime spread", "--orange", sd, v => "±" + Math.round(v), "min"]].map(([ic, nm, c, v, f, u]) => `<div class="mt" style="--c:var(${c})"><span class="mk">${ic}${nm}</span><span class="mv ${v == null ? "none" : ""}">${v == null ? "—" : f(v)}${v != null && u ? `<small>${u}</small>` : ""}</span></div>`).join("")}</div>
    <p class="lf">Bedtime spread is how much your bedtime moves from night to night – smaller is better, even on night-shift weeks.</p>`;

  // HRV and resting heart rate
  const hrv = anLine("HRV", hB, d => HD.days[d]?.hrv, "--cyan", v => Math.round(v), " ms"), rhr = anLine("Resting heart rate", hB, d => HD.days[d]?.rhr, "--red", v => Math.round(v), " bpm");
  if (hrv || rhr) h += `<div class="lh">HRV &amp; Resting Heart Rate</div><div class="anstack">${hrv}${rhr}</div><p class="lf">Rising HRV and falling resting heart rate mean your fitness and recovery are improving.</p>`;

  // Training: frequency, consistency calendar, volume, sets, muscles
  const cnt = wB.map(k => ss.filter(x => x.d >= k.a && x.d < k.b).length), wk = cnt.filter(c => c >= 3).length;
  let streak = 0; for (let i = cnt.length - 1; i >= 0; i--) { if (cnt[i] >= 3) streak++; else if (i < cnt.length - 1) break; }
  h += `<div class="lh">Training</div><div class="tiles antiles">${[[G.check, "Workouts", "--green", ss.length, ""], [G.pulse, "Per week", "--tint", ss.length ? (ss.length / wB.length).toFixed(1) : null, ""],
    [G.star, "Weeks with 3+", "--orange", `${wk}/${wB.length}`, ""], [G.flame, "Streak", "--pink", streak, streak === 1 ? "week" : "weeks"]].map(([ic, nm, c, v, u]) => `<div class="mt" style="--c:var(${c})"><span class="mk">${ic}${nm}</span><span class="mv ${v == null ? "none" : ""}">${v ?? "—"}${v != null && u ? `<small>${u}</small>` : ""}</span></div>`).join("")}</div>`;
  h += `<div class="anstack" style="margin-top:10px">${anBar("Workouts per week", "goal 4", wB, cnt, 4, "--green", v => v)}`;
  const byD = {}; S.sessions.filter(x => K === "all" || x.k === K).forEach(x => byD[x.d] = (byD[x.d] || 0) + (x.done || 1));
  const cal = []; for (let a = cdMon(from); a <= today(); a = anAdd(a, 7)) cal.push(Array.from({ length: 7 }, (_, j) => { const d = anAdd(a, j); return d > today() || d < from ? -1 : byD[d] || 0; }));
  h += `<div class="chart"><div class="chh"><b>Consistency</b><span>${Object.keys(byD).filter(d => d >= from).length} training days</span></div><div class="ancal" style="--w:${cal.length}">${cal.map(w => `<div>${w.map(v => `<i class="${v < 0 ? "x" : v ? (v >= 14 ? "l3" : v >= 8 ? "l2" : "l1") : ""}"></i>`).join("")}</div>`).join("")}</div><p class="ancap"><span>Mon at top</span><span>Darker = more sets</span></p></div>`;
  const vol = tB.map(k => ss.filter(x => x.d >= k.a && x.d < k.b).reduce((a, x) => a + smVolT(x), 0)), sets = tB.map(k => ss.filter(x => x.d >= k.a && x.d < k.b).reduce((a, x) => a + (x.done || 0), 0));
  const per = n <= 84 ? "week" : "month";
  h += anBar("Training volume", `kg per ${per}`, tB, vol, null, "--orange", anK) + anBar("Sets", `per ${per}`, tB, sets, null, "--tint", v => Math.round(v)) + "</div>";
  const M = {}; ss.forEach(x => smNames(x).forEach(nm => { const s = smSets(x, nm); if (s) M[smGrp(x.k, nm)] = (M[smGrp(x.k, nm)] || 0) + s; }));
  const ms = Object.entries(M).sort((a, b) => b[1] - a[1]), mm = Math.max(1, ...ms.map(m => m[1]));
  if (ms.length) h += `<div class="chart" style="margin-top:10px"><div class="chh"><b>Sets per muscle</b><span>${(ms.reduce((a, m) => a + m[1], 0) / wB.length).toFixed(0)} sets a week</span></div><div class="zbars smz">${ms.map(([g, s]) => `<div class="zb" style="--c:var(--green)"><span>${esc(g)}</span><i><b style="width:${s / mm * 100}%"></b></i><em>${(s / wB.length).toFixed(1)}/wk</em></div>`).join("")}</div></div>
    <p class="lf">About 10–20 hard sets a week per muscle is a common target for growth. Sets per muscle count from workouts saved since this update, or from reps you logged.</p>`;

  // Strength progress
  const exs = {}; ss.forEach(x => Object.keys(x.w || {}).forEach(nm => { (exs[nm] = exs[nm] || []).push(x); }));
  const list = Object.entries(exs).sort((a, b) => b[1].length - a[1].length);
  if (list.length) {
    const ex = exs[S.anEx] ? S.anEx : list[0][0], L = exs[ex].slice().sort((a, b) => a.d < b.d ? -1 : 1), e1 = L.map(x => smE1(x, ex) || x.w[ex]), top = L.map(x => x.w[ex]);
    const ch = top.length > 1 ? top[top.length - 1] - top[0] : 0;
    h += `<div class="lh">Strength Progress</div><div class="group"><label class="cell field"><span class="t1">Exercise</span><select id="anEx" class="ansel">${list.map(([nm, a]) => `<option value="${esc(nm)}" ${nm === ex ? "selected" : ""}>${esc(nm)} (${a.length})</option>`).join("")}</select></label></div>
      <div class="chart" style="margin-top:10px"><div class="chh"><b>Estimated 1-rep max</b><span>best ${smKg(Math.max(...e1))} kg</span></div>${lineChart(e1.map((v, i) => ({ x: i, v })), Math.max(2, e1.length), [anDS(L[0].d), anDS(L[L.length - 1].d)], "--tint", v => Math.round(v))}
      <p class="ancap"><span>Top weight ${smKg(top[0])} → ${smKg(top[top.length - 1])} kg ${smD(ch, " kg", 1)}</span><span>${L.length} workouts</span></p></div>`;
    const prog = list.filter(([, a]) => a.length > 1).map(([nm, a]) => { const s = a.slice().sort((p, q) => p.d < q.d ? -1 : 1), f = s[0].w[nm], l = s[s.length - 1].w[nm]; return [nm, f, l, f ? (l - f) / f * 100 : 0]; }).sort((a, b) => b[3] - a[3]);
    if (prog.length) h += `<div class="lh">All Lifts · first → latest</div><div class="group">${prog.map(([nm, f, l, p]) => `<button class="cell" data-anex="${esc(nm)}"><span class="ct"><span class="t1">${esc(nm)}</span><span class="t2">${smKg(f)} → ${smKg(l)} kg</span></span><span class="t2 smv">${smD(p, "%") || "same"}</span></button>`).join("")}</div>`;
  } else h += `<div class="lh">Strength Progress</div><div class="group">${emptyCell("No weights logged yet", "Enter kg on your exercises and your strength trend shows here.")}</div>`;
  return h + `</section>`;
}
document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return; const ds = b.dataset;
  if (ds.anp) { S.anP = +ds.anp; save(); renderAll(); }
  if (ds.ank) { S.anK = ds.ank; save(); renderAll(); }
  if (ds.anex) { S.anEx = ds.anex; save(); renderAll(); document.getElementById("anEx")?.closest(".group")?.scrollIntoView({ block: "center", behavior: "smooth" }); }
});
document.addEventListener("change", e => { if (e.target.id === "anEx") { S.anEx = e.target.value; save(); renderAll(); } });
