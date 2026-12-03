/* Content script. Runs detectMode() (src/mode.js) every 500 ms.
 * allowed:false -> removes the panel and engine iframe, shows ONLY a notice.
 * No move, eval or hint is ever sent to or shown on a disallowed page. */
(() => {
  const HOST_ID = "ccoach-host";
  let ready = false, host = null, frame = null, lastFen = "", lastAllowed = false, lastMode = "";

  function removeAll() {
    if (host) { host.remove(); host = null; frame = null; }
    lastFen = "";
  }
  function showNotice() {
    if (host && host.dataset.kind === "notice") return;
    removeAll();
    host = document.createElement("div");
    host.id = HOST_ID; host.dataset.kind = "notice";
    const sh = host.attachShadow({ mode: "closed" });
    sh.innerHTML = `<style>.n{position:fixed;right:16px;bottom:16px;z-index:99999;background:#262421;color:#ddd;
      font:13px system-ui,sans-serif;padding:10px 14px;border-radius:8px;border:1px solid #444;max-width:260px}</style>
      <div class="n" dir="auto">Analysis is disabled during online play.<br>التحليل معطّل أثناء اللعب أونلاين.</div>`;
    document.documentElement.appendChild(host);
  }
  function showPanel() {
    if (host && host.dataset.kind === "panel") return;
    removeAll();
    host = document.createElement("div");
    host.id = HOST_ID; host.dataset.kind = "panel";
    host.style.cssText = "position:fixed;top:70px;right:16px;z-index:99999;width:340px;height:520px;";
    frame = document.createElement("iframe");
    ready = false; frame.onload = () => { ready = true; lastFen = ""; };
    frame.src = chrome.runtime.getURL("panel.html");
    frame.style.cssText = "width:100%;height:100%;border:0;border-radius:10px;box-shadow:0 6px 24px #0008;";
    host.appendChild(frame);
    document.documentElement.appendChild(host);
  }

  // ---- read the board from the DOM -> FEN (side to move guessed from last-move highlight)
  function readFen() {
    const board = document.querySelector("wc-chess-board, chess-board");
    if (!board) return null;
    const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
    const pieces = board.querySelectorAll(".piece");
    if (!pieces.length) return null;
    let n = 0;
    pieces.forEach(p => {
      const t = [...p.classList].find(c => /^[wb][pnbrqk]$/.test(c));
      const s = [...p.classList].find(c => /^square-\d\d$/.test(c));
      if (!t || !s) return;
      const f = +s[7] - 1, r = +s[8] - 1;
      if (f < 0 || f > 7 || r < 0 || r > 7) return;
      const ch = t[1]; grid[7 - r][f] = t[0] === "w" ? ch.toUpperCase() : ch; n++;
    });
    if (n < 2) return null;
    const rows = grid.map(row => { let o = "", e = 0;
      for (const c of row) { if (!c) e++; else { if (e) o += e; e = 0; o += c; } }
      return o + (e || ""); });
    const place = rows.join("/");
    // who just moved: a piece sitting on a highlighted square
    let turn = "w";
    const hl = [...board.querySelectorAll(".highlight")];
    for (const h of hl) {
      const s = [...h.classList].find(c => /^square-\d\d$/.test(c));
      const p = s && board.querySelector(".piece." + s);
      if (p) { const t = [...p.classList].find(c => /^[wb][pnbrqk]$/.test(c)); if (t) { turn = t[0] === "w" ? "b" : "w"; break; } }
    }
    let castle = "";
    const g = (r, f) => grid[r][f];
    if (g(7,4) === "K") { if (g(7,7) === "R") castle += "K"; if (g(7,0) === "R") castle += "Q"; }
    if (g(0,4) === "k") { if (g(0,7) === "r") castle += "k"; if (g(0,0) === "r") castle += "q"; }
    return `${place} ${turn} ${castle || "-"} - 0 1`;
  }

  function tick() {
    let res;
    try { res = detectMode(window.location, document); }
    catch (e) { res = { allowed: false, mode: "unknown" }; }
    if (!res || res.allowed !== true) { lastAllowed = false; showNotice(); return; }
    showPanel();
    if (!frame || !frame.contentWindow || !ready) return;
    const fen = readFen();
    const msg = { type: "ccoach-state", mode: res.mode, fen: fen };
    const key = JSON.stringify(msg);
    if (key !== lastFen) { lastFen = key; frame.contentWindow.postMessage(msg, new URL(chrome.runtime.getURL("")).origin); }
  }
  setInterval(tick, 500);
  tick();
})();
