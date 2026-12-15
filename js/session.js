/* =====================================================
 * NavDar — penyimpanan sesi, rekaman GPS, dan PWA
 * ===================================================== */
(function () {
  "use strict";
  const N = window.__NavDar;
  const map = N.map, state = N.state;
  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = "navdar-session-v1";

  let saveTimer = null;
  let lastTrackPoint = null;
  let lastTrackTime = 0;

  function serializableSession() {
    const center = map.getCenter();
    return {
      version: 1,
      savedAt: new Date().toISOString(),
      map: { lat: center.lat, lng: center.lng, zoom: map.getZoom(), bearing: map.getBearing() },
      layer: state.layer,
      grid: state.grid,
      gridSize: $("gridSize") ? $("gridSize").value : "10000",
      declination: state.declination,
      waypoints: state.waypoints.map((w) => ({
        lat: w.lat, lng: w.lng, icon: w.icon, name: w.name
      })),
      measurePoints: state.measurePoints.map((p) => ({ lat: p.lat, lng: p.lng })),
      measureTotal: state.measureTotal,
      trackPoints: state.trackPoints.map((p) => ({
        lat: p.lat, lng: p.lng, accuracy: p.accuracy, timestamp: p.timestamp
      }))
    };
  }

  function saveSession() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(serializableSession()));
      } catch (e) {
        // Browser dapat menolak penyimpanan private mode/quota penuh.
      }
    }, 250);
  }

  function restoreMeasurePoints(points) {
    if (!Array.isArray(points) || points.length === 0) return;
    state.measurePoints = points.map((p) => L.latLng(p.lat, p.lng));
    state.measureTotal = 0;
    if (state.measurePoints.length > 1) {
      state.measureLayer = L.layerGroup().addTo(map);
      for (let i = 1; i < state.measurePoints.length; i++) {
        const a = state.measurePoints[i - 1], b = state.measurePoints[i];
        L.polyline([a, b], { color: "#2ecc71", weight: 2.5 }).addTo(state.measureLayer);
        state.measureTotal += map.distance(a, b);
        L.circleMarker(b, { radius: 4, color: "#2ecc71" }).addTo(state.measureLayer);
      }
    }
    if ($("measureInfo")) {
      $("measureInfo").innerHTML = "Titik: " + state.measurePoints.length +
        " — Total: <b>" + (state.measureTotal >= 1000 ?
          (state.measureTotal / 1000).toFixed(2) + " km" :
          Math.round(state.measureTotal) + " m") + "</b>";
    }
  }

  function restoreTrackPoints(points) {
    if (!Array.isArray(points) || points.length === 0) return;
    state.trackPoints = points.map((p) => ({
      lat: p.lat,
      lng: p.lng,
      accuracy: p.accuracy || null,
      timestamp: p.timestamp || null
    }));
    redrawTrack();
  }

  function restoreSession() {
    let saved;
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    } catch (e) {
      return;
    }
    if (!saved || saved.version !== 1) return;

    if (saved.gridSize && $("gridSize")) $("gridSize").value = saved.gridSize;
    if (typeof saved.declination === "number" && $("declIn")) {
      state.declination = saved.declination;
      $("declIn").value = String(saved.declination);
      $("declBadge").textContent = "Utara 0°, Mag " + Math.round(saved.declination) + "°";
    }
    if (saved.grid) {
      state.grid = saved.grid;
      document.querySelectorAll("#gridBtns button").forEach((b) =>
        b.classList.toggle("active", b.dataset.grid === saved.grid)
      );
      N.drawGrid();
    }
    if (saved.layer) {
      state.layer = saved.layer;
      document.querySelectorAll("#layerBtns button").forEach((b) =>
        b.classList.toggle("active", b.dataset.layer === saved.layer)
      );
      const activeLayer = document.querySelector("#layerBtns button.active");
      if (activeLayer) activeLayer.click();
    }

    if (Array.isArray(saved.waypoints)) {
      saved.waypoints.forEach((w) => N.addWaypoint(w.lat, w.lng, w.icon, w.name));
    }
    restoreMeasurePoints(saved.measurePoints);
    restoreTrackPoints(saved.trackPoints);

    if (saved.map) {
      map.setView([saved.map.lat, saved.map.lng], saved.map.zoom || map.getZoom());
      if (typeof saved.map.bearing === "number" && map.setBearing) {
        map.setBearing(saved.map.bearing);
      }
    }
  }

  function redrawTrack() {
    if (state.trackPolyline) map.removeLayer(state.trackPolyline);
    if (state.trackPoints.length < 2) {
      state.trackPolyline = null;
      return;
    }
    state.trackPolyline = L.polyline(
      state.trackPoints.map((p) => [p.lat, p.lng]),
      { color: "#33607A", weight: 4, opacity: 0.95 }
    ).addTo(map);
  }

  function updateTrackStatus() {
    const status = $("trackStatus");
    const button = $("btnTrack");
    if (!status || !button) return;
    if (state.trackRecording) {
      button.classList.add("active");
      button.textContent = "■ Hentikan Rekaman";
      const total = trackDistance();
      status.textContent = "Merekam — " + state.trackPoints.length + " titik — " +
        (total >= 1000 ? (total / 1000).toFixed(2) + " km" : Math.round(total) + " m");
    } else {
      button.classList.remove("active");
      button.textContent = "● Rekam Jalur";
      const total = trackDistance();
      status.textContent = state.trackPoints.length ?
        "Jalur tersimpan — " + state.trackPoints.length + " titik — " +
        (total >= 1000 ? (total / 1000).toFixed(2) + " km" : Math.round(total) + " m") :
        "Rekaman jalur belum aktif.";
    }
  }

  function trackDistance() {
    let total = 0;
    for (let i = 1; i < state.trackPoints.length; i++) {
      total += map.distance(
        [state.trackPoints[i - 1].lat, state.trackPoints[i - 1].lng],
        [state.trackPoints[i].lat, state.trackPoints[i].lng]
      );
    }
    return total;
  }

  function addTrackPosition(pos) {
    const point = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      timestamp: pos.timestamp
    };
    if (pos.coords.accuracy > 50) {
      updateTrackStatus();
      return;
    }

    const now = Date.now();
    if (lastTrackPoint) {
      const d = map.distance(
        [lastTrackPoint.lat, lastTrackPoint.lng],
        [point.lat, point.lng]
      );
      if (d < 5 || now - lastTrackTime < 2500) return;
    }

    state.trackPoints.push(point);
    lastTrackPoint = point;
    lastTrackTime = now;
    redrawTrack();
    updateTrackStatus();
    saveSession();
  }

  function startTrack() {
    if (!navigator.geolocation) {
      alert("Browser tidak mendukung GPS.");
      return;
    }
    if (state.trackRecording) {
      stopTrack();
      return;
    }
    state.trackRecording = true;
    lastTrackPoint = null;
    state.trackWatchId = navigator.geolocation.watchPosition(
      addTrackPosition,
      (err) => {
        const msg = err.code === err.PERMISSION_DENIED ?
          "Izin GPS ditolak." : "Sinyal GPS tidak tersedia.";
        $("trackStatus").textContent = msg;
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 2000 }
    );
    updateTrackStatus();
  }

  function stopTrack() {
    state.trackRecording = false;
    if (state.trackWatchId != null) {
      navigator.geolocation.clearWatch(state.trackWatchId);
      state.trackWatchId = null;
    }
    updateTrackStatus();
    saveSession();
  }

  if ($("btnTrack")) $("btnTrack").addEventListener("click", startTrack);
  if ($("btnTrackClear")) {
    $("btnTrackClear").addEventListener("click", () => {
      if (state.trackRecording) stopTrack();
      state.trackPoints = [];
      if (state.trackPolyline) {
        map.removeLayer(state.trackPolyline);
        state.trackPolyline = null;
      }
      lastTrackPoint = null;
      updateTrackStatus();
      saveSession();
    });
  }

  map.on("moveend zoomend", saveSession);
  map.on("rotate", saveSession);
  setInterval(saveSession, 10000);

  restoreSession();
  updateTrackStatus();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  N.session = {
    save: saveSession,
    startTrack,
    stopTrack,
    trackDistance
  };
})();
