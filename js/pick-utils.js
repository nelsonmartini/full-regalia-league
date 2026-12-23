/**
 * Pure pick-formatting helpers shared between the Picks page (js/picks.js) and
 * the Standings/History/Player pages (js/season-data.js) — split out so those
 * pages can format/label picks without pulling in picks.js's DOM-binding code
 * (which assumes picks.html's elements exist and runs on DOMContentLoaded).
 */

const CATEGORIES = ["minus", "plus", "over", "under"];
const CATEGORY_LABEL = { minus: "Minus Spread", plus: "Plus Spread", over: "Over", under: "Under" };
const SPORTS = ["nfl", "cfb"];
const SEASON_PHASE_PREFIX = { 1: "Preseason ", 2: "", 3: "Postseason " };

/**
 * NCAA conference groupings, for browsability/filtering within a sport —
 * unlike NFL (which has a live ESPN endpoint with the full conference/division
 * hierarchy, fetched dynamically, see fetchNflDivisions() in live-scores.js),
 * college football has no equivalently clean single source, so this is
 * hardcoded: Power 4 conferences explicitly (covers the vast majority of games
 * people will actually pick), everyone else falls into "Other". Verified
 * against ESPN's team list where possible (2026 season, post-2024
 * realignment); a few entries are best-known-convention rather than
 * individually confirmed — if a team ever shows up in "Other" when it
 * shouldn't, that's just this map needing a one-line fix, not a deeper bug.
 * Shared by js/picks.js (category chip grouping) and live.html (game filter).
 */
const NCAA_CONFERENCES = {
  SEC: ["ALA", "ARK", "AUB", "FLA", "UGA", "UK", "LSU", "MSST", "MIZ", "MISS", "OU", "SC", "TENN", "TEX", "TA&M", "VAN"],
  "Big Ten": ["ILL", "IU", "IOWA", "MD", "MICH", "MSU", "MINN", "NEB", "NU", "OSU", "ORE", "PSU", "PUR", "RUTG", "UCLA", "USC", "WASH", "WIS"],
  ACC: ["BC", "CAL", "CLEM", "DUKE", "FSU", "GT", "LOU", "MIA", "NCSU", "UNC", "PITT", "SMU", "STAN", "SYR", "UVA", "VT", "WAKE"],
  "Big 12": ["ARIZ", "ASU", "BAY", "BYU", "CIN", "COLO", "HOU", "ISU", "KU", "KSU", "OKST", "TCU", "TTU", "UCF", "UTAH", "WVU"],
};
const NCAA_TEAM_TO_CONF = new Map();
for (const [conf, teams] of Object.entries(NCAA_CONFERENCES)) {
  for (const abbr of teams) NCAA_TEAM_TO_CONF.set(abbr, conf);
}

/** Sub-group label for a team — "AFC"/"NFC" for NFL (live data, conference
 * only, not division), a Power 4 conference or "Other" for NCAA (hardcoded
 * above). Used both for category chip grouping (picks.js) and the
 * conference filter chips (picks.js + live.html). */
function teamGroupLabel(sport, teamAbbr, nflDivisions) {
  if (sport === "nfl") return nflDivisions.get(teamAbbr)?.split(" ")[0] || "Other";
  return NCAA_TEAM_TO_CONF.get(teamAbbr) || "Other";
}

function fmtLine(n) {
  return n > 0 ? `+${n}` : `${n}`;
}

/** Escape text before interpolating it into innerHTML — needed anywhere
 * user-typed input (e.g. the Picks page team search box) gets echoed back
 * into the page. */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function sportLabel(sport) {
  return sport === "nfl" ? "NFL" : "NCAA";
}

/** Which of the 4 categories a pick belongs to. */
function pickCategory(pick) {
  if (pick.type === "spread") return pick.line < 0 ? "minus" : "plus";
  if (pick.type === "total") return pick.direction === "over" ? "over" : "under";
  return null;
}

/** hit/miss/push record broken out by the 4 betting categories, across a set
 * of already-graded picks. Optionally scoped to one sport (pass null/omit to
 * combine NFL+NCAA). Shared by analytics.html's player-vs-player comparison
 * table, its league-wide landing snapshot, and player.html's own per-player
 * category breakdown. */
function computeCategoryRecord(gradedPicks, sport) {
  const record = {
    minus: { hit: 0, miss: 0, push: 0 },
    plus: { hit: 0, miss: 0, push: 0 },
    over: { hit: 0, miss: 0, push: 0 },
    under: { hit: 0, miss: 0, push: 0 },
  };
  for (const gp of gradedPicks) {
    if (!gp.result) continue;
    if (sport && gp.snapshot?.sport !== sport) continue;
    const cat = pickCategory(gp.pick);
    if (cat) record[cat][gp.result]++;
  }
  return record;
}

/** Same as computeCategoryRecord, scoped to one player's picks. */
function computePlayerCategoryRecord(name, gradedPicks, sport) {
  return computeCategoryRecord(gradedPicks.filter((gp) => gp.player_name === name), sport);
}

/** 4-tile KPI row (Minus/Plus/Over/Under win% + record) for a
 * computeCategoryRecord()/computePlayerCategoryRecord() result — same
 * ".player-kpi-row" visual language everywhere it's used: player.html's
 * per-player breakdown and analytics.html's league-wide snapshot. */
function categoryKpiHtml(record) {
  const tile = (cat) => {
    const b = record[cat];
    const total = b.hit + b.miss + b.push;
    const pct = total ? Math.round((b.hit / total) * 100) : null;
    const tone = pct == null ? "var(--text-faint)" : `color-mix(in srgb, var(--positive) ${pct}%, var(--negative))`;
    return `
      <div class="player-kpi-tile">
        <div class="player-kpi-pct" style="color:${tone}">${pct == null ? "–" : pct + "%"}</div>
        <div class="player-kpi-record">${total ? `${b.hit}-${b.miss}${b.push ? `-${b.push}` : ""}` : "No picks"}</div>
        <div class="player-kpi-label">${CATEGORY_LABEL[cat]}</div>
      </div>`;
  };
  return `<div class="player-kpi-row">${CATEGORIES.map(tile).join("")}</div>`;
}

function accuracyBucket(picks) {
  return {
    hit: picks.filter((gp) => gp.result === "hit").length,
    miss: picks.filter((gp) => gp.result === "miss").length,
    push: picks.filter((gp) => gp.result === "push").length,
  };
}

/** One category's hit/miss/push as a labeled bar — shared by team
 * Minus/Plus Spread rows (analytics.html) and the NFL/NCAA rows in
 * snapshotCardHtml() below (all the same shape). */
function statRowHtml(label, bucket) {
  const pct = coverPct(bucket);
  const total = bucket.hit + bucket.miss + bucket.push;
  const valueText = total ? `${bucket.hit}-${bucket.miss}-${bucket.push} · ${pct}%` : "No data yet";
  return `
    <div class="stat-row">
      <div class="stat-row-label">${label}</div>
      <div class="stat-row-bar"><div class="stat-row-bar-fill" style="width:${pct ?? 0}%"></div></div>
      <div class="stat-row-value">${valueText}</div>
    </div>`;
}

/** Groups every pick's GAME (not just a spread pick's named team) by each
 * side it touches — a total/O-U pick counts toward both teams in that
 * game, same "who's picked X" convention analytics.html's team-detail view
 * uses. Counts pending (ungraded) picks too, same as the overall
 * bets-placed total — this is about betting volume, not correctness.
 *
 * Keyed by `${sport}:${abbr}`, NOT abbr alone — ESPN reuses the same
 * abbreviation across sports for different schools/franchises (e.g. "CIN"
 * is both the NFL Bengals and the NCAA Bearcats; confirmed real,
 * 2026-10-04). Grouping by abbr alone silently merged bets on two
 * different teams into one combined "most bet" count. */
function mostBetTeam(picks) {
  const info = new Map(); // "sport:abbr" -> {count, name, logo, sport}
  for (const gp of picks) {
    const sport = gp.game?.sport;
    for (const side of [gp.game?.home, gp.game?.away]) {
      if (!side?.abbr) continue;
      const key = `${sport}:${side.abbr}`;
      const entry = info.get(key) || { count: 0, name: side.name, logo: side.logo, sport, abbr: side.abbr };
      entry.count++;
      info.set(key, entry);
    }
  }
  let best = null;
  for (const entry of info.values()) {
    if (!best || entry.count > best.count) best = entry;
  }
  return best;
}

/** The "snapshot" card — bets placed, overall accuracy, NFL vs NCAA split,
 * the 4-category breakdown, and the single most-bet-on team. Originally
 * analytics.html's league-wide landing dashboard; also used, scoped to one
 * player's own graded picks, as player.html's own snapshot card (Neil:
 * "the exact same table/format ... respectively filtered to each player"). */
function snapshotCardHtml(scoped) {
  const rated = scoped.filter((gp) => gp.result);
  const overall = accuracyBucket(rated);
  const overallPct = coverPct(overall);
  const overallTotal = overall.hit + overall.miss + overall.push;

  const nflBucket = accuracyBucket(rated.filter((gp) => gp.snapshot?.sport === "nfl"));
  const cfbBucket = accuracyBucket(rated.filter((gp) => gp.snapshot?.sport === "cfb"));

  const categoryRecord = computeCategoryRecord(scoped, null);
  const best = mostBetTeam(scoped);

  return `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;text-align:center;padding-bottom:10px;margin-bottom:10px;border-bottom:1px solid var(--border)">
      <div>
        <div style="font-size:22px;font-weight:800">${scoped.length}</div>
        <div style="font-size:10px;color:var(--text-faint);text-transform:uppercase;letter-spacing:.03em">Bets Placed</div>
      </div>
      <div>
        <div style="font-size:22px;font-weight:800">${overallPct == null ? "–" : overallPct + "%"}</div>
        <div style="font-size:10px;color:var(--text-faint);text-transform:uppercase;letter-spacing:.03em">Overall Accuracy${overallTotal ? ` · ${overall.hit}-${overall.miss}${overall.push ? `-${overall.push}` : ""}` : ""}</div>
      </div>
    </div>
    <div style="padding-bottom:10px;margin-bottom:10px;border-bottom:1px solid var(--border)">
      ${statRowHtml("🏈 NFL", nflBucket)}
      ${statRowHtml("🎓 NCAA", cfbBucket)}
    </div>
    <div${best ? ` style="padding-bottom:10px;margin-bottom:10px;border-bottom:1px solid var(--border)"` : ""}>
      ${categoryKpiHtml(categoryRecord)}
    </div>
    ${
      best
        ? `<div style="display:flex;align-items:center;gap:6px;font-size:12.5px">
      <span style="font-weight:800;color:var(--text-faint)">🏆 Most bet</span>
      ${best.logo ? `<img src="${best.logo}" alt="" loading="lazy" onerror="this.style.display='none'" style="width:18px;height:18px;object-fit:contain" />` : ""}
      <span style="font-weight:800">${best.name || best.abbr}</span>
      <span style="color:var(--text-faint)">— ${best.count} bet${best.count === 1 ? "" : "s"}</span>
    </div>`
        : ""
    }`;
}

/** A single-ratio "meter" (per the dataviz skill: one ratio → a meter, not a
 * rainbow pie) — same hit% magnitude coloring that renders everywhere else
 * in this app (compare-pct, player-kpi-pct), just drawn as a ring instead
 * of a pill. Direct-labeled (the % sits in the center) rather than relying
 * on the ring alone, so the value is never color-only. Shared by
 * analytics.html's Team Trends cards and player.html's Insights strip. */
function ringMeterHtml(pct, label) {
  const r = 16;
  const circumference = 2 * Math.PI * r;
  const color = pct == null ? "var(--text-faint)" : `color-mix(in srgb, var(--positive) ${pct}%, var(--negative))`;
  const arc =
    pct != null
      ? `<circle cx="20" cy="20" r="${r}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round"
           stroke-dasharray="${circumference}" stroke-dashoffset="${circumference * (1 - pct / 100)}" transform="rotate(-90 20 20)" />`
      : "";
  return `
    <div style="display:flex;flex-direction:column;align-items:center;gap:4px">
      <svg viewBox="0 0 40 40" width="52" height="52">
        <circle cx="20" cy="20" r="${r}" fill="none" stroke="var(--border)" stroke-width="5" />
        ${arc}
        <text x="20" y="21" text-anchor="middle" dominant-baseline="middle" font-size="10" font-weight="800" fill="var(--text)">${pct == null ? "–" : pct + "%"}</text>
      </svg>
      <span style="font-size:9.5px;color:var(--text-faint);text-transform:uppercase;letter-spacing:.03em;font-weight:700">${label}</span>
    </div>`;
}

/** "Recent form" — a dot per result (last 5, oldest to newest) plus the
 * current streak, if any. Takes a plain ordered array of "hit"/"miss"/
 * "push"/null instead of a team-game-log shape, so it works for any
 * per-pick result sequence — a team's own game log (analytics.html) or one
 * player's picks on a single team (player.html). */
function recentFormHtml(results) {
  if (results.length === 0) return "";
  const last5 = results.slice(-5);
  const dots = last5
    .map((r) => {
      if (!r) return `<span title="No line posted" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--border-strong)"></span>`;
      const color = r === "hit" ? "var(--positive)" : r === "miss" ? "var(--negative)" : "var(--text-faint)";
      const title = r === "hit" ? "Covered" : r === "miss" ? "Missed" : "Push";
      return `<span title="${title}" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${color}"></span>`;
    })
    .join("");
  const streak = computeTeamStreak(results.map((r) => ({ spreadResult: r })));
  const streakHtml =
    streak && streak.count >= 2
      ? streak.type === "hit"
        ? `<span style="font-weight:800;color:var(--positive)">🔥 Covered ${streak.count} straight</span>`
        : `<span style="font-weight:800;color:var(--negative)">❄️ Missed ${streak.count} straight</span>`
      : "";
  return `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11.5px">
      <span style="color:var(--text-faint);font-weight:700;text-transform:uppercase;letter-spacing:.03em;font-size:10px">Recent form (ATS)</span>
      <div style="display:flex;align-items:center;gap:8px">
        <div style="display:flex;gap:4px">${dots}</div>
        ${streakHtml}
      </div>
    </div>`;
}

function pickLabel(pick) {
  if (pick.type === "total") return `${pick.direction === "over" ? "Over" : "Under"} ${pick.line}`;
  return `${pick.team}${pick.line != null ? " " + fmtLine(pick.line) : " ML"}`;
}

/** Same as picks.js's weekBucketKey but built from a saved pick's snapshot
 * instead of a live game object, so it works even after a game rolls out of
 * the live fetch window.
 *
 * Includes the SPORT in the key — real bug (Neil, 2026-09-08): without it,
 * NFL Week 1 and CFB Week 1 (or any same seasonType+week pairing) produce
 * the IDENTICAL key string, since neither sport nor week number alone is
 * unique. history.html independently hit and worked around this same
 * collision (grouping by label instead of key) rather than fixing it here;
 * the real-world trigger this time was Home's "Big Action" — scoping to the
 * current week matched NFL Week 1's key against CFB's already-finished,
 * unrelated Week 1 too, so Big Action kept showing old finished CFB games
 * instead of the actually-current NFL/CFB pairing. Every caller that already
 * compares within one known sport (the vast majority) is unaffected by this
 * change; it only fixes the callers that were comparing across sports. */
function weekBucketKeyFromSnapshot(snapshot) {
  if (!snapshot) return null;
  if (snapshot.sport === "cfb" && snapshot.seasonType === 3) return `cfb-cw${calendarWeekKey(snapshot.date)}`;
  return snapshot.week != null ? `${snapshot.sport}-w${snapshot.seasonType ?? "x"}-${snapshot.week}` : `${snapshot.sport}-d${snapshot.date?.slice(0, 10)}`;
}

/** The site's own Thursday-through-Wednesday "Full Regalia Week" cadence,
 * keyed by that window's Thursday (local calendar date, YYYY-MM-DD).
 * Needed because ESPN tags CFB's ENTIRE postseason — every bowl, the full
 * 12-team CFP, the National Championship — under one single
 * seasontype=3/week=1 bucket spanning mid-December to late January
 * (confirmed real, 2026-12-09). Using that provider week number as-is in
 * weekBucketKey/weekBucketKeyFromSnapshot below made the whole postseason
 * one giant "Regalia Week" that never finished until the National
 * Championship did — Neil caught this live (2026-12-22): "the weeks for
 * the NCAA season seem off... should be by Full Regalia weeks, Thursday
 * thru Wednesday." Bucketing postseason games by real calendar week instead
 * gives each bowl/round its own week, same cadence as the rest of the
 * season, and also makes each one pair correctly with its nearest NFL week
 * (buildRegaliaWeeks' 10-day matching window couldn't work sensibly against
 * one 6-week-wide CFB bucket). NFL needs no such fix — its own week numbers
 * already split cleanly through the Super Bowl. */
function calendarWeekKey(dateStr) {
  const d = new Date(dateStr);
  const sinceThursday = (d.getDay() + 7 - 4) % 7; // Thu=4 in JS's 0=Sun..6=Sat
  const thursday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - sinceThursday);
  const y = thursday.getFullYear();
  const m = String(thursday.getMonth() + 1).padStart(2, "0");
  const day = String(thursday.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function weekGroupLabel(snapshot) {
  if (!snapshot) return "Unknown week";
  // CFB postseason: every bowl/CFP/title game shares ESPN's same raw "Week
  // 1" tag (see calendarWeekKey above) — repeating that here would label a
  // bunch of actually-different weeks identically. Falls through to the
  // date-based label below instead, same as a game with no week number at
  // all.
  if (snapshot.week && !(snapshot.sport === "cfb" && snapshot.seasonType === 3)) {
    const prefix = SEASON_PHASE_PREFIX[snapshot.seasonType] ?? "";
    return `${sportLabel(snapshot.sport)} · ${prefix}Week ${snapshot.week}`;
  }
  try {
    const d = new Date(snapshot.date);
    return `${sportLabel(snapshot.sport)} · Week of ${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
  } catch {
    return "Unknown week";
  }
}

function statusBadge(result) {
  if (result === "hit") return `<span style="color:var(--positive);font-weight:800">Hit</span>`;
  if (result === "miss") return `<span style="color:var(--negative);font-weight:800">Miss</span>`;
  if (result === "push") return `<span style="color:var(--text-faint);font-weight:800">Push</span>`;
  return `<span style="color:var(--text-faint);font-weight:700">Pending</span>`;
}

/** Sport-prefixed for the same reason as weekBucketKeyFromSnapshot above —
 * keep both in sync if either changes. */
function weekBucketKey(game) {
  if (game.sport === "cfb" && game.seasonType === 3) return `cfb-cw${calendarWeekKey(game.date)}`;
  return game.week != null ? `${game.sport}-w${game.seasonType ?? "x"}-${game.week}` : `${game.sport}-d${game.date?.slice(0, 10)}`;
}

/** Games actually offerable as picks: not yet kicked off, odds posted, and
 * — for NFL specifically — not preseason (exhibition football, excluded
 * from the real pick'em league). Shared by js/picks.js (the full week
 * picker) and index.html (just needs "the current week"). */
function filterPickableGames(games) {
  return games
    .filter((g) => g.status.state === "pre" && g.odds)
    .filter((g) => !(g.sport === "nfl" && g.seasonType === 1))
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

/** One entry per "Regalia Season Week" — NFL's own week numbering is the
 * backbone (clean, complete coverage all season; NFL's also the site's
 * default/primary sport everywhere else), paired with whichever NCAA week's
 * games START closest in time (within 10 days). Confirmed real confusion
 * (Neil): NFL Week 4 and NCAA Week 4 don't refer to the same calendar dates,
 * so picking one Regalia Week now sets the correct underlying week for BOTH
 * sports at once instead of two independently-drifting selectors.
 * cfbWeekKey/cfbWeekNumber are null when there's no NCAA week within that
 * window yet — normal, college odds post later than the NFL's, not a bug.
 *
 * Moved here (from js/picks.js) so index.html and standings.html can show
 * the exact same week number/range as the Picks page, instead of each page
 * computing "the current week" a different way — confirmed real confusion
 * (Neil, 2026-08-30): Home showed an NFL-only week number/range while Picks
 * showed this Regalia one, so "Week 1" meant two different date ranges
 * depending which page you were on. */
/** `includeCompleted`: false (default, every existing caller) returns only
 * weeks that haven't fully wrapped up yet — right for the Picks page's own
 * selector and "current week" freshness lines, where a fully-finished week
 * isn't "current" or "upcoming." Weekly Awards (js/awards.js) needs the
 * opposite — the most recently *completed* week — so it passes true to keep
 * those weeks in the list instead of filtering them out.
 *
 * "Hasn't fully wrapped up" means at least one game in the week isn't
 * COMPLETED yet — not merely "still has a game left to pick." Real bug
 * (Neil, 2026-09-14): a week's very last game (that Monday Night Football
 * finale) going LIVE used to immediately flip the whole site to the next
 * week the instant it kicked off, hours before it actually finished —
 * Picks, Home's Big Action, and the freshness text all jumped to "Week 3"
 * while that Week 2 game was still being played, and users could no longer
 * see or reference their own Week 2 picks without manually switching back.
 * Awards was never affected (it already only advances once picks actually
 * GRADE, i.e. once games are final) — this brings the rest of the site in
 * line with that same "wait for it to actually finish" behavior, per Neil's
 * explicit ask that the whole site should move together. Individual pick
 * LOCKING at kickoff (js/picks.js's own isLocked check) is unrelated and
 * unchanged — you still can't edit a pick once its game starts; this is
 * purely about which week counts as "current" for defaulting/scoping.
 *
 * IMPORTANT: this filtering happens LAST, after regaliaWeekNumber has
 * already been assigned to the full, unfiltered chronological sequence —
 * never before it. Real bug (Neil, 2026-09-08): the filter used to run
 * BEFORE numbering, so the moment Week 1's last game finished (dropping it
 * out of the "still pickable" set), Week 2 slid into array index 0 and
 * inherited number 1 — every page showing "the current week" suddenly
 * relabeled the REAL Week 2 (correct dates) as "👑 Week 1" (stale number).
 * Numbering the full set first, then filtering, makes a week's number a
 * permanent identity — it never gets reassigned just because an earlier
 * week finished. */
function buildRegaliaWeeks(allGamesBySport, { includeCompleted = false } = {}) {
  // Date range comes from EVERY game sharing that week key, not just the
  // still-pickable ones — a "week" can include games already played (e.g.
  // CFB's Week 1 covers late-August season-openers days before the bulk of
  // that week's games kick off; confirmed live 2026-08-30: ESPN tags both
  // under the same week=1). Computing the range from pickable-only games
  // understated this — it showed only the not-yet-started remainder,
  // reading as "Week 1 hasn't started" when part of it already had.
  function weekInfo(games, key) {
    const weekGames = games.filter((g) => weekBucketKey(g) === key);
    const dates = weekGames.map((g) => new Date(g.date));
    const hasPickable = filterPickableGames(weekGames).length > 0;
    // Broader than hasPickable — a LIVE game (kicked off, not yet final)
    // isn't pickable anymore but the week it belongs to isn't "done" either.
    // This is what actually drives the "still current" determination below.
    const hasUnconcludedGame = weekGames.some((g) => !g.status?.completed);
    return {
      key,
      weekNumber: weekGames[0]?.week ?? null,
      seasonType: weekGames[0]?.seasonType ?? null,
      startDate: new Date(Math.min(...dates)),
      endDate: new Date(Math.max(...dates)),
      hasPickable,
      hasUnconcludedGame,
    };
  }

  // Always the FULL set here (no pickability filtering) — that filtering is
  // applied once, at the very end, after numbering (see comment above).
  function allSortedWeeks(games) {
    return [...new Set(games.map(weekBucketKey))]
      .map((key) => weekInfo(games, key))
      .sort((a, b) => a.startDate - b.startDate);
  }

  // NFL preseason (seasonType 1) is exhibition football — never a real
  // Regalia Week, no matter which caller passes it in. Excluded HERE,
  // inside the shared function, rather than trusted to every call site:
  // real bug (Neil, 2026-09-08), two callers (currentRegaliaWeek, and the
  // Picks page's own week-numbering fetch) passed preseason games straight
  // through. That used to be harmless purely by accident — the old
  // filter-before-numbering order silently dropped preseason weeks (they
  // never have a pickable game once the season starts) before they could
  // consume a number. Now that numbering runs on the full season FIRST (see
  // the big comment above), those 4 already-finished preseason weeks
  // permanently claimed Regalia Week numbers 1-4, pushing the real current
  // week — Week 1's actual games, Sep 9-14 — to a mislabeled "👑 Week 5".
  const nflWeeks = allSortedWeeks(allGamesBySport.nfl.filter((g) => g.seasonType !== 1));
  const cfbWeeks = allSortedWeeks(allGamesBySport.cfb);
  const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;

  // One-to-one nearest-match pairing (greedy on smallest date gap first), not
  // "each NFL week independently grabs whichever CFB week is closest" — the
  // latter let two different NFL weeks both claim the same CFB week whenever
  // only one or two college weeks had odds posted so far (a real, likely
  // scenario early in a week — college odds lag the NFL's). Confirmed via
  // test: with only one posted CFB week, both an NFL week 8 days away and one
  // 1 day away were independently matching to it. Greedy-pairing by smallest
  // gap first, removing both sides once matched, guarantees each CFB week
  // links to at most one NFL week — whichever is genuinely closest.
  const candidatePairs = [];
  for (const nfl of nflWeeks) {
    for (const cfb of cfbWeeks) {
      const diff = Math.abs(cfb.startDate - nfl.startDate);
      if (diff <= TEN_DAYS_MS) candidatePairs.push({ nfl, cfb, diff });
    }
  }
  candidatePairs.sort((a, b) => a.diff - b.diff);
  const linkedCfbByNflKey = new Map();
  const usedCfbKeys = new Set();
  for (const pair of candidatePairs) {
    if (linkedCfbByNflKey.has(pair.nfl.key) || usedCfbKeys.has(pair.cfb.key)) continue;
    linkedCfbByNflKey.set(pair.nfl.key, pair.cfb);
    usedCfbKeys.add(pair.cfb.key);
  }

  const nflEntries = nflWeeks.map((nfl) => {
    const cfbMatch = linkedCfbByNflKey.get(nfl.key) ?? null;
    return {
      nflWeekKey: nfl.key,
      nflWeekNumber: nfl.weekNumber,
      nflSeasonType: nfl.seasonType,
      cfbWeekKey: cfbMatch?.key ?? null,
      cfbWeekNumber: cfbMatch?.weekNumber ?? null,
      cfbSeasonType: cfbMatch?.seasonType ?? null,
      startDate: nfl.startDate,
      endDate: nfl.endDate,
      // A Regalia Week still counts as current as long as EITHER leg
      // hasn't fully concluded — one sport's leg finishing shouldn't hide
      // the whole paired week while the other sport still has an unplayed
      // OR still-live game.
      hasPickable: nfl.hasPickable || (cfbMatch?.hasPickable ?? false),
      hasUnconcludedGame: nfl.hasUnconcludedGame || (cfbMatch?.hasUnconcludedGame ?? false),
    };
  });

  // College football's season starts ~2 weeks before the NFL's, so its
  // season-opening week (or two) has no NFL week close enough to pair with
  // (real case, confirmed 2026-08-19: NFL's only pickable week was Week 1
  // starting Sep 10, which paired with CFB Week 2 — the nearer of the two —
  // leaving CFB Week 1 (98 games, nearly full odds coverage) completely
  // unlinked and therefore invisible in this list, even though it's the
  // most complete, most pickable week available). Surface those orphaned
  // CFB weeks as their own NCAA-only Regalia Week entries instead of
  // silently dropping them.
  const cfbOnlyEntries = cfbWeeks
    .filter((cfb) => !usedCfbKeys.has(cfb.key))
    .map((cfb) => ({
      nflWeekKey: null,
      nflWeekNumber: null,
      nflSeasonType: null,
      cfbWeekKey: cfb.key,
      cfbWeekNumber: cfb.weekNumber,
      cfbSeasonType: cfb.seasonType,
      startDate: cfb.startDate,
      endDate: cfb.endDate,
      hasPickable: cfb.hasPickable,
      hasUnconcludedGame: cfb.hasUnconcludedGame,
    }));

  // "Crown Week" numbering is purely positional (1, 2, 3, ... in chronological
  // order) — deliberately NOT either sport's own week number. Before this,
  // an NFL-paired week showed the NFL's number and a CFB-only week showed
  // the NCAA's, which could both land on "Week 1" independently and read as
  // a duplicate/typo (confirmed confusing, per Neil). One continuous
  // sequence sidesteps that entirely — the NFL/NCAA-specific numbers still
  // show in the row's subline (see renderWeekPickerList), just not in the
  // headline number.
  //
  // Numbering happens on the FULL set (every week, finished or not) BEFORE
  // any pickability filtering — see the big comment on this function. That
  // filtering, when requested, is the very last step, so it can only ever
  // remove entries, never shift anyone else's already-assigned number.
  const numbered = [...nflEntries, ...cfbOnlyEntries]
    .sort((a, b) => a.startDate - b.startDate)
    .map((week, i) => ({ ...week, regaliaWeekNumber: i + 1 }));

  return includeCompleted ? numbered : numbered.filter((w) => w.hasUnconcludedGame);
}

/** Whether a Regalia Week is officially over — true starting the calendar
 * day AFTER its last game's date, not the instant that game ends. Neil
 * wanted a full grace day before a week's Awards get called "Final," since
 * a week's last game can still be grading (or a late correction could still
 * land) the same day it finishes — only once a new calendar day has
 * started is a week's result treated as locked in. Takes anything with an
 * `endDate` (a buildRegaliaWeeks entry, or an awards.js weekly-award result,
 * which carries the same `endDate` through). */
function isRegaliaWeekFinal(week) {
  if (!week?.endDate) return false;
  const endDay = new Date(week.endDate);
  endDay.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today > endDay;
}

function regaliaWeekDateRange(week) {
  const fmt = (d) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return fmt(week.startDate) === fmt(week.endDate) ? fmt(week.startDate) : `${fmt(week.startDate)}–${fmt(week.endDate)}`;
}

/** "👑 Week N" — the crown emoji itself IS the "Crown Week" branding
 * (spelling out the word too read as redundant, per Neil — one or the
 * other, not both). Date range is appended separately by callers in a
 * smaller font rather than baked in here, so it stays on the same line
 * without dominating it. The number itself is OUR unified sequence, not
 * either sport's own native week number (which can, and often does, differ
 * from this one — see buildRegaliaWeeks above, where the NFL/NCAA-specific
 * numbers still show in the row subline). */
function regaliaWeekTitle(week) {
  return `👑 Week ${week.regaliaWeekNumber}`;
}

/** Tags every already-graded pick with `.regaliaWeek` (or null if it can't be
 * placed — e.g. NFL preseason, or a week that's rolled out of the fetch
 * window). `games` is the same combined NFL+CFB list loadSeasonGames()
 * already fetches. includeCompleted defaults true here (unlike
 * buildRegaliaWeeks' own default) since both callers of this — Weekly Awards
 * and the Analytics league snapshot — specifically want finished weeks kept,
 * not filtered out the way the Picks page's own "what's still pickable"
 * selector wants.
 *
 * A pick's own sport+week+seasonType maps to whichever Regalia Week claims
 * that bucket on either side (NFL or CFB) — mirrors how the Picks page links
 * the two sports' weeks together, so e.g. a Thursday NFL game and that same
 * week's Saturday CFB games both land in the same Regalia Week here too, not
 * two different ones. Shared by js/awards.js (career-count history) and
 * analytics.html (the league-wide week filter). */
function attachRegaliaWeeks(gradedPicks, games, { includeCompleted = true } = {}) {
  // NFL preseason exclusion now lives inside buildRegaliaWeeks itself, so
  // every caller gets it for free — no need to pre-filter here.
  const bySport = { nfl: games.filter((g) => g.sport === "nfl"), cfb: games.filter((g) => g.sport === "cfb") };
  const regaliaWeeks = buildRegaliaWeeks(bySport, { includeCompleted });
  function regaliaWeekForPick(gp) {
    const key = weekBucketKeyFromSnapshot(gp.snapshot);
    return regaliaWeeks.find((w) => w.nflWeekKey === key || w.cfbWeekKey === key) ?? null;
  }
  return gradedPicks.map((gp) => ({ ...gp, regaliaWeek: regaliaWeekForPick(gp) }));
}

/** The current Regalia Week (same unified numbering as the Picks page) from
 * an already-fetched, mixed-sport games list — used wherever a single page
 * needs "the current week" as one answer (index.html's CTA/freshness line,
 * standings.html's freshness line), as opposed to js/picks.js's full week
 * *selector*, which needs every upcoming week, not just the first one.
 * Returns null if there's nothing pickable in either sport yet. */
function currentRegaliaWeek(games) {
  const bySport = { nfl: games.filter((g) => g.sport === "nfl"), cfb: games.filter((g) => g.sport === "cfb") };
  const weeks = buildRegaliaWeeks(bySport);
  return weeks[0] ?? null;
}

function fmtShortDate(d) {
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** "Week 2 · Sep 3–7" for the Picks CTA subline — or an explicit "nothing
 * posted yet" message rather than silently rendering blank (real gap found
 * 2026-08-14: this is genuinely null between NFL preseason ending and
 * regular season's odds being posted, e.g. mid-August). Uses the same
 * Regalia Week number/range as the Picks page (see buildRegaliaWeeks) —
 * previously computed an NFL-only week here, which could show a completely
 * different range than what Picks called "Week 1" whenever CFB's week
 * started first (confirmed confusing, Neil, 2026-08-30). */
function pickableWeekText(games) {
  const week = currentRegaliaWeek(games);
  if (!week) return "No games posted yet — check back soon";
  return `Week ${week.regaliaWeekNumber} · ${regaliaWeekDateRange(week)}`;
}

/** "Standings as of Aug 14 (Week 2)" — falls back to just the date if there's
 * no current pickable week (same gap as above). Shared by index.html and
 * standings.html so both show the exact same freshness line, using the same
 * Regalia Week number as the Picks page and the CTA subline above. */
function standingsFreshnessText(games) {
  const today = fmtShortDate(new Date());
  const week = currentRegaliaWeek(games);
  return week ? `Standings as of ${today} (Week ${week.regaliaWeekNumber})` : `Standings as of ${today}`;
}

/** Moved here (from js/picks.js) so index.html can show a "how many have
 * submitted this week" summary without pulling in picks.js's DOM-binding
 * code. Requires js/players.js (LEAGUE_PLAYERS) to already be loaded. */
async function loadAllPicks() {
  return selectAllRows("picks", "player_name, pick, snapshot");
}

/** Per-player completion (0-4 per sport) for the currently selected NFL/NCAA
 * weeks, sorted least-complete first so stragglers surface at the top. */
function computeWeekStatus(allPicksRows, sportWeeks) {
  const catsSeen = {};
  for (const p of LEAGUE_PLAYERS) catsSeen[p.name] = { nfl: new Set(), cfb: new Set() };

  for (const row of allPicksRows) {
    const sport = row.snapshot?.sport;
    if (!SPORTS.includes(sport)) continue;
    if (weekBucketKeyFromSnapshot(row.snapshot) !== sportWeeks[sport]) continue;
    const cat = pickCategory(row.pick);
    if (!cat) continue;
    if (!catsSeen[row.player_name]) catsSeen[row.player_name] = { nfl: new Set(), cfb: new Set() };
    catsSeen[row.player_name][sport].add(cat);
  }

  return LEAGUE_PLAYERS.map((p) => {
    const nfl = catsSeen[p.name].nfl.size;
    const cfb = catsSeen[p.name].cfb.size;
    return { name: p.name, nfl, cfb, total: nfl + cfb };
  }).sort((a, b) => a.total - b.total || a.name.localeCompare(b.name));
}

/** How many total picks actually count as "done" this week — 4 per sport
 * that's actually pickable right now, not a hardcoded 8. NCAA's season
 * starting ~2 weeks before the NFL's means some weeks only have one sport
 * linked (see buildRegaliaWeeks); requiring all 8 in that case made it
 * impossible for anyone to ever show as "Submitted" for those weeks, even
 * after completing every pick actually available (real gap, caught by
 * Neil). */
function expectedPickTotal(sportWeeks) {
  return (sportWeeks.nfl != null ? 4 : 0) + (sportWeeks.cfb != null ? 4 : 0);
}

/** Compact "🎯 N bets" toggle + hidden expand-list of who bet what on ONE
 * game — shared between the Games tab (every card) and Home's Most Active
 * Games preview so both look and behave identically. Grades each bet
 * directly against the passed-in `game` (gradePick needs nothing else,
 * since it's already the exact game in scope) rather than pulling in the
 * full season-wide gradeSeasonPicks — same row format as analytics.html's
 * existing teamPickHistoryHtml (avatar/name/pick/result), so this reads as
 * the same feature, not a new one. Returns "" when nobody's bet on this
 * game yet, so the toggle simply doesn't appear rather than showing "0".
 * Caller must delegate a click listener for [data-bet-toggle] to actually
 * open/close the list (see wireBetToggleDelegation below). */
function gameBetsSummaryHtml(game, picksRows) {
  const bets = picksRows.filter((p) => p.game_id === game.id);
  if (bets.length === 0) return "";
  const rows = bets
    .map((p) => {
      const result = gradePick(p.pick, game);
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 0;font-size:12px">
          <span style="display:flex;align-items:center;gap:6px;min-width:0">
            ${avatarHtml(p.player_name, 18)}
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${titleCase(p.player_name)}</span>
          </span>
          <span style="flex:none;white-space:nowrap">${pickLabel(p.pick)} ${statusBadge(result)}</span>
        </div>`;
    })
    .join("");
  // Poker chip icon (not an emoji, per Neil) — same stroke-based line-icon
  // style as the rest of the site's nav/section icons, sized to sit inline
  // with the small toggle text.
  const chipIcon = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v2.5M12 18.5v2.5M21 12h-2.5M5.5 12H3"/></svg>`;
  return `
    <div class="game-bet-activity">
      <button class="game-bet-toggle" type="button" data-bet-toggle="${game.id}">
        ${chipIcon} ${bets.length} bet${bets.length === 1 ? "" : "s"}
        <span class="game-bet-chevron">▼</span>
      </button>
      <div class="game-bet-list" id="game-bet-list-${game.id}" style="display:none">${rows}</div>
    </div>`;
}

/** One delegated click listener covers every bet toggle on the page, even
 * ones rendered after this runs (re-renders on a timer on both pages this
 * is used from) — same delegation pattern already used for live.html's
 * date/conference chips, since re-rendering innerHTML would otherwise
 * detach any listener bound directly to an individual toggle button. */
function wireBetToggleDelegation(container) {
  container.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-bet-toggle]");
    if (!btn) return;
    const list = document.getElementById(`game-bet-list-${btn.getAttribute("data-bet-toggle")}`);
    if (!list) return;
    const opening = list.style.display === "none";
    list.style.display = opening ? "block" : "none";
    btn.classList.toggle("expanded", opening);
  });
}

/** Top `limit` games by total bet count across every player — the signal
 * for Home's "Most Active Games" card (which games people actually care
 * about right now, not just what's live). Falls back to filling remaining
 * slots by the old live-status-priority order when fewer than `limit`
 * games have any bets at all (e.g. very early in a week, before most
 * players have picked) — otherwise the card would look sparse or empty
 * right when it'd otherwise be most useful for reminding people to pick. */
function mostActiveGames(games, picksRows, limit = 3) {
  const countByGameId = new Map();
  for (const p of picksRows) countByGameId.set(p.game_id, (countByGameId.get(p.game_id) || 0) + 1);

  const withCounts = games.map((g) => ({ game: g, count: countByGameId.get(g.id) || 0 }));
  const active = withCounts.filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
  const chosen = active.slice(0, limit).map((x) => x.game);

  if (chosen.length < limit) {
    const statusRank = (g) => (g.status.state === "in" ? 0 : g.status.state === "pre" ? 1 : 2);
    const chosenIds = new Set(chosen.map((g) => g.id));
    const filler = games
      .filter((g) => !chosenIds.has(g.id))
      .sort((a, b) => statusRank(a) - statusRank(b) || new Date(a.date) - new Date(b.date))
      .slice(0, limit - chosen.length);
    chosen.push(...filler);
  }
  return chosen;
}
