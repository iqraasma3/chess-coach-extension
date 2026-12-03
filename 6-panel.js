import { Chess } from "./chess.js";

// Only run when embedded by the content script on www.chess.com (which only embeds it
// after detectMode() says allowed). Opened anywhere else, it stays inert.
const embedded = window.parent !== window &&
  location.ancestorOrigins && location.ancestorOrigins[0] === "https://www.chess.com";
const $ = id => document.getElementById(id);
if (!embedded) {
  document.body.innerHTML = "<p style='padding:16px'>This panel only runs inside chess.com analysis, computer and setup pages.</p>";
} else start();

function start() {
  let worker = null, curFen = null, domFen = null, manualFen = null, token = 0, results = {};
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
  const NAME = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

  function engine() {
    if (worker) return worker;
    worker = new Worker("./stockfish-18-lite-single.js");
    worker.onmessage = e => onLine(String(e.data));
    worker.postMessage("uci");
    worker.postMessage("setoption name MultiPV value 3");
    worker.postMessage("isready");
    return worker;
  }
  function analyze(fen) {
    let ch;
    try { ch = new Chess(fen); } catch (e) { $("moves").innerHTML = "<div class='m'>Invalid position</div>"; return; }
    curFen = fen; results = {}; token++;
    if (ch.isGameOver()) { render(ch, true); return; }
    const w = engine();
    w.postMessage("stop");
    w.postMessage("ucinewgame");
    w.postMessage("position fen " + fen);
    w.postMessage("go depth 18 movetime 4000");
  }
  function onLine(l) {
    if (!l.startsWith("info") || !l.includes(" pv ")) return;
    const mpv = +(/ multipv (\d+)/.exec(l) || [0, 1])[1];
    const cp = / score cp (-?\d+)/.exec(l), mate = / score mate (-?\d+)/.exec(l);
    const depth = +(/ depth (\d+)/.exec(l) || [0, 0])[1];
    const pv = l.split(" pv ")[1].trim().split(" ");
    results[mpv] = { cp: cp ? +cp[1] : null, mate: mate ? +mate[1] : null, pv, depth };
    render(new Chess(curFen));
  }
  function fmt(r, white) {
    const s = white ? 1 : -1;
    if (r.mate !== null) return "M" + Math.abs(r.mate) * (r.mate * s > 0 ? 1 : -1) ;
    const v = r.cp * s / 100; return (v > 0 ? "+" : "") + v.toFixed(1);
  }
  function uci(ch, u) { return ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); }

  function reason(fen, r) {
    const ch = new Chess(fen); const mover = ch.turn();
    const mv = uci(ch, r.pv[0]); const tags = [];
    if (r.mate !== null && r.mate > 0) tags.push(`Forced checkmate in ${r.mate}`);
    else if (r.mate !== null) tags.push(`Delays mate, but you are in trouble`);
    if (ch.isCheckmate()) tags.push("Checkmate");
    else if (ch.inCheck()) tags.push("Gives check");
    if (mv.flags.includes("k") || mv.flags.includes("q")) tags.push("Castles: king to safety");
    if (mv.isPromotion()) tags.push("Promotes the pawn");
    if (mv.captured) {
      const pre = new Chess(fen);
      const gain = VAL[mv.captured] - (VAL[mv.piece] > VAL[mv.captured] ? VAL[mv.piece] : 0);
      tags.push(`Captures a ${NAME[mv.captured]}`);
    }
    const fullmove = +fen.split(" ")[5] || 1;
    const backRank = mover === "w" ? "1" : "8";
    if (!mv.captured && (mv.piece === "n" || mv.piece === "b") && mv.from[1] === backRank) tags.push("Develops a piece");
    if (!mv.captured && mv.piece === "p" && ["d4","e4","d5","e5"].includes(mv.to)) tags.push("Takes the center");
    // threat: does the moved piece now attack something valuable or loose?
    if (!mv.captured && !ch.isGameOver()) {
      try {
        const f = ch.fen().split(" "); f[1] = mover; f[3] = "-";
        const t = new Chess(f.join(" "));
        const caps = t.moves({ verbose: true }).filter(m => m.from === mv.to && m.captured);
        const best = caps.sort((a, b) => VAL[b.captured] - VAL[a.captured])[0];
        if (best && VAL[best.captured] >= Math.max(3, VAL[mv.piece])) tags.push(`Threatens the ${NAME[best.captured]} on ${best.to}`);
      } catch (e) {}
    }
    if (r.pv[1] && !ch.isGameOver()) {
      try { const rep = uci(ch, r.pv[1]); tags.push(`Expect ${rep.san}`); } catch (e) {}
    }
    if (tags.length < 2 && r.mate === null) tags.push("Keeps the best evaluation");
    return tags.slice(0, 3).join(". ") + ".";
  }

  function render(ch, over) {
    const white = ch.turn() === "w";
    if (over) {
      $("moves").innerHTML = `<div class="m">${ch.isCheckmate() ? "Checkmate" : "Game over (draw)"}</div>`; return;
    }
    const top = results[1]; if (!top) return;
    const sc = top.mate !== null ? (top.mate * (white ? 1 : -1) > 0 ? 10000 : -10000) : top.cp * (white ? 1 : -1);
    const pct = 100 / (1 + Math.exp(-sc / 250));
    $("white").style.height = pct + "%";
    $("score").textContent = fmt(top, white);
    $("mode").textContent = "depth " + top.depth;
    $("moves").innerHTML = [1, 2, 3].map(i => {
      const r = results[i]; if (!r) return "";
      let san; try { san = uci(new Chess(curFen), r.pv[0]).san; } catch (e) { return ""; }
      let why = ""; try { why = reason(curFen, r); } catch (e) {}
      return `<div class="m"><div class="h"><span>${i}. ${san}</span><span class="e">${fmt(r, white)}</span></div><div class="r">${why}</div></div>`;
    }).join("");
  }

  function pick() {
    const stm = (document.querySelector("input[name=stm]:checked") || {}).value;
    let fen = manualFen || domFen;
    if (!fen) { $("src").textContent = "No board found. Paste a FEN."; return; }
    if (!manualFen && stm) { const p = fen.split(" "); p[1] = stm; fen = p.join(" "); }
    $("src").textContent = manualFen ? "Source: pasted FEN" : "Source: board on page";
    if (fen !== curFen) analyze(fen);
  }
  window.addEventListener("message", e => {
    if (e.source !== window.parent || e.origin !== "https://www.chess.com") return;
    const d = e.data; if (!d || d.type !== "ccoach-state") return;
    domFen = d.fen; pick();
  });
  $("go").onclick = () => {
    const v = $("fen").value.trim();
    if (!v) { manualFen = null; pick(); return; }
    try { new Chess(v); manualFen = v; pick(); } catch (e) { $("src").textContent = "Invalid FEN"; }
  };
  document.querySelectorAll("input[name=stm]").forEach(i => i.onchange = () => { curFen = null; pick(); });
}
