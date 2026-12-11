/* =====================================================
 * NavDar — Azimut / Bearing antar waypoint
 * ===================================================== */
(function () {
  "use strict";
  const N = window.__NavDar;
  const map = N.map, state = N.state;
  const $ = (id) => document.getElementById(id);

  let line = null, endMarkers = [];

  function bearing(lat1, lon1, lat2, lon2) {
    const R = Math.PI / 180;
    const φ1 = lat1 * R, λ1 = lon1 * R, φ2 = lat2 * R, λ2 = lon2 * R;
    const y = Math.sin(λ2 - λ1) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(λ2 - λ1);
    let θ = Math.atan2(y, x) / R;
    return (θ + 360) % 360;
  }
  function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371000, r = Math.PI / 180;
    const φ1 = lat1 * r, φ2 = lat2 * r;
    const dφ = (lat2 - lat1) * r, dλ = (lon2 - lon1) * r;
    const a = Math.sin(dφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function fillSelects() {
    // hanya bangun ulang bila daftar waypoint berubah (hindari dropdown tertutup)
    const sig = state.waypoints.map((w) => w.id).join(",");
    if (sig === fillSelects._sig) return;
    fillSelects._sig = sig;
    [A, B].forEach((sel) => {
      const cur = sel.value;
      sel.innerHTML = '<option value="">— pilih —</option>' +
        state.waypoints.map((w) => '<option value="' + w.id + '">' + w.name + "</option>").join("");
      if (cur) sel.value = cur;
    });
  }

  function compute() {
    const A = $("aziA"), B = $("aziB");
    const wa = state.waypoints.find((w) => String(w.id) === A.value);
    const wb = state.waypoints.find((w) => String(w.id) === B.value);
    const out = $("aziOut");
    if (!wa || !wb) { out.innerHTML = '<span class="muted">Pilih dua waypoint.</span>'; clearDraw(); return; }
    const brg = bearing(wa.lat, wa.lng, wb.lat, wb.lng);
    const back = (brg + 180) % 360;
    const dist = haversine(wa.lat, wa.lng, wb.lat, wb.lng);
    const decl = state.declination || 0;
    const magBrg = (brg - decl + 360) % 360; // Magnetik = Utara Sejati − deklinasi (E+)
    out.innerHTML =
      '<div><span>Azimut maju</span><b>' + brg.toFixed(1) + '°</b></div>' +
      '<div><span>Azimut balik</span><b>' + back.toFixed(1) + '°</b></div>' +
      '<div><span>Azimut magnetik</span><b>' + magBrg.toFixed(1) + '°</b></div>' +
      '<div><span>Jarak</span><b>' + fmtDist(dist) + '</b></div>';
    draw(wa, wb, brg);
  }

  function fmtDist(m) { return m >= 1000 ? (m / 1000).toFixed(2) + " km" : Math.round(m) + " m"; }

  function draw(wa, wb, brg) {
    clearDraw();
    line = L.polyline([[wa.lat, wa.lng], [wb.lat, wb.lng]], { color: "#f39c12", weight: 3, dashArray: "6 6" }).addTo(map);
    endMarkers.push(L.circleMarker([wa.lat, wa.lng], { radius: 5, color: "#f39c12", fillColor: "#fff", fillOpacity: 1 }).addTo(map));
    endMarkers.push(L.circleMarker([wb.lat, wb.lng], { radius: 5, color: "#f39c12", fillColor: "#f39c12", fillOpacity: 1 }).addTo(map));
    endMarkers.push(L.marker([wb.lat, wb.lng], {
      icon: L.divIcon({ className: "measure-label", html: brg.toFixed(0) + "°", iconSize: [0, 0] }),
      interactive: false, zIndexOffset: 1000
    }).addTo(map));
  }
  function clearDraw() {
    if (line) { map.removeLayer(line); line = null; }
    endMarkers.forEach((m) => map.removeLayer(m));
    endMarkers = [];
  }

  const A = $("aziA"), B = $("aziB");
  A.addEventListener("change", compute);
  B.addEventListener("change", compute);
  // refresh dropdown saat waypoint berubah (polling ringan)
  setInterval(fillSelects, 1500);
  fillSelects();

  N.azimuth = { compute, bearing, haversine };
})();
