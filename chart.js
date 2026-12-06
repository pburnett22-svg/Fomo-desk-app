// Charts by hand on <canvas>, devicePixelRatio aware.
function setupCanvas(cv) {
  const dpr = window.devicePixelRatio || 1, r = cv.getBoundingClientRect();
  cv.width = Math.max(1, r.width * dpr); cv.height = Math.max(1, r.height * dpr);
  const ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [ctx, r.width, r.height];
}

// LIVE line chart: green line, gradient under it, dashed start line, marks above the line (rows never overlap).
function drawLine(cv, pts, marks, start) {
  const [c, W, H] = setupCanvas(cv); c.clearRect(0, 0, W, H);
  if (!pts || pts.length < 2) {
    c.fillStyle = "rgba(235,235,245,0.3)"; c.font = "14px -apple-system"; c.textAlign = "center";
    c.fillText("Waiting for the first trade", W / 2, H / 2); return;
  }
  const top = 46, bot = H - 10, t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  let lo = Math.min(start, ...pts.map(p => p[1])), hi = Math.max(start, ...pts.map(p => p[1]));
  if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
  const X = t => 16 + (W - 32) * (t1 === t0 ? 1 : (t - t0) / (t1 - t0)), Y = v => bot - (bot - top) * (v - lo) / (hi - lo);
  c.setLineDash([4, 4]); c.strokeStyle = "rgba(235,235,245,0.3)"; c.lineWidth = 1;
  c.beginPath(); c.moveTo(0, Y(start)); c.lineTo(W, Y(start)); c.stroke(); c.setLineDash([]);
  const g = c.createLinearGradient(0, top, 0, bot); g.addColorStop(0, "rgba(0,211,90,0.25)"); g.addColorStop(1, "rgba(0,211,90,0)");
  c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(X(p[0]), Y(p[1])) : c.moveTo(X(p[0]), Y(p[1])));
  c.lineTo(X(t1), bot); c.lineTo(X(t0), bot); c.closePath(); c.fillStyle = g; c.fill();
  c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(X(p[0]), Y(p[1])) : c.moveTo(X(p[0]), Y(p[1])));
  c.strokeStyle = "#00d35a"; c.lineWidth = 2; c.stroke();
  const color = {bought: "#0a84ff", sold: "#00d35a", stopped: "#ff453a"}, rows = [];
  c.font = "600 11px -apple-system"; c.textAlign = "center";
  (marks || []).filter(m => m.ts >= t0).forEach(m => {
    const x = X(m.ts), w = c.measureText(m.text).width + 12;
    let row = 0; while (rows[row] !== undefined && rows[row] > x - w / 2) row++;   // a later mark moves up a row
    rows[row] = x + w / 2;
    const y = top - 8 - row * 16;
    c.fillStyle = color[m.kind] || "#fff"; c.fillText(m.text, Math.min(W - w / 2, Math.max(w / 2, x)), Math.max(10, y));
  });
}

// 1-minute candles from db.prices + orange dashed exit line.
function drawCandles(cv, candles, exitLine) {
  const [c, W, H] = setupCanvas(cv); c.clearRect(0, 0, W, H);
  if (!candles || !candles.length) {
    c.fillStyle = "rgba(235,235,245,0.3)"; c.font = "14px -apple-system"; c.textAlign = "center";
    c.fillText("No prices yet", W / 2, H / 2); return;
  }
  let lo = Math.min(...candles.map(k => k[3])), hi = Math.max(...candles.map(k => k[2]));
  if (exitLine) { lo = Math.min(lo, exitLine); hi = Math.max(hi, exitLine); }
  if (hi - lo < 1e-15) { hi *= 1.01; lo *= 0.99; }
  const n = candles.length, bw = Math.max(2, Math.min(10, (W - 16) / n - 2));
  const Y = v => 8 + (H - 16) * (hi - v) / (hi - lo);
  candles.forEach((k, i) => {
    const x = 8 + i * (W - 16) / n, up = k[4] >= k[1];
    c.strokeStyle = c.fillStyle = up ? "#00d35a" : "#ff453a";
    c.beginPath(); c.moveTo(x + bw / 2, Y(k[2])); c.lineTo(x + bw / 2, Y(k[3])); c.stroke();
    c.fillRect(x, Y(Math.max(k[1], k[4])), bw, Math.max(1, Math.abs(Y(k[1]) - Y(k[4]))));
  });
  if (exitLine) { c.setLineDash([5, 4]); c.strokeStyle = "#ff9f0a"; c.beginPath(); c.moveTo(0, Y(exitLine)); c.lineTo(W, Y(exitLine)); c.stroke(); c.setLineDash([]); }
}
