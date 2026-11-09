/**
 * Shared Supabase client. Loaded after the Supabase CDN script and before any
 * page script that touches picks data (picks.js, and later standings.js).
 *
 * The anon key below is meant to be public — it's not a secret, it's what
 * every browser uses to talk to the API. The actual security boundary is the
 * Row Level Security policies on the `picks` table (see BACKLOG.md): anyone
 * can read, anyone can insert/update picks for games that haven't kicked off
 * yet, and nobody (not even this key) can touch a pick once kickoff passes.
 */
const SUPABASE_URL = "https://wiubzguvdiudlijrgozo.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndpdWJ6Z3V2ZGl1ZGxpanJnb3pvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMjYyNjcsImV4cCI6MjEwMTkwMjI2N30.tjY0BP6-PqNgkvoQOHuKnCvMPWy56lYq3eCAA36Yctw";

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/** Supabase/PostgREST caps an unpaginated select() at 1000 rows by
 * default — silently, no error, just a truncated result with no
 * indication anything was cut off. The `picks` table crossed that line
 * partway through the season (confirmed real, 2026-11-09, Neil: Don's
 * points looked wrong — turned out 40 of the league's most-recently-saved
 * picks, across 14 of 17 players, were being silently dropped from every
 * Standings/History/Awards/Player calculation sitewide, not just Don's).
 * Pages through in chunks of 1000 until a page comes back short, so every
 * caller always gets the FULL table no matter how large it grows — the
 * exact same `.select(columns)` call, just wrapped. */
async function selectAllRows(table, columns) {
  const pageSize = 1000;
  let allRows = [];
  let from = 0;
  while (true) {
    const { data, error } = await sb.from(table).select(columns).range(from, from + pageSize - 1);
    if (error) {
      console.error(`selectAllRows(${table}) failed:`, error);
      return allRows; // fail soft with whatever was already fetched, same philosophy as every other load*() here
    }
    allRows = allRows.concat(data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return allRows;
}
