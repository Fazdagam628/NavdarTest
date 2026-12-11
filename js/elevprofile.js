/* =====================================================
 * NavDar — Profil elevasi sepanjang jalur ukur
 * ===================================================== */
(function () {
  "use strict";
  const N = window.__NavDar;
  const map = N.map, state = N.state;
  const $ = (id) => document.getElementById(id);

  let hoverLine = null;

  function interpolate(pts, n) {
    // sampling n titik merata sepanjang polyline (haversine)
    const segs = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const d = map.distance(pts[i - 1], pts[i]);
      segs.push(d); total += d;
    }
    const out = [];
    for (let k = 0; k < n; k++) {
      const target = total * k / (n - 1);
      let acc = 0;
      for (let i = 0; i < segs.length; i++) {
        if (acc + segs[i] >= target || i === segs.length - 1) {
          const t = segs[i] ? (target - acc) / segs[i] : 0;
          const a = pts[i], b = pts[i + 1];
          out.push([a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t]);
          break;
        }
        acc += segs[i];
      }
    }
    return { samples: out, total };
  }

  async function fetchElevations(samples) {
    const lats = samples.map((p) => p[0].toFixed(5)).join(",");
    const lngs = samples.map((p) => p[1].toFixed(5)).join(",");
    const r = await fetch("https://api.open-meteo.com/v1/elevation?latitude=" + lats + "&longitude=" + lngs);
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    return j.elevation;
  }

  function drawChart(canvas, dists, elevs) {
    const ctx = canvas.getContext("2d");
    const W = canvas.width = canvas.clientWidth * 2;   // retina
    const H = canvas.height = canvas.clientHeight * 2;
    ctx.clearRect(0, 0, W, H);
    const pad = { l: 46, r: 12, t: 14, b: 22 };
    const min = Math.min(...elevs), max = Math.max(...elevs);
    const span = Math.max(max - min, 10) * 1.1;
    const x = (d) => pad.l + (d / dists[dists.length - 1]) * (W - pad.l - pad.r);
    const y = (e) => H - pad.b - ((e - min) / span) * (H - pad.t - pad.b);

    // area fill
    ctx.beginPath();
    ctx.moveTo(x(0), y(elevs[0]));
    for (let i = 1; i < elevs.length; i++) ctx.lineTo(x(dists[i]), y(elevs[i]));
    ctx.lineTo(x(dists[dists.length - 1]), H - pad.b);
    ctx.lineTo(x(0), H - pad.b);
    ctx.closePath();
    ctx.fillStyle = "rgba(39,174,96,.25)";
    ctx.fill();

    // garis profil
    ctx.beginPath();
    ctx.moveTo(x(0), y(elevs[0]));
    for (let i = 1; i < elevs.length; i++) ctx.lineTo(x(dists[i]), y(elevs[i]));
    ctx.strokeStyle = "#27ae60"; ctx.lineWidth = 2.5; ctx.stroke();

    // label sumbu
    ctx.fillStyle = "#9aa7b5"; ctx.font = "20px monospace";
    ctx.fillText(Math.round(max) + " m", 4, pad.t + 6);
    ctx.fillText(Math.round(min) + " m", 4, H - pad.b);
    ctx.fillText((dists[dists.length - 1] / 1000).toFixed(1) + " km", W - 70, H - 6);

    return { x, y };
  }

  async function build() {
    const pts = state.measurePoints;
    const info = $("profInfo"), wrap = $("profWrap");
    if (!pts || pts.length < 2) {
      info.textContent = "Buat jalur dulu lewat menu Ukur (minimal 2 titik).";
      wrap.style.display = "none";
      return;
    }
    info.textContent = "Mengambil data elevasi…";
    try {
      const n = Math.min(100, Math.max(20, pts.length * 4));
      const { samples, total } = interpolate(pts, n);
      const elevs = await fetchElevations(samples);
      // jarak kumulatif tiap sampel
      const dists = [0];
      for (let i = 1; i < samples.length; i++) {
        dists.push(dists[i - 1] + map.distance(samples[i - 1], samples[i]));
      }
      let gain = 0, loss = 0;
      for (let i = 1; i < elevs.length; i++) {
        const d = elevs[i] - elevs[i - 1];
        if (d > 0) gain += d; else loss -= d;
      }
      wrap.style.display = "block";
      const canvas = $("profCanvas");
      drawChart(canvas, dists, elevs);
      info.innerHTML = "Panjang: <b>" + (total / 1000).toFixed(2) + " km</b> — " +
        "Naik: <b>" + Math.round(gain) + " m</b> — Turun: <b>" + Math.round(loss) + " m</b> — " +
        "Max: <b>" + Math.round(Math.max(...elevs)) + " m</b>";
    } catch (e) {
      info.textContent = "Gagal mengambil elevasi (cek koneksi): " + e.message;
    }
  }

  $("btnProfile").addEventListener("click", build);

  N.profile = { build };
})();
