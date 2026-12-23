/**
 * Live standings + history — computed from the real Supabase `picks` table
 * plus live/completed game data (js/live-scores.js) and the grading engine
 * (js/grading.js). Replaces the old workbook-snapshot files
 * (standings-data.js / history-data.js, retired 2026-08-14 — "start fresh
 * for the new season," per Neil. Old season's numbers weren't migrated;
 * this season is the first one tracked live in Supabase).
 *
 * Every page using this file must `await loadPlayers()` (js/players.js)
 * before calling renderStandingsRow(), and load js/pick-utils.js,
 * js/live-scores.js and js/grading.js first.
 */

/** A small flame badge once a player's current hit streak is long enough to
 * mean something — 3+ in a row. Kept as a separate, reusable snippet since
 * it shows up in both standings rows and (eventually) player.html. */
function streakBadgeHtml(streak) {
  return streak >= 3 ? `<span class="streak-badge" title="${streak} hits in a row">🔥${streak}</span>` : "";
}

/** The current Dumbass/Ice Cold icons next to a name. `player.isDumbass` is
 * attached by the calling page (index.html/standings.html) from
 * reigningAwardWinners() (js/awards.js) — a genuine weekly award, rotates
 * once a week is final. `player.iceStreak` comes straight from
 * computeStandings() below (computeCurrentMissStreak, mirroring `.streak`'s
 * own computeCurrentStreak) — Ice Cold is real-time now, not a past week's
 * trophy, so there's no "is" flag to check, just the live streak length.
 * Same emoji Awards/the streak badge already use, so it reads as the same
 * symbol rather than a new one. */
function awardIconsHtml(player) {
  const dumbass = player.isDumbass ? `<span title="Current Dumbass of the Week">🤡</span>` : "";
  const iceCold = player.iceStreak >= 3 ? `<span title="${player.iceStreak} misses in a row">🥶${player.iceStreak}</span>` : "";
  return dumbass || iceCold ? `<span class="standings-award-icons">${dumbass}${iceCold}</span>` : "";
}

/** Medals only make sense for a SOLE 1st/2nd/3rd — a tie shows explicit
 * "T-N" text instead (Neil: show ties honestly rather than letting the
 * medal imply one clear leader when there isn't one). `player.rank`/
 * `.tied` come from computeStandings() above. */
function renderStandingsRow(player) {
  const rank = player.rank;
  const rankClass = rank <= 3 ? ` rank-${rank}` : "";
  const rankDisplay = player.tied ? `T-${rank}` : rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : rank;
  return `
    <a class="standings-row${rankClass}" href="player.html?name=${encodeURIComponent(player.name)}" style="cursor:pointer">
      <div class="standings-rank${player.tied ? " standings-rank-tied" : ""}">${rankDisplay}</div>
      ${avatarHtml(player.name, 26)}
      <div class="standings-name">${titleCase(player.name)}${streakBadgeHtml(player.streak)}${awardIconsHtml(player)}</div>
      <div class="standings-points">${player.points}</div>
      <div class="standings-winpct">${player.winPct.toFixed(1)}%</div>
      <div class="standings-crownpct" title="Simulated chance of finishing #1, based on each player's own season hit rate">${player.championshipPct != null ? player.championshipPct.toFixed(1) + "%" : "—"}</div>
    </a>`;
}

/** Home page's "Top of the standings" preview — same row, minus the win %
 * column (Neil: keep the mini preview to just points, full board still
 * shows both). Grid drops to 4 columns since there's one fewer cell. Rank
 * shows as a plain numeral in the same cursive font as the brand quote/
 * topbar (Neil: "1,2,3 font is the cursive") instead of medal emoji — this
 * preview is always exactly the top 3, so a medal for every single row
 * added nothing a numeral doesn't already say, once it's styled to feel
 * like part of the brand rather than plain body text. */
/** `extraClass`/`avatarSize` let a caller squeeze this into a narrower
 * space (Home's side-by-side split-screen row, see css/style.css
 * .home-split-row and .standings-row-split) without a whole separate
 * render function — same data and row shape either way. */
function renderStandingsRowCompact(player, { extraClass = "", avatarSize = 24 } = {}) {
  const rank = player.rank;
  const rankClass = rank <= 3 ? ` rank-${rank}` : "";
  const rankDisplay = player.tied ? `T-${rank}` : rank;
  return `
    <a class="standings-row standings-row-compact${rankClass}${extraClass ? " " + extraClass : ""}" href="player.html?name=${encodeURIComponent(player.name)}" style="cursor:pointer">
      <div class="standings-rank standings-rank-cursive${player.tied ? " standings-rank-tied" : ""}">${rankDisplay}</div>
      ${avatarHtml(player.name, avatarSize)}
      <div class="standings-name">${titleCase(player.name)}${streakBadgeHtml(player.streak)}${awardIconsHtml(player)}</div>
      <div class="standings-points">${player.points}</div>
    </a>`;
}

/** Every saved pick, across every player/week. Paginated (selectAllRows,
 * js/supabase-client.js) so a season that's grown past Supabase's 1000-row
 * default page cap still returns everything, not a silently truncated
 * slice. */
async function loadSeasonPicks() {
  return selectAllRows("picks", "player_name, game_id, bet_type, pick, snapshot, updated_at");
}

/** Every game for the season, both sports — grading needs the FINAL score of
 * past games, not just upcoming ones, so this always covers the whole
 * season (see fetchScoreboard, js/live-scores.js, for why it's no longer a
 * date-range request — ESPN broke that query shape entirely, 2026-09-15). */
async function loadSeasonGames() {
  const [nfl, cfb] = await Promise.all([fetchScoreboard("nfl"), fetchScoreboard("cfb")]);
  return [...nfl, ...cfb];
}

/** Attach the matching game + grade to each saved pick. result is null if the
 * game can't be found (rolled out of the fetch window) or hasn't finished. */
function gradeSeasonPicks(picksRows, games) {
  return picksRows.map((row) => {
    const game = games.find((g) => g.id === row.game_id) || null;
    const result = game ? gradePick(row.pick, game) : null;
    return { ...row, game, result, points: result ? pointsForResult(result) : 0 };
  });
}

/** One row per current roster player — a player removed from the roster
 * (see js/admin.js) drops out of standings even if their old picks are still
 * sitting in the DB, since the roster (not a scan of distinct picks) is what
 * this iterates. */
function computeStandings(gradedPicks, players) {
  const byName = new Map(players.map((p) => [p.name, { name: p.name, points: 0, graded: 0, hits: 0, picks: [] }]));
  for (const gp of gradedPicks) {
    const entry = byName.get(gp.player_name);
    if (!entry || !gp.result) continue;
    entry.graded++;
    entry.points += gp.points;
    if (gp.result === "hit") entry.hits++;
    entry.picks.push(gp);
  }
  const sorted = [...byName.values()]
    .map((e) => ({ ...e, winPct: e.graded ? (e.hits / e.graded) * 100 : 0, streak: computeCurrentStreak(e.picks), iceStreak: computeCurrentMissStreak(e.picks) }))
    .sort((a, b) => b.points - a.points);

  // Ties shown as ties ("T-1", "T-3"), not silently broken by whatever
  // order they happen to land in — standard "competition ranking": players
  // tied on points share one rank number, and the next DISTINCT points
  // value's rank skips ahead by however many players shared it (two
  // players tied for 1st means the next rank down is 3rd, not 2nd).
  // TODO(Neil, 2026-09-05): this is deliberately NOT a real tiebreaker —
  // ties are just displayed honestly for now. Add an actual tiebreaker
  // (e.g. higher win %, more total hits) once ties start mattering more
  // as the season progresses.
  let rank = 0;
  sorted.forEach((e, i) => {
    if (i === 0 || e.points !== sorted[i - 1].points) rank = i + 1;
    e.rank = rank;
  });
  sorted.forEach((e) => {
    e.tied = sorted.some((o) => o !== e && o.points === e.points);
  });

  return sorted;
}

/** Monte Carlo "% chance to win the Crown" — simulates the rest of the
 * season thousands of times and counts how often each player ends up with
 * the single highest point total. Every remaining/undecided pick (already
 * saved but not yet graded, AND not-yet-made for future weeks) is treated
 * as a coin flip using that player's OWN season hit rate so far — not a
 * flat 50/50 (Neil, 2026-12-22: "use the players win%"). Ties for the Crown
 * split the win credit evenly across however many players tied, rather
 * than crowning one at random — the statistically honest way to count a
 * tie, and costs nothing extra to compute either way.
 *
 * `standings` is computeStandings()'s own output (reused for each player's
 * current points/hits/graded) and `regaliaWeeks` is buildRegaliaWeeks()'s
 * default (includeCompleted:false) list — the same "what's still ahead"
 * view the Picks page itself uses, so this always lines up with what's
 * actually left to play. Runs entirely client-side (plain Math.random()
 * loops) — no server, no API calls, no added cost to anything. */
function computeChampionshipOdds(gradedPicks, standings, regaliaWeeks, { simulations = 10000 } = {}) {
  const names = standings.map((p) => p.name);

  const undecidedByName = new Map(names.map((n) => [n, 0]));
  // Already-saved picks whose game hasn't finished yet — one Bernoulli
  // trial each, same as a not-yet-made future pick below.
  for (const gp of gradedPicks) {
    if (gp.result != null) continue;
    if (!undecidedByName.has(gp.player_name)) continue;
    undecidedByName.set(gp.player_name, undecidedByName.get(gp.player_name) + 1);
  }

  // Slots nobody's filled in at all yet, for every week still ahead —
  // assumes everyone keeps playing every remaining week at full
  // participation (4 NFL + 4 NCAA, or just 4 if one sport's not linked
  // that week yet), the only sane assumption with no way to know who'll
  // actually submit picks for a week that hasn't happened yet.
  for (const week of regaliaWeeks) {
    const expected = expectedPickTotal({ nfl: week.nflWeekKey, cfb: week.cfbWeekKey });
    if (expected === 0) continue;
    const filledByName = new Map(names.map((n) => [n, 0]));
    for (const gp of gradedPicks) {
      if (!filledByName.has(gp.player_name)) continue;
      const key = weekBucketKeyFromSnapshot(gp.snapshot);
      if (key === week.nflWeekKey || key === week.cfbWeekKey) {
        filledByName.set(gp.player_name, filledByName.get(gp.player_name) + 1);
      }
    }
    for (const name of names) {
      const remaining = Math.max(0, expected - filledByName.get(name));
      undecidedByName.set(name, undecidedByName.get(name) + remaining);
    }
  }

  // Each player's own season hit rate stands in for "odds of hitting any
  // one future pick" — a brand new player with zero graded picks yet falls
  // back to an even coin flip, the only neutral option with no track
  // record to go on.
  const hitRateByName = new Map(standings.map((p) => [p.name, p.graded ? p.hits / p.graded : 0.5]));
  const basePoints = new Map(standings.map((p) => [p.name, p.points]));
  const winCountByName = new Map(names.map((n) => [n, 0]));

  for (let sim = 0; sim < simulations; sim++) {
    let best = -Infinity;
    const totals = new Map();
    for (const name of names) {
      let total = basePoints.get(name);
      const trials = undecidedByName.get(name);
      const p = hitRateByName.get(name);
      for (let i = 0; i < trials; i++) {
        if (Math.random() < p) total += 1;
      }
      totals.set(name, total);
      if (total > best) best = total;
    }
    const winners = names.filter((n) => totals.get(n) === best);
    const credit = 1 / winners.length;
    for (const n of winners) winCountByName.set(n, winCountByName.get(n) + credit);
  }

  return new Map(names.map((n) => [n, (winCountByName.get(n) / simulations) * 100]));
}

/** Current consecutive-hit streak, walking backwards from the most recently
 * graded pick (by kickoff date) — shown as a small flame badge once it's
 * long enough to mean something. A push or a miss both end it the moment
 * they show up; only real, un-hedged hits keep it alive. */
function computeCurrentStreak(picks) {
  const sorted = [...picks].filter((p) => p.snapshot?.date).sort((a, b) => new Date(b.snapshot.date) - new Date(a.snapshot.date));
  let streak = 0;
  for (const p of sorted) {
    if (p.result !== "hit") break;
    streak++;
  }
  return streak;
}

/** The exact mirror of computeCurrentStreak, for misses — Ice Cold's live
 * streak (Neil, 2026-10-11: the old "won last FINAL week" model caused
 * real confusion, so it's now always-current, same as Fire, no "which week
 * is final" lookup involved at all). A push or a hit both end it. */
function computeCurrentMissStreak(picks) {
  const sorted = [...picks].filter((p) => p.snapshot?.date).sort((a, b) => new Date(b.snapshot.date) - new Date(a.snapshot.date));
  let streak = 0;
  for (const p of sorted) {
    if (p.result !== "miss") break;
    streak++;
  }
  return streak;
}

/** One entry per (player, sport, week) — the unit History/Player pages
 * display, mirroring how picks.js's "My Picks" groups a single player's own
 * picks (same weekGroupLabel/weekBucketKeyFromSnapshot from pick-utils.js). */
function computeHistoryEntries(gradedPicks) {
  const groups = new Map();
  for (const gp of gradedPicks) {
    const snap = gp.snapshot;
    if (!snap) continue;
    const key = `${gp.player_name}__${snap.sport}__${weekBucketKeyFromSnapshot(snap)}`;
    if (!groups.has(key)) {
      groups.set(key, {
        name: gp.player_name,
        sport: snap.sport,
        weekKey: weekBucketKeyFromSnapshot(snap),
        label: weekGroupLabel(snap),
        date: snap.date,
        picks: [],
      });
    }
    groups.get(key).picks.push(gp);
  }
  return [...groups.values()].map((g) => ({
    ...g,
    points: g.picks.reduce((s, p) => s + (p.result ? p.points : 0), 0),
    graded: g.picks.some((p) => p.result != null),
    hits: g.picks.filter((p) => p.result === "hit").length,
    total: g.picks.length,
  }));
}

function historyEntryRow(pick) {
  const catLabel = CATEGORY_LABEL[pickCategory(pick.pick)] || sportLabel(pick.snapshot?.sport);
  return `
    <div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;font-size:13px">
      <span style="color:var(--text-dim)">${catLabel}</span>
      <span style="text-align:right">${pick.snapshot?.matchup || "?"} — ${pickLabel(pick.pick)} ${statusBadge(pick.result)}</span>
    </div>`;
}

/** Plain-text recap for sharing — kept separate from the HTML card so the
 * share text stays clean (no markup) regardless of how the card itself
 * renders. */
function historyEntryShareText(entry) {
  return `${titleCase(entry.name)} — ${entry.label}\n${entry.hits}/${entry.total} picks hit · ${entry.points} pts\nFull Regalia League`;
}

/** Shared by every "share this week" button (history.html and
 * player.html both use renderHistoryEntry). Prefers the native share sheet
 * (works great on mobile Safari/PWA — Messages, etc.); falls back to
 * clipboard + a quick "Copied!" swap on the button itself for browsers
 * without navigator.share (mainly desktop). A user backing out of the
 * share sheet rejects the promise — not a real error, so it's swallowed
 * rather than surfaced. */
async function shareHistoryEntry(btn, encodedText) {
  const text = decodeURIComponent(encodedText);
  if (navigator.share) {
    try {
      await navigator.share({ text });
    } catch {
      // cancelled — nothing to do
    }
    return;
  }
  if (navigator.clipboard) {
    await navigator.clipboard.writeText(text);
    const original = btn.textContent;
    btn.textContent = "Copied!";
    btn.disabled = true;
    setTimeout(() => {
      btn.textContent = original;
      btn.disabled = false;
    }, 1500);
  }
}

function renderHistoryEntry(entry) {
  const rows = entry.picks.map(historyEntryRow).join("");
  const statsText = entry.graded ? `${entry.hits}/${entry.total} · ${entry.points} pts` : "";
  const shareBtn = entry.graded
    ? `<button class="share-week-btn" onclick="shareHistoryEntry(this, '${encodeURIComponent(historyEntryShareText(entry))}')" title="Share this week">📤</button>`
    : "";
  return `
    <div class="card">
      <div class="card-title">
        <span style="display:flex;align-items:center;gap:8px">${entry.label} —
          <a class="link" href="player.html?name=${encodeURIComponent(entry.name)}" style="display:inline-flex;align-items:center;gap:6px">
            ${avatarHtml(entry.name, 20)}${titleCase(entry.name)}
          </a>
        </span>
        <span style="display:flex;align-items:center;gap:6px">${statsText}${shareBtn}</span>
      </div>
      ${rows || '<div style="color:var(--text-faint);font-size:13px">No picks recorded.</div>'}
    </div>`;
}
