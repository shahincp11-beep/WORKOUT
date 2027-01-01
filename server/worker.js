// Workout sync server – Cloudflare Worker (free plan).
// Holds the Google sign-in so the app never sees the Google secret.
// Setup (Cloudflare dashboard): KV binding GH; secrets CLIENT_ID, CLIENT_SECRET, APP_KEY.
// Reused by Phase 5 (encrypted cloud copy + iPhone/iPad sync).
// Phase 5a: /api/backup stores copies that the app has already locked (AES-GCM) with your backup password.
// The server never sees the password, so it cannot read them. KV keys "bk:<time>".

const APP = "https://shahincp11-beep.github.io";
const APP_PAGE = APP + "/WORKOUT/";
const API = "https://health.googleapis.com/v4/users/me";
const SCOPES = ["activity_and_fitness", "health_metrics_and_measurements", "sleep", "nutrition", "location", "profile", "settings"]
  .map(s => "https://www.googleapis.com/auth/googlehealth." + s + ".readonly");
const WRITE = "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.writeonly";
// Every data type listed in Google's docs; the probe shows which your account really offers.
const TYPES = ["sleep", "steps", "distance", "floors", "altitude", "heart-rate", "daily-resting-heart-rate", "heart-rate-variability",
  "daily-heart-rate-variability", "time-in-heart-rate-zone", "calories-in-heart-rate-zone", "active-zone-minutes", "active-minutes",
  "activity-level", "sedentary-period", "total-calories", "active-energy-burned", "basal-energy-burned", "exercise", "swim-lengths-data",
  "oxygen-saturation", "daily-oxygen-saturation", "respiratory-rate", "daily-respiratory-rate", "daily-sleep-temperature-derivations",
  "core-body-temperature", "vo2-max", "run-vo2-max", "weight", "body-fat", "height", "blood-glucose", "nutrition-log", "hydration-log",
  "electrocardiogram", "irregular-rhythm-notification"];

const cors = { "Access-Control-Allow-Origin": APP, "Access-Control-Allow-Headers": "X-App-Key, Content-Type", "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS", "Vary": "Origin" };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const page = (title, msg, back = "google") => new Response(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font:17px -apple-system,system-ui;background:#000;color:#fff;text-align:center;padding:80px 24px"><h2>${title}</h2><p style="color:#aaa">${msg}</p><p><a href="${APP_PAGE}?${back}=1" style="display:inline-block;margin-top:18px;padding:12px 22px;border-radius:12px;background:#ff3b30;color:#fff;text-decoration:none;font-weight:600">Back to Workout</a></p></body>`, { headers: { "Content-Type": "text/html;charset=utf-8", "Cache-Control": "no-store" } });
const rnd = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, "0")).join("");
function keyOk(req, env) {
  const a = req.headers.get("X-App-Key") || "", b = env.APP_KEY || "";
  if (!b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0;
}

async function tokenCall(env, body) {
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.CLIENT_ID, client_secret: env.CLIENT_SECRET, ...body }) });
  return { ok: r.ok, j: await r.json().catch(() => ({})) };
}
// Returns a valid access token, refreshing when needed. null = not connected / sign-in expired.
async function access(env) {
  const t = await env.GH.get("tok", "json");
  if (!t || t.expired) return null;
  if (t.access && t.exp > Date.now() + 60000) return t.access;
  const { ok, j } = await tokenCall(env, { grant_type: "refresh_token", refresh_token: t.refresh });
  if (!ok) { if (j.error === "invalid_grant") { t.expired = Date.now(); await env.GH.put("tok", JSON.stringify(t)); } return null; }
  t.access = j.access_token; t.exp = Date.now() + (j.expires_in || 3600) * 1000;
  await env.GH.put("tok", JSON.stringify(t));
  return t.access;
}
async function gget(tok, path) {
  const r = await fetch(API + path, { headers: { Authorization: "Bearer " + tok } });
  const j = await r.json().catch(() => ({}));
  return { s: r.status, j };
}
const camel = s => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const val = (dp, type) => dp[camel(type)] || dp[type] || Object.values(dp).find(v => v && typeof v === "object" && !Array.isArray(v) && v !== dp.dataSource) || {};
// First time-like value found in a data point (for "latest" dates).
function when(o, d = 0) {
  if (!o || typeof o !== "object" || d > 4) return null;
  for (const [k, v] of Object.entries(o)) if (typeof v === "string" && /time$|date$/i.test(k) && /^\d{4}-\d\d-\d\d/.test(v)) return v;
  for (const v of Object.values(o)) { const w = when(v, d + 1); if (w) return w; }
  if (o.year && o.month && o.day) return `${o.year}-${String(o.month).padStart(2, "0")}-${String(o.day).padStart(2, "0")}`;
  return null;
}
const day = (iso, tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

async function test(tok, tz) {
  // Sleep: last 7 sessions
  const sl = await gget(tok, "/dataTypes/sleep/dataPoints?pageSize=7");
  const sleep = (sl.j.dataPoints || []).map(dp => {
    const v = val(dp, "sleep"), iv = v.interval || dp.interval || {};
    const st = iv.startTime, en = iv.endTime, stages = {};
    for (const arr of Object.values(v)) if (Array.isArray(arr)) for (const x of arr) {
      const n = x.type || x.stage || x.sleepStage, a = x.interval?.startTime || x.startTime, b = x.interval?.endTime || x.endTime;
      if (n && a && b) stages[n] = (stages[n] || 0) + Math.round((new Date(b) - new Date(a)) / 60000);
    }
    return { start: st, end: en, mins: st && en ? Math.round((new Date(en) - new Date(st)) / 60000) : null, stages, fields: Object.keys(v) };
  });
  // Steps: per-day totals for the last 7 days (your time zone)
  const from = day(Date.now() - 6 * 864e5, tz), days = {};
  let pt = "", pages = 0, stepErr = null;
  do {
    const f = encodeURIComponent(`steps.interval.civil_start_time >= "${from}"`);
    const r = await gget(tok, `/dataTypes/steps/dataPoints?pageSize=10000&filter=${f}${pt ? "&pageToken=" + encodeURIComponent(pt) : ""}`);
    if (r.s !== 200) { stepErr = r.j.error?.message || "HTTP " + r.s; break; }
    for (const dp of r.j.dataPoints || []) {
      const v = val(dp, "steps"), s = (v.interval || dp.interval || {}).startTime;
      if (s) days[day(s, tz)] = (days[day(s, tz)] || 0) + Number(v.count ?? v.countSum ?? 0);
    }
    pt = r.j.nextPageToken || ""; pages++;
  } while (pt && pages < 5);
  return { sleep, sleepErr: sl.s === 200 ? null : (sl.j.error?.message || "HTTP " + sl.s), steps: days, stepErr };
}

async function probe(tok) {
  const one = async t => {
    const r = await gget(tok, `/dataTypes/${t}/dataPoints?pageSize=${t === "sleep" || t === "exercise" ? 5 : 1}`);
    if (r.s === 200) { const dp = (r.j.dataPoints || [])[0]; return { t, st: dp ? "data" : "empty", latest: dp ? when(dp) : null, fields: dp ? Object.keys(val(dp, t)) : [] }; }
    return { t, st: r.s === 403 ? "denied" : r.s === 404 || r.s === 400 ? "na" : "err", msg: (r.j.error?.message || "HTTP " + r.s).slice(0, 140) };
  };
  const types = await Promise.all(TYPES.map(one));
  const extra = await Promise.all(["/profile", "/settings", "/pairedDevices"].map(async p => { const r = await gget(tok, p); return { t: p.slice(1), st: r.s === 200 ? "data" : r.s === 403 ? "denied" : "err", fields: r.s === 200 ? Object.keys(r.j) : [], devices: p === "/pairedDevices" ? (r.j.pairedDevices || []).map(d => d.displayName || d.deviceName || d.name) : undefined }; }));
  return { types, extra };
}

// ---------- Phase 4b: full sync ----------
// Returns compact day-by-day data the app stores on the device. ~30 Google calls (free-plan limit is 50).
const ymdOf = o => o && o.year ? `${o.year}-${String(o.month).padStart(2, "0")}-${String(o.day).padStart(2, "0")}` : null;
const civ = d => { const [y, m, dd] = d.split("-").map(Number); return { date: { year: y, month: m, day: dd } }; };
const addD = (d, n) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const N = v => v == null || v === "" || isNaN(+v) ? null : +v;
const secs = v => typeof v === "string" && /s$/.test(v) ? Math.round(parseFloat(v)) : N(v);
// Flatten a roll-up value to { "countSum": 123, "x.y": 4 } – field names vary, the app picks what it needs.
function flat(o, pre = "", out = {}) {
  if (!o || typeof o !== "object") return out;
  for (const [k, v] of Object.entries(o)) {
    const key = pre ? pre + "." + k : k;
    if (Array.isArray(v)) v.forEach((x, i) => { const tag = x && (x.heartRateZoneType || x.heartRateZone || x.activityLevel || x.activityLevelType || x.type); flat(x, key + "." + (tag || i), out); });
    else if (v && typeof v === "object") flat(v, key, out);
    else if (typeof v === "string" && /^-?\d+(\.\d+)?s$/.test(v)) out[key] = secs(v);
    else if (N(v) != null && typeof v !== "boolean") out[key] = N(v);
    else if (typeof v === "string") out[key] = v;
  }
  return out;
}
async function gpost(tok, path, body) {
  const r = await fetch(API + path, { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { s: r.status, j: await r.json().catch(() => ({})) };
}
const errOf = r => r.j.error?.message?.slice(0, 120) || "HTTP " + r.s;
async function listAll(tok, type, filter, size, max = 4) {
  let pt = "", out = [], n = 0, err = null;
  do {
    const r = await gget(tok, `/dataTypes/${type}/dataPoints?pageSize=${size}${filter ? "&filter=" + encodeURIComponent(filter) : ""}${pt ? "&pageToken=" + encodeURIComponent(pt) : ""}`);
    if (r.s !== 200) { err = errOf(r); break; }
    out.push(...(r.j.dataPoints || [])); pt = r.j.nextPageToken || ""; n++;
  } while (pt && n < max);
  return { pts: out, err };
}
// Daily roll-ups: { date: flatValues }
async function daily(tok, type, from, to) {
  const lim = ["heart-rate", "active-minutes", "total-calories", "calories-in-heart-rate-zone"].includes(type) ? 14 : 90, res = {};
  const chunks = []; for (let a = from; a < to; a = addD(a, lim)) chunks.push([a, addD(a, lim) < to ? addD(a, lim) : to]);
  const rs = await Promise.all(chunks.map(([a, b]) => gpost(tok, `/dataTypes/${type}/dataPoints:dailyRollUp`, { range: { start: civ(a), end: civ(b) }, windowSizeDays: 1, pageSize: lim })));
  for (const r of rs) {
    if (r.s !== 200) return { err: errOf(r) };
    for (const p of r.j.rollupDataPoints || []) {
      const d = ymdOf(p.civilStartTime?.date || p.civilStartTime), v = Object.entries(p).find(([k]) => !/^civil/.test(k));
      if (d && v) res[d] = flat(v[1]);
    }
  }
  return { res };
}
// Today in 15-min (heart rate) or 1-hour (steps) buckets
async function intraday(tok, type, startIso, win) {
  const r = await gpost(tok, `/dataTypes/${type}/dataPoints:rollUp`, { range: { startTime: startIso, endTime: new Date().toISOString() }, windowSize: win + "s", pageSize: 200 });
  if (r.s !== 200) return { err: errOf(r) };
  return { res: (r.j.rollupDataPoints || []).map(p => { const v = Object.entries(p).find(([k]) => !/Time$/.test(k)); return [p.startTime, v ? flat(v[1]) : {}]; }) };
}
// Midnight today in your time zone, as a UTC timestamp
function midnight(tz) {
  const now = new Date(), d = day(now.toISOString(), tz);
  const off = new Date(now.toLocaleString("en-US", { timeZone: tz })) - new Date(now.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(Date.parse(d + "T00:00:00Z") - off).toISOString();
}

async function sync(tok, tz, days) {
  const to = addD(day(new Date().toISOString(), tz), 1), from = addD(to, -days), errs = {}, out = { from, to: addD(to, -1), days: {} };
  const put = (d, k, v) => { if (d && v != null) (out.days[d] ||= {})[k] = v; };
  const ROLL = ["steps", "distance", "total-calories", "active-energy-burned", "active-zone-minutes", "active-minutes", "heart-rate",
    "sedentary-period", "time-in-heart-rate-zone", "swim-lengths-data"];
  const DAILY = { "daily-resting-heart-rate": v => ({ rhr: N(v.beatsPerMinute) }),
    "daily-heart-rate-variability": v => ({ hrv: N(v.averageHeartRateVariabilityMilliseconds), hrvDeep: N(v.deepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds), nremHr: N(v.nonRemHeartRateBeatsPerMinute) }),
    "daily-oxygen-saturation": v => ({ spo2: N(v.averagePercentage), spo2Lo: N(v.lowerBoundPercentage), spo2Hi: N(v.upperBoundPercentage) }),
    "daily-respiratory-rate": v => ({ br: N(v.breathsPerMinute) }),
    "daily-sleep-temperature-derivations": v => ({ temp: N(v.nightlyTemperatureCelsius), tempBase: N(v.baselineTemperatureCelsius) }),
    "daily-heart-rate-zones": v => ({ zones: (v.heartRateZones || []).map(z => [z.heartRateZoneType, N(z.minBeatsPerMinute), N(z.maxBeatsPerMinute)]) }) };
  const mid = midnight(tz);
  const [roll, dl, sl, ex, wt, ht, hrT, stT, dev] = await Promise.all([
    Promise.all(ROLL.map(t => daily(tok, t, from, to))),
    // Google rejects a date filter on these daily types, so take the newest days instead (newest first).
    Promise.all(Object.keys(DAILY).map(t => listAll(tok, t, "", days + 3, 1))),
    listAll(tok, "sleep", `sleep.interval.civil_end_time >= "${from}"`, 25, 3),
    listAll(tok, "exercise", `exercise.interval.civil_start_time >= "${from}"`, 25, 3),
    listAll(tok, "weight", "", 60, 1),
    listAll(tok, "height", "", 1, 1),
    intraday(tok, "heart-rate", mid, 900),
    intraday(tok, "steps", mid, 3600),
    gget(tok, "/pairedDevices")]);
  ROLL.forEach((t, i) => { const r = roll[i]; if (r.err) errs[t] = r.err; else for (const [d, v] of Object.entries(r.res)) put(d, "r_" + camel(t), v); });
  Object.entries(DAILY).forEach(([t, f], i) => {
    const r = dl[i]; if (r.err) { errs[t] = r.err; return; }
    for (const dp of r.pts) { const v = val(dp, t), d = ymdOf(v.date); if (d) for (const [k, x] of Object.entries(f(v))) put(d, k, x); }
  });
  if (sl.err) errs.sleep = sl.err;
  out.sleep = sl.pts.map(dp => {
    const v = val(dp, "sleep"), iv = v.interval || {}, sm = v.summary || {}, st = {};
    for (const x of sm.stagesSummary || []) if (x.type) st[x.type] = N(x.minutes);
    const t0 = Date.parse(iv.startTime);
    return { end: (iv.civilEndTime ? ymdOf(iv.civilEndTime.date) : null) || day(iv.endTime, tz), start: iv.startTime, stop: iv.endTime, type: v.type,
      nap: !!v.metadata?.nap, main: v.metadata?.mainSleep !== false, asleep: N(sm.minutesAsleep), awake: N(sm.minutesAwake), inBed: N(sm.minutesInSleepPeriod),
      toSleep: N(sm.minutesToFallAsleep), afterWake: N(sm.minutesAfterWakeUp), stages: st,
      tl: (v.stages || []).map(x => [x.type?.[0], Math.round((Date.parse(x.startTime) - t0) / 6e4), Math.round((Date.parse(x.endTime) - Date.parse(x.startTime)) / 6e4)]) };
  }).filter(s => s.start);
  if (ex.err) errs.exercise = ex.err;
  out.ex = ex.pts.filter(dp => !/^MyFit /.test(val(dp, "exercise").displayName || "")).map(dp => {
    const v = val(dp, "exercise"), iv = v.interval || {}, m = v.metricsSummary || {}, z = m.heartRateZoneDurations || {};
    const fm = flat(m), fk = (re, not) => { const k = Object.keys(fm).find(k => re.test(k) && !(not && not.test(k)) && typeof fm[k] === "number"); return k ? fm[k] : null; };
    return { laps: fk(/length|lap/i, /pool|millimet/i), pool: fk(/pool/i), hrMax: fk(/max.*heart|heart.*max/i), start: iv.startTime, stop: iv.endTime, type: v.exerciseType, name: v.displayName || "", dur: secs(v.activeDuration),
      kcal: N(m.caloriesKcal), km: N(m.distanceMillimeters) != null ? N(m.distanceMillimeters) / 1e6 : null, steps: N(m.steps), hr: N(m.averageHeartRateBeatsPerMinute),
      azm: N(m.activeZoneMinutes), pace: N(m.averagePaceSecondsPerMeter), elev: N(m.elevationGainMillimeters) != null ? N(m.elevationGainMillimeters) / 1000 : null,
      zones: [secs(z.lightTime), secs(z.moderateTime), secs(z.vigorousTime), secs(z.peakTime)] };
  }).filter(e => e.start);
  if (wt.err) errs.weight = wt.err;
  out.weight = wt.pts.map(dp => { const v = val(dp, "weight"), t = v.sampleTime || {}; return [t.civilTime ? ymdOf(t.civilTime.date) : day(t.physicalTime, tz), N(v.weightGrams) / 1000]; }).filter(x => x[0] && x[1]);
  const h = ht.pts[0] && val(ht.pts[0], "height"); out.heightCm = h ? N(h.heightMillimeters) / 10 : null;
  if (hrT.err) errs.hrToday = hrT.err; else out.hrToday = hrT.res;
  if (stT.err) errs.stepsToday = stT.err; else out.stepsToday = stT.res;
  out.devices = dev.s === 200 ? (dev.j.pairedDevices || []).map(d => flat(d)) : [];
  out.errs = errs; out.at = Date.now();
  return out;
}

const MAPHOST = /(^|\.)(google\.[a-z.]+|goo\.gl|g\.co)$/i;
function mapCoords(t) {
  t = decodeURIComponent(t || "");
  let m = t.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || t.match(/[?&](?:q|ll|query|center|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || t.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || t.match(/\[null,null,(-?\d+\.\d+),(-?\d+\.\d+)\]/);
  return m ? { lat: +m[1], lon: +m[2] } : null;
}
async function mapGeocode(q) {
  if (!q) return null;
  try {
    const r = await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=au&q=" + encodeURIComponent(q), { headers: { "User-Agent": "workout-sync/1.0 (personal fitness app)" } });
    const j = await r.json(); return j[0] ? { lat: +j[0].lat, lon: +j[0].lon } : null;
  } catch (e) { return null; }
}
async function mapLink(link) {
  let url, name;
  try { url = new URL(link.trim()); } catch (e) { return { error: "That isn't a link" }; }
  const H = { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", "Accept-Language": "en-AU,en", "Cookie": "CONSENT=YES+cb; SOCS=CAI" };
  for (let i = 0; i < 8; i++) {
    if (/consent\.google/.test(url.hostname) && url.searchParams.get("continue")) { url = new URL(url.searchParams.get("continue")); continue; }
    if (!MAPHOST.test(url.hostname)) return { error: "Please paste a Google Maps link" };
    name = name || (url.pathname.match(/\/place\/([^/]+)/) || [])[1]?.replace(/\+/g, " ") || url.searchParams.get("q") || url.searchParams.get("query") || undefined;
    try { name = name && decodeURIComponent(name); } catch (e) {}
    const c = mapCoords(url.href);
    if (c && !/goo\.gl$/.test(url.hostname)) return { ...c, url: url.href, name };
    const r = await fetch(url.href, { redirect: "manual", headers: H });
    const loc = r.headers.get("Location");
    if (loc) { url = new URL(loc, url); continue; }
    const html = r.ok ? await r.text() : "";
    let c2 = mapCoords(html);
    const st = html.match(/APP_INITIALIZATION_STATE=\[\[\[-?[\d.]+,(-?\d+\.\d+),(-?\d+\.\d+)\]/);
    if (!c2 && st) c2 = { lat: +st[2], lon: +st[1] };
    name = name || (html.match(/<meta[^>]+(?:property|itemprop)="(?:og:title|name)"[^>]+content="([^"]+)"/) || [])[1]?.replace(/ · Google Maps$| - Google Maps$/, "");
    if (c2 && !(c2.lat === 0 && c2.lon === 0)) return { ...c2, url: url.href, name };
    const g = await mapGeocode(name);
    return g ? { ...g, url: url.href, name, approx: 1 } : { error: "No location found in that link", url: url.href, name };
  }
  return { error: "Too many redirects" };
}

// Backups kept: the newest 10, plus the newest of each day for 60 days.
async function bkList(env) {
  const out = []; let cursor;
  do { const r = await env.GH.list({ prefix: "bk:", cursor }); out.push(...r.keys.map(k => ({ id: k.name, ...(k.metadata || {}) }))); cursor = r.list_complete ? null : r.cursor; } while (cursor);
  return out.map(b => ({ ...b, t: b.t || +b.id.slice(3) })).sort((a, b) => b.t - a.t);
}
async function bkPrune(env) {
  const l = await bkList(env), keep = new Set(l.slice(0, 10).map(b => b.id)), days = new Set(), old = Date.now() - 60 * 864e5;
  for (const b of l) { const d = new Date(b.t + 11 * 36e5).toISOString().slice(0, 10); if (b.t >= old && !days.has(d)) { days.add(d); keep.add(b.id); } }
  const del = l.filter(b => !keep.has(b.id)); for (const b of del) await env.GH.delete(b.id);
  return del.length;
}


// ---------- Phase 9: one-tap Sync with MyFit Insights (Claude connector) ----------
// /mcp/<key> is a small MCP server for the "MyFit" connector in Claude. The key lives in KV "mcpkey" and is made by the app
// (Settings → Cloud Backup → Connect Claude, which calls /api/mcp-setup with the app key). Everything it hands out is the
// same locked copy the app uploads: Claude and the server never see your password or your data unlocked.
// Changes sent back from MyFit Insights are locked on your device too, stored as KV "in:<time>", and wait in the app.
const PART = 500000;
// Phase 12: live Fitbit reading for Claude. Off until the user turns it on in MyFit (KV "live" = "1"). Nothing read here is stored; only the time of the last read ("liveat").
const pk = (o, re, not) => { if (!o) return null; const k = Object.keys(o).find(k => re.test(k) && (!not || !not.test(k)) && typeof o[k] === "number"); return k ? o[k] : null; };
const rd1 = (v, p = 0) => v == null || !isFinite(v) ? null : Math.round(v * 10 ** p) / 10 ** p;
const LZN = /FAT_BURN|CARDIO|PEAK|LIGHT|MODERATE|VIGOROUS|fatBurn/i;
function liveDay(d) {
  const mm = pk(d.r_distance, /sum/i) ?? pk(d.r_distance, /millimeters/i), az = d.r_activeZoneMinutes, h = d.r_heartRate;
  const azm = az ? pk(az, /sum/i, LZN) ?? (Object.entries(az).filter(([k, v]) => typeof v === "number" && /sum|minutes/i.test(k)).reduce((s, [, v]) => s + v, 0) || null) : null;
  const o = { steps: rd1(pk(d.r_steps, /sum/i) ?? pk(d.r_steps, /count/i)), km: rd1(mm != null ? mm / 1e6 : null, 1), kcal: rd1(pk(d.r_totalCalories, /sum/i) ?? pk(d.r_totalCalories, /kcal/i)), zoneMin: rd1(azm),
    hrAvg: rd1(h && (pk(h, /(avg|average|mean)$/i) ?? pk(h, /avg|mean/i))), hrMin: rd1(pk(h, /(min|minimum)$/i)), hrMax: rd1(pk(h, /(max|maximum)$/i)), restingHr: rd1(d.rhr), hrv: rd1(d.hrv, 1), spo2: rd1(d.spo2, 1), breaths: rd1(d.br, 1), skinTempDiff: d.temp != null && d.tempBase != null ? rd1(d.temp - d.tempBase, 1) : null };
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null));
}
async function liveRead(env, a) {
  if (await env.GH.get("live") !== "1") throw new Error("Live Fitbit reading is off. The user can turn it on in MyFit: Settings, Claude & Cloud, Let Claude Read Fitbit.");
  const tok = await access(env); if (!tok) throw new Error("The Google Health sign-in has expired. The user must open MyFit and tap Reconnect Google. Do not present older data as current.");
  let tz = String(a.tz || "Australia/Sydney"); try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { tz = "Australia/Sydney"; }
  const r = await sync(tok, tz, Math.max(2, Math.min(Math.round(+a.days) || 3, 14))), loc = t => t ? new Date(t).toLocaleString("en-AU", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null;
  await env.GH.put("liveat", String(Date.now()));
  return { readAt: loc(Date.now()), tz, from: r.from, to: r.to, note: "Straight from Google Health. The band must have synced to the phone, so last night or today can be missing; missing is not zero. Today is a part day. Gym sets and kg are not here.",
    days: Object.fromEntries(Object.entries(r.days).filter(([d]) => d >= r.from && d <= r.to).sort(([x], [y]) => x < y ? 1 : -1).map(([d, v]) => [d, liveDay(v)])),
    sleep: r.sleep.filter(s => s.end >= r.from).sort((x, y) => String(y.start).localeCompare(String(x.start))).map(s => ({ night: s.end, nap: s.nap || undefined, bed: loc(s.start), wake: loc(s.stop), asleepMin: s.asleep, awakeMin: s.awake, toSleepMin: s.toSleep, stages: s.stages })),
    exercise: r.ex.sort((x, y) => String(y.start).localeCompare(String(x.start))).slice(0, 30).map(e => ({ start: loc(e.start), type: e.type, name: e.name || undefined, min: e.start && e.stop ? rd1((Date.parse(e.stop) - Date.parse(e.start)) / 6e4) : null, km: rd1(e.km, 2), hr: rd1(e.hr), kcal: rd1(e.kcal), zoneMin: rd1(e.azm) })),
    weight: r.weight.sort((x, y) => x[0] < y[0] ? 1 : -1).slice(0, 5), failed: Object.keys(r.errs) };
}
const MCP_TOOLS = [
  { name: "myfit_latest", description: "Newest locked (encrypted) MyFit backup: id, time, size and number of parts. Unlocking needs the user's backup password on their device.", inputSchema: { type: "object", properties: {} } },
  { name: "myfit_part", description: "One part of a locked MyFit backup, as text. Join parts 0..n-1 in order to get the locked JSON.", inputSchema: { type: "object", properties: { id: { type: "string" }, i: { type: "integer", minimum: 0 } }, required: ["id", "i"] } },
  { name: "myfit_send", description: "Send changes (already locked with the user's backup password) to the MyFit app, where they wait until the user taps Apply.", inputSchema: { type: "object", properties: { locked: { type: "object", description: "Locked JSON {v,it,salt,iv,gz,data}" }, n: { type: "integer", description: "Number of changes" } }, required: ["locked"] } },
  { name: "myfit_inbox", description: "Changes waiting in the MyFit app (times and counts only).", inputSchema: { type: "object", properties: {} } },
  { name: "myfit_meal", description: "Add, correct or remove meals in the MyFit food page. Send only meals the user ate and confirmed. Not locked: meals wait readable on the user's own server until the app collects them. The same id replaces a meal; del:true removes it. targets sets daily food targets.",
    inputSchema: { type: "object", properties: {
      meals: { type: "array", maxItems: 40, items: { type: "object", required: ["id", "d", "t", "name"], properties: {
        id: { type: "string", description: "Stable id, YYYY-MM-DD-HHMM of when it was eaten; add -2 for a second meal at that time" }, d: { type: "string", description: "Local date YYYY-MM-DD" }, t: { type: "string", description: "Local time HH:MM, or empty if unknown" },
        name: { type: "string" }, type: { type: "string", enum: ["breakfast", "lunch", "dinner", "snack", "drink"] },
        foods: { type: "array", items: { type: "object", properties: { n: { type: "string" }, q: { type: "string" } }, required: ["n"] } },
        kcal: { type: "number" }, lo: { type: "number" }, hi: { type: "number" }, p: { type: "number", description: "Protein g" }, c: { type: "number", description: "Carbs g" }, su: { type: "number", description: "Sugar g" },
        fi: { type: "number", description: "Fibre g" }, f: { type: "number", description: "Fat g" }, sf: { type: "number", description: "Saturated fat g" }, na: { type: "number", description: "Salt g" },
        sure: { type: "string" }, note: { type: "string" }, del: { type: "boolean" } } } },
      targets: { type: "object", description: "Daily targets. Leave out any that are not set.", properties: { kLo: { type: "number" }, kHi: { type: "number" }, p: { type: "number" }, sf: { type: "number" }, na: { type: "number" }, fi: { type: "number" } } } } } },
  { name: "myfit_live", description: "Read the user's newest Fitbit data straight from Google Health, without opening the MyFit app: sleep, resting heart rate, HRV, SpO2, breathing, steps, zone minutes, calories, exercise. Use for questions about today, last night or this week. Works only while the user has it switched on in MyFit.", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { days: { type: "integer", minimum: 2, maximum: 14, description: "How many days back, default 3" }, tz: { type: "string", description: "IANA time zone, default Australia/Sydney" } } } },
  { name: "myfit_review", description: "Show a short written review from the user's MyFit health team on the Insights page. Newest per author is shown. Not locked while it waits on the user's own server: never include blood test numbers, medicine names, a diagnosis or anyone's name; the app shows its own numbers beside it.",
    inputSchema: { type: "object", required: ["by", "d", "main"], properties: { by: { type: "string", enum: ["doctor", "nutritionist", "trainer", "manager"] }, d: { type: "string", description: "Date of the data used, YYYY-MM-DD" }, main: { type: "string", description: "The main point, one or two sentences" },
      points: { type: "array", maxItems: 6, items: { type: "object", required: ["s", "h"], properties: { s: { type: "string", enum: ["good", "watch", "note"] }, h: { type: "string" }, b: { type: "string" } } } }, ask: { type: "array", maxItems: 4, items: { type: "string" }, description: "Questions for the GP" }, sure: { type: "string" } } } },
  { name: "myfit_meals_waiting", description: "Meals sent but not yet collected by the MyFit app (times and counts only).", inputSchema: { type: "object", properties: {} } }];
// Phase 12: food page. Meals wait in KV "fd:<time>-<random>" (60 days) until the app collects them, then they are deleted here.
const FD_N = ["kcal", "lo", "hi", "p", "c", "su", "fi", "f", "sf", "na"];
const fdTxt = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const fdNum = (o, ks, max = 20000) => { const r = {}; for (const k of ks) { const v = o?.[k]; if (v == null || v === "") continue; if (typeof v !== "number" || !isFinite(v) || v < 0 || v > max) throw new Error("Bad number for " + k); r[k] = Math.round(v * 10) / 10; } return r; };
function fdMeal(m, u) {
  const id = fdTxt(m?.id, 40); if (!/^\d{4}-\d\d-\d\d-[\w-]{1,28}$/.test(id)) throw new Error("Bad meal id");
  if (m.del === true) return { id, del: 1, u };
  if (!/^\d{4}-\d\d-\d\d$/.test(m.d || "") || isNaN(Date.parse(m.d))) throw new Error("Bad date"); if (m.t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(m.t)) throw new Error("Bad time");
  const name = fdTxt(m.name, 90); if (!name) throw new Error("Meal name missing");
  return { id, u, d: m.d, t: m.t || "", name, type: ["breakfast", "lunch", "dinner", "snack", "drink"].includes(m.type) ? m.type : "snack",
    foods: (Array.isArray(m.foods) ? m.foods : []).slice(0, 20).map(x => ({ n: fdTxt(x?.n, 80), q: fdTxt(x?.q, 60) })).filter(x => x.n), ...fdNum(m, FD_N), sure: fdTxt(m.sure, 30), note: fdTxt(m.note, 300) };
}
async function fdList(env) { const r = await env.GH.list({ prefix: "fd:" }); return r.keys.map(k => ({ id: k.name, ...(k.metadata || {}) })).sort((a, b) => a.t - b.t); }
async function inList(env) { const r = await env.GH.list({ prefix: "in:" }); return r.keys.map(k => ({ id: k.name, ...(k.metadata || {}) })).sort((a, b) => b.t - a.t); }
async function mcpTool(env, name, a) {
  if (name === "myfit_latest") {
    const l = (await bkList(env)).sort((x, y) => (y.t || 0) - (x.t || 0)); if (!l.length) throw new Error("No cloud backup yet. Turn on Cloud Backup in MyFit.");
    const b = l[0]; return { id: b.id, t: b.t, size: b.size, parts: Math.ceil((b.size || 1) / PART), dev: b.dev || "" };
  }
  if (name === "myfit_part") {
    const id = String(a.id || ""); if (!/^bk:\d+$/.test(id)) throw new Error("Bad id");
    const b = await env.GH.get(id); if (!b) throw new Error("Backup not found");
    const i = Math.max(0, a.i | 0), n = Math.ceil(b.length / PART); if (i >= n) throw new Error("No such part");
    return { i, n, d: b.slice(i * PART, (i + 1) * PART) };
  }
  if (name === "myfit_send") {
    const o = a.locked; if (!o || o.v !== 1 || !o.data || !o.iv || !o.salt) throw new Error("Changes must be locked first");
    const body = JSON.stringify(o); if (body.length > 1e6) throw new Error("Too large");
    const t = Date.now(), id = "in:" + t; await env.GH.put(id, body, { metadata: { t, n: a.n | 0 }, expirationTtl: 60 * 864e2 });
    return { ok: true, id, t };
  }
  if (name === "myfit_inbox") return { list: await inList(env) };
  if (name === "myfit_meal") {
    const t = Date.now(), L = Array.isArray(a.meals) ? a.meals : []; if (L.length > 40) throw new Error("Send 40 meals or fewer at a time");
    const meals = L.map(m => fdMeal(m, t)), targets = a.targets ? { ...fdNum(a.targets, ["kLo", "kHi", "p", "sf", "na", "fi"]), u: t } : null;
    if (!meals.length && !targets) throw new Error("Nothing to send");
    const id = "fd:" + t + "-" + rnd().slice(0, 6); await env.GH.put(id, JSON.stringify({ meals, targets }), { metadata: { t, n: meals.length }, expirationTtl: 60 * 864e2 });
    return { ok: true, id, meals: meals.length, targets: !!targets };
  }
  if (name === "myfit_live") return liveRead(env, a);
  if (name === "myfit_review") {
    const t = Date.now(); if (!["doctor", "nutritionist", "trainer", "manager"].includes(a.by)) throw new Error("Bad author"); if (!/^\d{4}-\d\d-\d\d$/.test(a.d || "") || isNaN(Date.parse(a.d))) throw new Error("Bad date");
    const main = fdTxt(a.main, 400); if (!main) throw new Error("Main point missing");
    const review = { by: a.by, d: a.d, u: t, main, points: (Array.isArray(a.points) ? a.points : []).slice(0, 6).map(x => ({ s: ["good", "watch", "note"].includes(x?.s) ? x.s : "note", h: fdTxt(x?.h, 90), b: fdTxt(x?.b, 260) })).filter(x => x.h), ask: (Array.isArray(a.ask) ? a.ask : []).slice(0, 4).map(x => fdTxt(x, 200)).filter(Boolean), sure: fdTxt(a.sure, 160) };
    const id = "fd:" + t + "-" + rnd().slice(0, 6); await env.GH.put(id, JSON.stringify({ meals: [], review }), { metadata: { t, n: 0, by: a.by }, expirationTtl: 60 * 864e2 });
    return { ok: true, id };
  }
  if (name === "myfit_meals_waiting") return { list: await fdList(env) };
  throw new Error("Unknown tool");
}
async function mcp(req, env) {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  let m; try { m = await req.json(); } catch { return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 }); }
  const one = async q => {
    if (q.id === undefined) return null; // notification
    const ok = result => ({ jsonrpc: "2.0", id: q.id, result });
    if (q.method === "initialize") return ok({ protocolVersion: q.params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "MyFit", version: "1.0.0" } });
    if (q.method === "ping") return ok({});
    if (q.method === "tools/list") return ok({ tools: MCP_TOOLS });
    if (q.method === "tools/call") {
      try { const r = await mcpTool(env, q.params?.name, q.params?.arguments || {}); return ok({ content: [{ type: "text", text: JSON.stringify(r) }], structuredContent: r }); }
      catch (e) { return ok({ content: [{ type: "text", text: String(e.message || e) }], isError: true }); }
    }
    return { jsonrpc: "2.0", id: q.id, error: { code: -32601, message: "Method not found" } };
  };
  const out = Array.isArray(m) ? (await Promise.all(m.map(one))).filter(Boolean) : await one(m);
  if (!out || (Array.isArray(out) && !out.length)) return new Response(null, { status: 202 });
  return Response.json(out, { headers: { "Cache-Control": "no-store" } });
}

// ---------- Phase 10: Claude Data Copy (your own Google Drive) ----------
// Separate sign-in from Google Health (KV "dtok"), scope drive.file only: it can touch just the files it made.
// Optional secrets DRIVE_CLIENT_ID / DRIVE_CLIENT_SECRET (own Google project, published, so the sign-in does not end weekly).
// The text passes through to Drive and is not stored here.
const DFILES = ["MyFit health.txt", "MyFit workouts.txt", "MyFit checkups.txt"], DFOLDER = "MyFit data";
const dcli = env => env.DRIVE_CLIENT_ID ? { client_id: env.DRIVE_CLIENT_ID, client_secret: env.DRIVE_CLIENT_SECRET } : { client_id: env.CLIENT_ID, client_secret: env.CLIENT_SECRET };
async function daccess(env) {
  const t = await env.GH.get("dtok", "json"); if (!t || t.expired) return null;
  if (t.access && t.exp > Date.now() + 60000) return t;
  const { ok, j } = await tokenCall(env, { ...dcli(env), grant_type: "refresh_token", refresh_token: t.refresh });
  if (!ok) { if (j.error === "invalid_grant") { t.expired = Date.now(); await env.GH.put("dtok", JSON.stringify(t)); return null; } throw new Error("Google Drive is busy, try again"); }
  t.access = j.access_token; t.exp = Date.now() + (j.expires_in || 3600) * 1000; await env.GH.put("dtok", JSON.stringify(t)); return t;
}
async function dcall(t, path, o = {}) {
  const r = await fetch("https://www.googleapis.com" + path, { ...o, headers: { Authorization: "Bearer " + t.access, ...(o.headers || {}) } });
  return { ok: r.ok, s: r.status, j: await r.json().catch(() => ({})) };
}
const dfail = r => { throw new Error("Google Drive: " + String(r.j.error?.message || "error " + r.s).slice(0, 60)); };
// A file or folder still there and not in the bin?
async function dalive(t, id) { if (!id) return false; const r = await dcall(t, `/drive/v3/files/${id}?fields=trashed`); if (r.ok) return !r.j.trashed; if (r.s === 404) return false; dfail(r); }
async function dput(env, t, o) {
  if (t.fresh && o.fresh < t.fresh) return { older: true };
  t.ids = t.ids || {};
  if (!(await dalive(t, t.folder))) {
    const r = await dcall(t, "/drive/v3/files?fields=id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: DFOLDER, mimeType: "application/vnd.google-apps.folder" }) });
    if (!r.ok) dfail(r); t.folder = r.j.id; t.ids = {}; await env.GH.put("dtok", JSON.stringify(t));
  }
  let size = 0;
  for (const n of DFILES) {
    const c = o.files[n], id = t.ids[n];
    if (c == null) { if (id) { const r = await dcall(t, `/drive/v3/files/${id}`, { method: "DELETE" }); if (!r.ok && r.s !== 404) dfail(r); delete t.ids[n]; } continue; }
    const live = await dalive(t, id), b = "myfit" + rnd();
    const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(live ? { name: n } : { name: n, parents: [t.folder] })}\r\n--${b}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${c}\r\n--${b}--`;
    const r = await dcall(t, `/upload/drive/v3/files${live ? "/" + id : ""}?uploadType=multipart&fields=id`, { method: live ? "PATCH" : "POST", headers: { "Content-Type": "multipart/related; boundary=" + b }, body });
    if (!r.ok) dfail(r); t.ids[n] = r.j.id; size += c.length; await env.GH.put("dtok", JSON.stringify(t));
  }
  t.fresh = o.fresh; await env.GH.put("dtok", JSON.stringify(t)); return { ok: true, t: Date.now(), size };
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url), p = u.pathname;
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Max-Age": "86400" } });
    if (p === "/") return new Response("Workout sync server is running.", { headers: { "Content-Type": "text/plain" } });

    // Google sends you back here after you allow access.
    if (p === "/auth/callback") {
      const st = u.searchParams.get("state"), code = u.searchParams.get("code");
      if (u.searchParams.get("error")) return page("Not connected", "Google sign-in was cancelled.");
      if (!st || !(await env.GH.get("st:" + st))) return page("Link expired", "Please tap Connect Google again in the app.");
      await env.GH.delete("st:" + st);
      const { ok, j } = await tokenCall(env, { grant_type: "authorization_code", code, redirect_uri: u.origin + "/auth/callback" });
      if (!ok || !j.refresh_token) return page("Not connected", "Google did not return a sign-in key (" + (j.error_description || j.error || "no refresh token") + "). Please try again.");
      await env.GH.put("tok", JSON.stringify({ refresh: j.refresh_token, access: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000, scope: j.scope || "", since: Date.now() }));
      return page("Connected ✓", "Google Health is linked to your Workout app. Go back to the app to test it.");
    }

    // Google Drive sign-in for the Claude Data Copy (Phase 10)
    if (p === "/drive/callback") {
      const st = u.searchParams.get("state"), code = u.searchParams.get("code");
      if (u.searchParams.get("error")) return page("Not connected", "Google sign-in was cancelled.");
      if (!st || !(await env.GH.get("dst:" + st))) return page("Link expired", "Please tap Connect Google Drive again in the app.");
      await env.GH.delete("dst:" + st);
      const { ok, j } = await tokenCall(env, { ...dcli(env), grant_type: "authorization_code", code, redirect_uri: u.origin + "/drive/callback" });
      if (!ok || !j.refresh_token) return page("Not connected", "Google did not return a sign-in key. Please try again.");
      if (!(j.scope || "").includes("drive.file")) return page("Not connected", "Drive access was not ticked. Please try again and tick the Google Drive box.");
      const t = { refresh: j.refresh_token, access: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000, since: Date.now() };
      const a = await dcall(t, "/drive/v3/about?fields=user(emailAddress)"); t.email = a.j.user?.emailAddress || "";
      const old = await env.GH.get("dtok", "json"); if (old && old.email && old.email === t.email) { t.folder = old.folder; t.ids = old.ids; t.fresh = old.fresh; }
      await env.GH.put("dtok", JSON.stringify(t));
      return page("Connected ✓", "Google Drive is linked to MyFit. Go back to the app: the first copy is made when you open it.", "drive");
    }

    // MyFit connector for Claude (Phase 9)
    if (p.startsWith("/mcp/")) { const k = await env.GH.get("mcpkey"); if (!k || p !== "/mcp/" + k) return new Response("Not found", { status: 404 }); return mcp(req, env); }

    if (!keyOk(req, env)) return json({ error: "Wrong app key" }, 401);
    const tz = u.searchParams.get("tz") || "Australia/Sydney";

    // Encrypted cloud backup (Phase 5a) – works even when Google is not connected
    if (p === "/api/backups") return json({ list: await bkList(env) });
    if (p === "/api/backup" && req.method === "PUT") {
      const body = await req.text();
      let o = null; try { o = JSON.parse(body); } catch {}
      if (!o || o.v !== 1 || !o.data || !o.iv || !o.salt) return json({ error: "Not a locked backup" }, 400);
      if (body.length > 24e6) return json({ error: "Backup too large" }, 413);
      const t = Date.now(), id = "bk:" + t;
      await env.GH.put(id, body, { metadata: { t, size: body.length, dev: String(o.dev || "").slice(0, 20) } });
      return json({ ok: true, id, t, size: body.length, pruned: await bkPrune(env) });
    }
    if (p === "/api/backup") {
      const id = u.searchParams.get("id") || ""; if (!/^bk:\d+$/.test(id)) return json({ error: "Bad id" }, 400);
      const b = await env.GH.get(id); if (!b) return json({ error: "Backup not found" }, 404);
      return new Response(b, { headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    }

    // Phase 9: connector link + changes from MyFit Insights
    if (p === "/api/mcp-setup" && req.method === "POST") {
      let k = await env.GH.get("mcpkey"); if (!k || u.searchParams.get("new") === "1") { k = rnd(); await env.GH.put("mcpkey", k); }
      return json({ url: u.origin + "/mcp/" + k });
    }
    if (p === "/api/inbox" && req.method === "GET") {
      const l = await inList(env); const out = [];
      for (const x of l.slice(0, 10)) { const b = await env.GH.get(x.id); if (b) out.push({ ...x, locked: JSON.parse(b) }); }
      return json({ list: out });
    }
    if (p === "/api/inbox/done" && req.method === "POST") {
      const id = u.searchParams.get("id") || ""; if (!/^in:\d+$/.test(id)) return json({ error: "Bad id" }, 400);
      await env.GH.delete(id); return json({ ok: true });
    }

    // Phase 12: switch for live Fitbit reading (app key needed)
    if (p === "/api/live") {
      if (req.method === "POST") { if (u.searchParams.get("on") === "1") await env.GH.put("live", "1"); else await env.GH.delete("live"); }
      return json({ on: await env.GH.get("live") === "1", last: +(await env.GH.get("liveat")) || null });
    }
    // Phase 12: meals from Claude
    if (p === "/api/food" && req.method === "GET") {
      const out = []; for (const x of (await fdList(env)).slice(0, 40)) { const b = await env.GH.get(x.id); if (b) out.push({ id: x.id, ...JSON.parse(b) }); }
      return json({ list: out });
    }
    if (p === "/api/food/done" && req.method === "POST") {
      const id = u.searchParams.get("id") || ""; if (!/^fd:\d+-[\w-]+$/.test(id)) return json({ error: "Bad id" }, 400);
      await env.GH.delete(id); return json({ ok: true });
    }

    // Phase 10: Claude Data Copy
    if (p === "/drive/start" && req.method === "POST") {
      const st = rnd(); await env.GH.put("dst:" + st, "1", { expirationTtl: 600 });
      return json({ url: "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id: dcli(env).client_id, redirect_uri: u.origin + "/drive/callback", response_type: "code",
        access_type: "offline", prompt: "consent select_account", scope: "https://www.googleapis.com/auth/drive.file", state: st }) });
    }
    if (p === "/drive/status" || p === "/drive/off" || p === "/api/drive") {
      try {
        const raw = await env.GH.get("dtok", "json"), t = raw && await daccess(env);
        if (p === "/drive/status") return json({ connected: !!t, expired: !!raw && !t, email: raw?.email || "" });
        if (p === "/drive/off" && req.method === "POST") {
          if (raw && !t) return json({ error: "Drive sign-in expired. Reconnect first, then delete the copy" }, 409);
          if (t) {
            for (const id of Object.values(t.ids || {})) { const r = await dcall(t, `/drive/v3/files/${id}`, { method: "DELETE" }); if (!r.ok && r.s !== 404) dfail(r); }
            await fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(t.refresh), { method: "POST" }).catch(() => {});
          }
          await env.GH.delete("dtok"); return json({ ok: true });
        }
        if (p === "/api/drive" && req.method === "PUT") {
          if (!t) return json({ error: "Drive sign-in expired. Tap Reconnect" }, 409);
          const body = await req.text(); if (body.length > 3e6) return json({ error: "Copy too large" }, 413);
          let o = null; try { o = JSON.parse(body); } catch {}
          if (!o?.files || typeof o.fresh !== "number" || DFILES.some(n => o.files[n] != null && typeof o.files[n] !== "string")) return json({ error: "Bad data copy" }, 400);
          return json(await dput(env, t, o));
        }
      } catch (e) { return json({ error: String(e.message || e).slice(0, 80) }, 502); }
    }

    // Gym location (Phase 4c): open a Google Maps share link and read the exact spot from it
    if (p === "/api/maplink") return json(await mapLink(u.searchParams.get("u") || ""));

    if (p === "/auth/start" && req.method === "POST") {
      const st = rnd(); await env.GH.put("st:" + st, "1", { expirationTtl: 600 });
      // write=1/0 turns "send workouts to Google Health" permission on/off; later reconnects keep the choice
      const w = u.searchParams.get("write"); if (w === "1") await env.GH.put("wantw", "1"); if (w === "0") await env.GH.delete("wantw");
      const scopes = [...SCOPES, ...((await env.GH.get("wantw")) ? [WRITE] : [])];
      const q = new URLSearchParams({ client_id: env.CLIENT_ID, redirect_uri: u.origin + "/auth/callback", response_type: "code",
        access_type: "offline", prompt: "consent", include_granted_scopes: "true", scope: scopes.join(" "), state: st });
      return json({ url: "https://accounts.google.com/o/oauth2/v2/auth?" + q });
    }
    if (p === "/auth/disconnect" && req.method === "POST") {
      const t = await env.GH.get("tok", "json");
      if (t?.refresh) await fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(t.refresh), { method: "POST" }).catch(() => {});
      await env.GH.delete("tok"); return json({ ok: true });
    }
    if (p === "/status") {
      const t = await env.GH.get("tok", "json");
      if (!t) return json({ connected: false });
      const tok = await access(env), t2 = await env.GH.get("tok", "json");
      return json({ connected: !!tok, expired: !!t2?.expired, since: t.since, scopes: (t.scope || "").split(" ").filter(s => s.includes("googlehealth")).map(s => s.split("googlehealth.")[1].replace(/\.readonly$/, "")) });
    }
    const tok = await access(env);
    if (!tok) return json({ error: "Not connected or sign-in expired", reconnect: true }, 409);
    if (p === "/api/test") return json(await test(tok, tz));
    if (p === "/api/types") return json(await probe(tok));
    if (p === "/api/sync") return json(await sync(tok, tz, Math.max(2, Math.min(+u.searchParams.get("days") || 7, 30))));
    // Phase 11: send one gym workout. "gs:<start>" remembers it, so the same workout is never created twice.
    if (p === "/api/exercise" && req.method === "POST") {
      let o = null; try { o = await req.json(); } catch {}
      if (!o || !(o.t1 > o.t0) || o.t1 - o.t0 > 216e5 || o.t0 > Date.now() || Math.abs(o.off) > 50400) return json({ error: "Bad workout" }, 400);
      const id = "gs:" + Math.round(o.t0); if (await env.GH.get(id)) return json({ ok: true, dup: true });
      await env.GH.put(id, "sending");
      const good = await env.GH.get("extype"), kinds = good ? [good] : ["STRENGTH_TRAINING", "WEIGHTLIFTING", "WEIGHTS", "WORKOUT"]; let r, j;
      for (const k of kinds) {
        const off = Math.round(o.off) + "s";
        r = await fetch(API + "/dataTypes/exercise/dataPoints", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ dataSource: { recordingMethod: "ACTIVELY_MEASURED", platform: "GOOGLE_WEB_API" },
          exercise: { interval: { startTime: new Date(o.t0).toISOString(), startUtcOffset: off, endTime: new Date(o.t1).toISOString(), endUtcOffset: off }, exerciseType: k, displayName: String(o.name || "MyFit Workout").slice(0, 40), activeDuration: Math.round((o.t1 - o.t0) / 1000) + "s" } }) });
        j = await r.json().catch(() => ({})); if (r.ok && !j.error) { if (!good) await env.GH.put("extype", k); await env.GH.put(id, j.response?.name || j.name || "sent"); return json({ ok: true }); }
        if (r.status !== 400) break;
      }
      if (r.status < 500) await env.GH.delete(id); // clearly refused: safe to try again later
      return json({ error: r.status === 403 ? "Google needs permission. Tap Allow in Google" : "Google Health: " + String(j.error?.message || r.status).slice(0, 50) }, 502);
    }
    if (p === "/api/raw") { // for building Phase 4b: one data type, newest first
      const t = (u.searchParams.get("type") || "").replace(/[^a-z-]/g, ""), n = Math.min(+u.searchParams.get("n") || 3, 25);
      return json((await gget(tok, `/dataTypes/${t}/dataPoints?pageSize=${n}`)).j);
    }
    return json({ error: "Not found" }, 404);
  }
};
