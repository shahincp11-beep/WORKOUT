# Notes for editing

- `index.html` – page structure only (screens, sheets, tab bar).
- `css/app.css` – all styles, Light / Dark looks, photo header, iPad layout (min-width 744px) at the end under `v2`.
- `js/data.js` – exercise plans, programs, alternatives, warm-ups, icons. No user data.
- `js/app.js` – state, safe save/load, backup export/import, screens, events, rest timer.
- `img/` – compressed gym photos. Mapping in `js/data.js` (PH, DAYPH, GRPPH, SCRPH). Missing photos are skipped safely.
- `js/photos.js` – Phase 2b: Look (S.phStyle clean/bg/full), your photos per slot (S.phx: c=yours, x=removed; JPEGs in IndexedDB `workout-photos`, also in backups as `photos`), photo-matched accent (S.matchPh, S.accent.ph=1). `ph(key,card)` decides what shows.
- Accent colour: `S.accent={c:[[h,l],[h,l]],fade,sel}`; none = default red. CSS vars `--accent`, `--accent-fill` → `--tint`, `--tintfill`.
- Old Transparent look (`S.look="glass"`) is migrated to Dark on load.
- `sw.js` – offline cache. Bump `CACHE` and list any new file when files change.

## Data safety (never lose data)
- All data: localStorage key `split4v3` (object `S`). Never rename it.
- `split4v3_lastgood` – copy of the last data that loaded fine (refreshed each launch).
- `split4v3_failed_<time>` – unreadable data is kept here, never overwritten.
- `split4v3_preimport` – data as it was just before a backup was imported.
- Settings → Data: Export Backup / Import Backup (JSON file `{app,key,ver,saved,data}`).
- Save is verified; a failed save shows a toast once. Persistent storage is requested on launch.
- No personal defaults in code: age and height are only what you type in Settings.

## Branches
- `main` and `gh-pages` are kept identical.

## Google Health data (Phase 4b)
- `js/health.js` – sync (`/api/sync?days=`), stores Google data in localStorage `workout_health` (HD: days, sleep, ex, weight, hrToday, stepsToday), never deletes older days; in backups as `health`.
- `actDay(d)` = your manual log + Google values (Google wins, manual fills gaps).
- Auto sync on open / return to app if older than ~1 h; `?sync=1` forces a sync, `?start=1` asks which workout (for iOS Shortcuts).
- Reconnect pop-up when Google sign-in expires. Settings → Sync shows failed types and today's raw values.

## Gym (Phase 4c → 4d-1)
- `js/gym.js` – arrival check (S.gym, Settings → Gym Mode), "You're at the gym" pop-up, readiness (gymReady), four-workout picker → opens the day page with the timer running.
- 4d-1 gym list (full-screen Gym Mode, floating timer and gymclock.mp4 removed): S.started={k,t,p?} total time from timestamps (keeps counting in the background); tap an exercise header → its timer (S.gyT[sk]={a,on}, gxMs; old {s,e} still read); one at a time; stops on its last set.
- Sets: S.reps[sk] reps per set, S.rpc[sk] reps picker, S.nsx[sk] your set count (nSets(e,k)). Bar #wbar above the tab bar on every tab (time, pause, Finish). S.gyLast = last tap.
- Leaving the gym: on opening the app >gym radius+200 m away (or 3 h after the last tap) → save ending at the last tap.
- Mode button (S.mode gym/walk/swim/run) on the right of Start; walk/swim/run read HD.ex (full views in 4d-2).
- Recent list → tap to correct date, time, sets, cardio, kg, reps, minutes or delete. Own exercises: S.custom[dayKey]=[[name,group,"Your own","3 × 10"]] (added to d.lib on load).
- First renderAll() is at the end of gym.js.

## Encrypted cloud backup (Phase 5a)
- `js/cloud.js` (loads after cardio.js) – Settings → Cloud Backup. Settings in localStorage `workout_cloud` {pw, auto, last, hash, err} (outside S and backups).
- Same content as Export Backup (`backupJSON()`), gzip → AES-GCM 256 with a key from the backup password (PBKDF2-SHA256 310k, new salt + iv each copy). Checked to unlock before sending.
- Server: PUT `/api/backup` (locked JSON only), GET `/api/backups` (list), GET `/api/backup?id=bk:<time>`. KV keys `bk:<time>`; keeps newest 10 + newest per day for 60 days.
- Auto: on open, on leaving the app, every 15 min while open – only if data changed, at most every 15 min.
- Restore From Cloud → pick → unlock on device → summary → `applyBackup(o)` (same as Import: `split4v3_preimport` safety copy first, Google days merged).

## After-workout summary (Phase 6a)
- `js/summary.js` – sheet `#sum`; opens after Finish (end of completeWorkout) and from Recent → tap; Edit Workout inside opens gyEditSess.
- Sessions now also save `t0`/`t1` (timer start/end ms) and `s` (sets done per exercise). Older sessions work without them.
- Shows time, sets, volume (kg × reps), HR/max/calories from Fitbit (HD.ex session overlapping t0–t1, else HD.hrToday points), personal records (heaviest kg, best Epley 1RM vs all earlier sessions), vs last time (same day key), time per exercise, muscles trained (sets per group), Fitbit HR zones.

## Analysis (Phase 6b)
- `js/analysis.js` – `anUI()` at the top of Insights. Filters S.anP (28/84/182/365 days), S.anK (all or a day key), S.anEx (exercise).
- Recovery (anRec(d): same weights as gymReady, per day), sleep (time asleep, score, deep+REM %, bedtime and spread), HRV, resting HR, workouts per week, consistency calendar, volume and sets per week/month, sets per muscle, strength (Epley 1RM per session) and all lifts first → latest. Uses smVolT/smE1/smSets from summary.js.

## Walking / Swimming / Running (Phase 4d-2)
- `js/cardio.js` (loads before gym.js) – Activity segment S.aseg (today/walk/swim/run); reads HD.ex only (no manual tracking). Last session tiles (time, distance, pace, laps or steps, HR, kcal, zones), insight, 6-week charts (distance per week, pace, HR), session list → pop-up.
- Laps: e.laps (server, from exercise metrics) or the day's swim lengths HD.days[d].swimL. Server also sends e.pool, e.hrMax.

## Long-term insights (Phase 6c)
- `js/trends.js` (after analysis.js) – `trUI()` under Analysis in Insights. Long-Term Trends: S.trP w/m/y = last 7/30/365 days vs the same span before (TR_M rows, green better / orange worse), workouts and volume per month (12 months), records (best week, best month, most volume, longest 3+ week streak).
- Night Shift vs Day Off: shAuto(d) = main sleep (hdMain) starts 5 am–3 pm → night-shift day. Corrections in S.shx[date] = 1/0 (tap a day in the 5-week calendar; taps cycle back to automatic). Compares sleep, score, deep+REM, recovery, HRV, RHR, steps, days trained, volume per workout over S.anP.

## iPhone & iPad sync (Phase 5b)
- `js/sync.js` (after cloud.js) – no server change: pulls the other device's newest locked copy from /api/backups (dev ≠ this device, t > CB.syT), unlocks, merges, then pushes via cbBackup. CB: sync (on/off), syT, syDev, syAt, syN.
- Merge (syMerge): sessions joined by id (old ones get the same id on both devices, S.syV; new ones random), later edit wins (x.u), deletes travel as S.gone[id]; checkups/body by id; log joined; act/meals/protein/vids/shx joined per key; custom exercises joined by name; other keys: latest change wins using S._k (per-key change times stamped in save()). Per device: tab, filters, running workout (started, gyT…); while a workout runs, its sets/checks/reps stay local.
- Safety copy `split4v3_presync` before each merge; Settings → Undo Last Sync Change. Auto backup throttle is 1 min while sync is on.

## Health report (Phase 7)
- `js/report.js` (after trends.js) – Insights segments S.rpSeg: Report (overall health score from training, sleep, recovery, activity, balance and blood tests; heart & blood card; ranked findings), Heart (heart risk, cholesterol verdict, WHO targets, risk factors, inherited-cholesterol score, results by group, every result, checkup plan), Plan (goals, week, food, sleep, 12-week targets, suggested changes), Analysis (the existing Analysis + Trends + AI report + Quick Checks).
- Personal health details are never in the code: they come from `S.hp`, a private "MyFit health profile" JSON imported in Insights → Heart (Choose File). It is saved with your data, in backups and encrypted cloud copies. Checkups added in Health → Checkups (mmol/L) are merged in automatically.
- Latest blood test counts 80%, the one before 16%, older ones 4% (weighted LDL etc.).
- Styles at the end of css/app.css under "Phase 7", all classes prefixed `r` inside `.rp`.

## Comeback plan + readiness version (Phase 8)
- `js/comeback.js` (after gym.js) – days off since the last workout: 4–7 short (Upper → Lower), 8+ long (Full body 70% → Upper 90% → Lower 90%), then day 1 of the rotation. State is worked out from S.sessions (cbState); S.cbSkip[key] hides one. Comeback days cbf/cbu/cbl are opened with S.view=-1 + S.cbk (D() handles it); weights prefilled from your last kg × factor.
- Readiness version: S.gyV={d,v} for today (light = must-do only, 2 sets; medium = optional exercises one set fewer; full). Suggested from gymReady() (<50 light, <75 medium), always your choice. plan() and nSets() are wrapped; sessions save v.

## MyFit Insights Sync (Phase 9)
- Server: `/mcp/<key>` MCP connector "MyFit" (tools myfit_latest, myfit_part, myfit_send, myfit_inbox); key in KV `mcpkey`, made by POST /api/mcp-setup (Settings → Cloud Backup → Get Connector Link). Locked changes from the artifact: KV `in:<time>` (60 days), GET /api/inbox, POST /api/inbox/done.
- `js/inbox.js` (last) – pulls, unlocks with the Cloud Backup password, keeps S.inbox, banner on Insights. Apply only: ops.wts, ops.nsx, ops.drop (optional exercises). Safety copy split4v3_presync first (Undo Last Sync Change).

## Claude Data Copy (Phase 10)
- `js/drive.js` – Settings → Claude Data Copy. After each Fitbit sync / finished workout it writes 3 readable text files (health, workouts, checkups) and PUTs them to `/api/drive`; the server saves them in Drive folder "MyFit data" and keeps no copy. Settings in localStorage `workout_drive` (outside S and backups).
- Server: `/drive/start`, `/drive/callback`, `/drive/status`, `/drive/off`, `/api/drive`. Own token in KV `dtok`, scope drive.file. Optional secrets DRIVE_CLIENT_ID / DRIVE_CLIENT_SECRET, else the Google Health client. `fresh` stops an older device replacing newer data.
- No photos, names or addresses are copied (drClean).

## Phase 11 (js/plus.js, last)
- Workload in gymReady (15%): 7-day vs 28-day load (sets × 3 + cardio min + zone min); under 5 h sleep caps the score at 49. "Today's Training" card on Insights (plCard).
- Own workout days: S.cdays [{id:"cd…",p,name,ex,del}] → plDays() rebuilds PROGRAMS[p].days and ALLDAYS; norm() is wrapped so import/sync apply them. Deleted days keep del:1 for history.
- Settings: SET_G groups the .lh sections under headings; setOpen = the open one.
- Send workouts: localStorage workout_send {on, from}; x.gs 1 sent, 2 Fitbit has it; POST /api/exercise, KV gs:<start>, extype, wantw. Names start with "MyFit " and are filtered out of /api/sync.
- DEFVID has default videos for 25 of 26 must-dos (Barbell curl missing).

## Food page (Phase 12, js/food.js, last)
- Health → Diet, above the older Diet sections. Meals come from Claude: connector tool `myfit_meal` → KV `fd:<time>-<rnd>` (60 days, not locked) → GET /api/food, saved in S.food, then POST /api/food/done deletes them on the server.
- S.food {id: {id,d,t,name,type,foods:[{n,q}],kcal,lo,hi,p,c,su,fi,f,sf,na,sure,note,u}}; removed = {id,del:1,u}. S.foodT = targets {kLo,kHi,p,sf,na,fi,u}. Sync: newest u per meal wins.
- Habits and charts use full days only (before today, 3+ meals). No meals or targets are ever written in this public repo.
- Overall score (js/report.js HS): Food is the 7th part via fdScore (2+ full days in the week, else left out). weekCard = "This week, all together" on Insights → Report.
- Team reviews: connector tool `myfit_review` (doctor, nutritionist, trainer, manager) → same fd: queue → S.rev[by], shown by teamCard on Insights → Report. No blood numbers or medicine names go through it.
- Live Fitbit reading: connector tool `myfit_live` reads Google Health directly (same tokens as /api/sync), nothing stored. Off unless KV `live`="1", switched by the app (/api/live, app key). `liveat` = last read. Make New Link = /api/mcp-setup?new=1, the old link stops working.
