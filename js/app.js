/* =====================================================
 * NavDar — aplikasi peta cetak navigasi darat
 * ===================================================== */
(function () {
  "use strict";
  const U = window.NavUtm;

  /* ---------------- STATE ---------------- */
  const map = L.map("map", {
    center: [-6.9175, 107.6191],  // Bandung, Jawa Barat
    zoom: 14,
    zoomControl: true,
    worldCopyJump: true,
    rotate: true,
    bearing: 0,
    pitch: 0,
    rotateControl: false,
    shiftKeyRotate: false,
    pitchDrag: false
  });
  // lapisan dasar dikelola oleh ui.js (showLayer)

  /* ---------------- STATE ---------------- */
  const state = {
    layer: "topo",
    grid:  "utm",
    gridLayer: null,
    waypoints: [],
    wptId: 0,
    measuring: false,
    measureLayer: null,
    measurePoints: [],
    measureTotal: 0,
    trackRecording: false,
    trackPoints: [],
    trackPolyline: null,
    trackWatchId: null,
    declination: 0,
    paper: { size: "A4", orient: "landscape" },
    frameShown: false
  };

  /* =====================================================
   *  GRID OVERLAY (UTM / LatLon / MGRS)
   * ===================================================== */
  function clearGrid() {
    if (state.gridLayer) { map.removeLayer(state.gridLayer); state.gridLayer = null; }
  }

  function metersPerPixel() {
    const c = map.getCenter();
    return 156543.03392 * Math.cos(c.lat * Math.PI / 180) / Math.pow(2, map.getZoom());
  }

  function drawGrid() {
    clearGrid();
    if (state.grid === "none") return;
    const g = L.layerGroup().addTo(map);
    state.gridLayer = g;
    const b = map.getBounds();
    const zoom = map.getZoom();

    if (state.grid === "latlon") {
      // step derajat adaptif berdasarkan zoom
      let deg;
      if (zoom >= 15) deg = 0.005;
      else if (zoom >= 13) deg = 0.01;
      else if (zoom >= 11) deg = 0.05;
      else if (zoom >= 9) deg = 0.1;
      else deg = 0.5;
      const south = Math.floor(b.getSouth() / deg) * deg;
      const north = Math.ceil(b.getNorth() / deg) * deg;
      const west = Math.floor(b.getWest() / deg) * deg;
      const east = Math.ceil(b.getEast() / deg) * deg;
      for (let lat = south; lat <= north + 1e-9; lat += deg) {
        L.polyline([[lat, west], [lat, east]], { color: "#fff", weight: 1, opacity: 0.35, interactive: false }).addTo(g);
        L.marker([lat, b.getWest()], { icon: gridLabel(fmtLat(lat)), interactive: false }).addTo(g);
      }
      for (let lon = west; lon <= east + 1e-9; lon += deg) {
        L.polyline([[b.getSouth(), lon], [b.getNorth(), lon]], { color: "#fff", weight: 1, opacity: 0.35, interactive: false }).addTo(g);
        L.marker([b.getNorth(), lon], { icon: gridLabel(fmtLon(lon)), interactive: false }).addTo(g);
      }
      return;
    }

    // UTM / MGRS
    const stepM = parseInt(document.getElementById("gridSize").value, 10) || 10000;
    const tl = b.getNorthWest(), br = b.getSouthEast();
    const utmTL = U.ll2utm(tl.lat, tl.lng);
    const utmBR = U.ll2utm(br.lat, br.lng);
    const z = utmTL.zone;
    const eStart = Math.floor(Math.min(utmTL.easting, utmBR.easting) / stepM) * stepM;
    const eEnd   = Math.ceil(Math.max(utmTL.easting, utmBR.easting) / stepM) * stepM;
    const nStart = Math.floor(Math.min(utmTL.northing, utmBR.northing) / stepM) * stepM;
    const nEnd   = Math.ceil(Math.max(utmTL.northing, utmBR.northing) / stepM) * stepM;
    const south = utmTL.south || utmBR.south;

    let count = 0;
    for (let e = eStart; e <= eEnd; e += stepM) {
      if (count++ > 200) break;
      const ll1 = U.utm2ll(e, nStart, z, south);
      const ll2 = U.utm2ll(e, nEnd, z, south);
      L.polyline([ll1, ll2], { color: "#ffd24a", weight: 1, opacity: 0.5, interactive: false }).addTo(g);
      L.marker(ll1, { icon: gridLabel(Math.round(e / 1000) + "km"), interactive: false }).addTo(g);
    }
    count = 0;
    for (let n = nStart; n <= nEnd; n += stepM) {
      if (count++ > 200) break;
      const ll1 = U.utm2ll(eStart, n, z, south);
      const ll2 = U.utm2ll(eEnd, n, z, south);
      L.polyline([ll1, ll2], { color: "#ffd24a", weight: 1, opacity: 0.5, interactive: false }).addTo(g);
      const lab = (state.grid === "mgrs") ? U.toMGRS(ll1.lat, ll1.lng, 3).split(" ").slice(0,2).join(" ") : (Math.round(n / 1000) + "km");
      L.marker(ll1, { icon: gridLabel(lab), interactive: false }).addTo(g);
    }
  }

  function gridLabel(text) {
    return L.divIcon({ className: "grid-label", html: text, iconSize: null, iconAnchor: [0, 0] });
  }
  function fmtLat(v) { return v.toFixed(4) + "°"; }
  function fmtLon(v) { return v.toFixed(4) + "°"; }

  /* expose for other modules via window */
  window.__NavDar = { map, state, U, drawGrid, metersPerPixel };
})();
