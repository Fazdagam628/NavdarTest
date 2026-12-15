/* =====================================================
 * NavDar — GPX import/export
 * ===================================================== */
(function () {
  "use strict";
  const N = window.__NavDar;
  const map = N.map, state = N.state, U = N.U;
  const $ = (id) => document.getElementById(id);

  function parseNum(v) {
    const n = parseFloat(v);
    return isNaN(n) ? null : n;
  }

  /* ---- IMPORT ---- */
  async function importGpx(file) {
    const text = await file.text();
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.querySelector("parsererror")) throw new Error("File GPX tidak valid.");
    const added = [];
    // waypoints & route points
    doc.querySelectorAll("wpt, rtept").forEach((p) => {
      const lat = parseNum(p.getAttribute("lat"));
      const lon = parseNum(p.getAttribute("lon"));
      if (lat == null || lon == null) return;
      const nm = (p.querySelector("name") || {}).textContent || "WP-" + added.length;
      const w = N.addWaypoint(lat, lon, "📍", nm.trim());
      added.push(w);
    });
    // track points -> polyline
    doc.querySelectorAll("trk, rte").forEach((trk) => {
      const pts = [];
      trk.querySelectorAll("trkpt, rtept").forEach((p) => {
        const lat = parseNum(p.getAttribute("lat"));
        const lon = parseNum(p.getAttribute("lon"));
        if (lat != null && lon != null) pts.push([lat, lon]);
      });
      if (pts.length > 1) {
        const nm = (trk.querySelector("name") || {}).textContent || "Track";
        L.polyline(pts, { color: "#2ecc71", weight: 3, dashArray: "8 4" })
          .bindPopup(nm).addTo(map);
        if (trk.tagName && trk.tagName.toLowerCase() === "trk") {
          state.trackPoints = pts.map((p) => ({ lat: p[0], lng: p[1], accuracy: null, timestamp: null }));
        }
        if (pts.length) map.flyToBounds(L.latLngBounds(pts));
      }
    });
    return added.length;
  }

  /* ---- EXPORT ---- */
  function gpxEscape(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function exportGpx() {
    const lines = [];
    const push = (s) => lines.push(s);
    const ts = new Date().toISOString();
    push('<?xml version="1.0" encoding="UTF-8"?>');
    push('<gpx version="1.1" creator="NavDar" xmlns="http://www.topografix.com/GPX/1/1">');
    push("  <metadata><time>" + ts + "</time></metadata>");
    state.waypoints.forEach((w) => {
      push("  <wpt lat=\"" + w.lat.toFixed(7) + "\" lon=\"" + w.lng.toFixed(7) + "\">");
      push("    <name>" + gpxEscape(w.name) + "</name>");
      push("    <sym>Waypoint</sym>");
      push("  </wpt>");
    });
    if (state.measurePoints && state.measurePoints.length > 1) {
      push("  <trk><name>Jalur Ukur</name><trkseg>");
      state.measurePoints.forEach((p) => {
        push("    <trkpt lat=\"" + p.lat.toFixed(7) + "\" lon=\"" + p.lng.toFixed(7) + "\"></trkpt>");
      });
      push("  </trkseg></trk>");
    }
    if (state.trackPoints && state.trackPoints.length > 1) {
      push("  <trk><name>Rekaman GPS</name><trkseg>");
      state.trackPoints.forEach((p) => {
        push("    <trkpt lat=\"" + p.lat.toFixed(7) + "\" lon=\"" + p.lng.toFixed(7) + "\">");
        push("      <time>" + new Date(p.timestamp || Date.now()).toISOString() + "</time>");
        push("    </trkpt>");
      });
      push("  </trkseg></trk>");
    }
    push("</gpx>");
    const blob = new Blob([lines.join("\n")], { type: "application/gpx+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "navdar_" + new Date().toISOString().slice(0, 10) + ".gpx";
    document.body.appendChild(a); a.click();
    URL.revokeObjectURL(a.href); a.remove();
  }

  /* ---- JSON export (backup waypoints) ---- */
  function exportJson() {
    const data = {
      type: "FeatureCollection",
      features: state.waypoints.map((w) => ({
        type: "Feature",
        properties: { name: w.name, icon: w.icon },
        geometry: { type: "Point", coordinates: [w.lng, w.lat] }
      }))
    };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = "navdar_waypoints.json";
    document.body.appendChild(a); a.click();
    URL.revokeObjectURL(a.href); a.remove();
  }

  $("gpxFile").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const n = await importGpx(f);
      alert("Berhasil import: " + n + " waypoint/titik.");
    } catch (err) {
      alert("Gagal import GPX: " + err.message);
    }
    e.target.value = "";
  });
  $("btnExportGpx").addEventListener("click", exportGpx);
  $("btnExportJson").addEventListener("click", exportJson);

  N.exportGpx = exportGpx;
  N.importGpx = importGpx;
})();
