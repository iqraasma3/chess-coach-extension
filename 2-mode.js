/*
 * MODE DETECTION - the single function that decides whether analysis is allowed.
 * Audit this function first. Everything else (panel, engine) only runs if
 * detectMode() returns { allowed: true }.
 *
 * Policy: ALLOW-LIST + FAIL SAFE.
 *  - Analysis is allowed only when BOTH the URL and the page positively show one of:
 *      1. the analysis board        (/analysis)
 *      2. a game vs the computer    (/play/computer, /game/computer/<id>)
 *      3. the position editor       (/editor)
 *  - Everything else is treated as an online game against a human and is OFF:
 *    /play/online, /game/live, /live, /game/daily, /play (anything), puzzles,
 *    unknown paths, other hosts, missing board, any error.
 *  - Even on an allowed URL, if the page contains a marker of a live human game
 *    (clocks of a live game, draw/resign/abort controls, "live" game container,
 *    opponent is a human player card), it is OFF.
 *  - There is no setting, toggle, storage key or query parameter that is read here.
 *    The query string and hash are ignored on purpose, so no URL trick can switch it on.
 *  - Any exception => allowed:false.
 */
function detectMode(loc, doc) {
  const OFF = (mode, why) => ({ allowed: false, mode, reason: why });
  try {
    if (!loc || !doc) return OFF("unknown", "no page info");
    if (loc.protocol !== "https:" || loc.hostname !== "www.chess.com") {
      return OFF("unknown", "not www.chess.com");
    }
    // Path only. Query string and hash are never used.
    const path = loc.pathname.replace(/\/+$/, "").toLowerCase();

    let mode = null;
    if (path === "/analysis") mode = "analysis";
    else if (path === "/editor") mode = "setup";
    else if (path === "/play/computer") mode = "computer";
    else if (/^\/game\/computer\/\d+$/.test(path)) mode = "computer";
    if (!mode) return OFF("online-or-unknown", "URL is not an allowed mode");

    // The page must have a board, otherwise we cannot tell what we are looking at.
    if (!doc.querySelector("wc-chess-board, chess-board")) {
      return OFF("unknown", "no board found");
    }

    // Markers of a live game against a human. Any hit => OFF.
    const HUMAN_GAME_MARKERS = [
      '[data-cy="live-game"]', ".live-game-buttons-component", ".live-game-buttons",
      ".game-controls-component", '[data-cy="game-resign"]', '[data-cy="game-draw"]',
      ".new-game-buttons-component", ".play-quick-links-component",
      ".daily-game-footer-component", ".live-game-over-component"
    ];
    for (const sel of HUMAN_GAME_MARKERS) {
      if (doc.querySelector(sel)) return OFF("online-or-unknown", "live game marker: " + sel);
    }
    // On the computer page, the opponent must be a bot. A visible bot marker is required.
    if (mode === "computer") {
      const bot = doc.querySelector(
        '[class*="bot-"], .bot-selection-component, [data-cy="bot"], .computer-player, [class*="coach-"]'
      );
      if (!bot) return OFF("online-or-unknown", "cannot confirm a computer opponent");
    }
    return { allowed: true, mode, reason: "ok" };
  } catch (e) {
    return OFF("unknown", "error: " + e.message);
  }
}
if (typeof module !== "undefined") module.exports = { detectMode };
