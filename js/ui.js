/* =====================================================
 * NavDar — UI: waypoint, ukur, cetak, cari, cursor, skala
 * Bergantung pada window.__NavDar {map,state,U,drawGrid,metersPerPixel}
 * ===================================================== */
(function () {
  "use strict";
  const N = window.__NavDar;
  const map = N.map, state = N.state, U = N.U;
  const $ = (id) => document.getElementById(id);
  map.options.zoomSnap = 0;        // zoom pecahan -> skala cetak lebih presisi
  map.options.zoomDelta = 0.5;

  /* ---------- util ---------- */
  const fmtDist = (m) => m >= 1000 ? (m / 1000).toFixed(2) + " km" : Math.round(m) + " m";
  const fmtScale = (n) => "1 : " + Math.round(n).toLocaleString("id-ID");
  const PRINT_PX_PER_MM = 96 / 25.4;                 // px per mm @96dpi cetak
  const PAPER = {
    A4:     { w: 297, h: 210 },
    A3:     { w: 420, h: 297 },
    letter: { w: 279, h: 216 }
  };

  /* =====================================================
   *  LAPISAN PETA
   * ===================================================== */
  document.querySelectorAll("#layerBtns button").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll("#layerBtns button").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      showLayer(b.dataset.layer);
    });
  });

  // rebuild layer karena app.js tidak expose objek tiles -> buat ulang di sini
  const TILES = {
    topo: () => L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
              { maxZoom: 17, attribution: "&copy; OpenTopoMap" }),
    osm:  () => L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
              { maxZoom: 19, attribution: "&copy; OpenStreetMap" }),
    sat:  () => L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
              { maxZoom: 19, attribution: "&copy; Esri" }),
    hybrid: () => L.layerGroup([
              L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { attribution: "&copy; Esri" }),
              L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { opacity: 0.8 })
            ])
  };
  function showLayer(name) {
    if (state.baseLayer) map.removeLayer(state.baseLayer);
    state.baseLayer = TILES[name]();
    state.baseLayer.addTo(map);
    state.baseLayer.bringToBack();
  }
  showLayer("topo");

  /* =====================================================
   *  GRID
   * ===================================================== */
  document.querySelectorAll("#gridBtns button").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll("#gridBtns button").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      state.grid = b.dataset.grid;
      N.drawGrid();
    });
  });
  $("gridSize").addEventListener("change", () => N.drawGrid());

  /* =====================================================
   *  SKALA BAR + SKALA SAAT INI
   * ===================================================== */
  function updateScale() {
    const mpp = N.metersPerPixel();
    const nice = [10, 20, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 25000];
    let dist = nice[nice.length - 1];
    for (const d of nice) { if (d / mpp >= 60) { dist = d; break; } }
    $("scaleBar").style.width = Math.round(dist / mpp) + "px";
    $("scaleLabel").textContent = fmtDist(dist);
    const printScale = mpp * PRINT_PX_PER_MM * 1000; // m/px * px/mm * 1000mm/m
    $("currentScaleTxt").textContent = fmtScale(printScale);
  }

  /* =====================================================
   *  POSISI PIVOT TENGAH + ELEVASI
   * ===================================================== */
  let elevTimer = null, lastElevQ = "";

  function updateCenterPosition() {
    const center = map.getCenter();
    $("cLatLon").textContent = U.fmtDMS(center.lat, true) + "  " + U.fmtDMS(center.lng, false);
    $("cUtm").textContent = U.fmtUtm(center.lat, center.lng);
    if (elevTimer) clearTimeout(elevTimer);
    elevTimer = setTimeout(() => {
      elevTimer = null;
      const pivot = map.getCenter();
      const q = pivot.lat.toFixed(3) + "," + pivot.lng.toFixed(3);
      if (q === lastElevQ) return;
      lastElevQ = q;
      fetch("https://api.open-meteo.com/v1/elevation?latitude=" + pivot.lat.toFixed(4) + "&longitude=" + pivot.lng.toFixed(4))
        .then((r) => r.json())
        .then((j) => {
          const current = map.getCenter();
          if (q === current.lat.toFixed(3) + "," + current.lng.toFixed(3)) {
            $("cElev").textContent = j && j.elevation ? Math.round(j.elevation[0]) + " m" : "-";
          }
        })
        .catch(() => {
          const current = map.getCenter();
          if (q === current.lat.toFixed(3) + "," + current.lng.toFixed(3)) $("cElev").textContent = "-";
        });
    }, 450);
  }
  map.on("move", updateCenterPosition);

  /* =====================================================
   *  WAYPOINT
   * ===================================================== */
  state.placingWpt = false;
  $("btnAddWpt").addEventListener("click", () => {
    if (state.placingWpt) {
      const center = map.getCenter();
      addWaypoint(center.lat, center.lng);
      state.placingWpt = false;
    } else {
      state.placingWpt = true;
    }
    $("btnAddWpt").classList.toggle("active", state.placingWpt);
    $("btnAddWpt").textContent = state.placingWpt ? "Simpan pusat" : "+ Titik";
  });
  $("btnClearWpt").addEventListener("click", () => {
    state.waypoints.forEach((w) => map.removeLayer(w.marker));
    state.waypoints = []; renderWptList();
  });
  $("btnClearMarks").addEventListener("click", () => $("btnClearWpt").click());

  function addWaypoint(lat, lng, icon, name) {
    const id = ++state.wptId;
    icon = icon || $("wptIcon").value;
    name = name || ("WP-" + String(id).padStart(2, "0"));
    const marker = L.marker([lat, lng], {
      icon: L.divIcon({ className: "wpt-div", html: '<div class="wpt-pin">' + icon + '</div><div class="wpt-name">' + name + '</div>', iconSize: [0, 0], iconAnchor: [0, 0] }),
      draggable: true
    }).addTo(map);
    const w = { id, lat, lng, icon, name, marker };
    marker.on("dragend", () => { w.lat = marker.getLatLng().lat; w.lng = marker.getLatLng().lng; renderWptList(); });
    state.waypoints.push(w);
    renderWptList();
    return w;
  }

  function renderWptList() {
    const list = $("wptList"); list.innerHTML = "";
    state.waypoints.forEach((w) => {
      const row = document.createElement("div"); row.className = "wpt-item";
      row.innerHTML =
        '<span class="ico">' + w.icon + "</span>" +
        '<input class="wname" value="' + w.name.replace(/"/g, "&quot;") + '">' +
        '<span class="wcoord">' + w.lat.toFixed(5) + "," + w.lng.toFixed(5) + "</span>" +
        '<button class="wgo" title="Pergi">◎</button>' +
        '<button class="wdel" title="Hapus">✕</button>';
      row.querySelector(".wname").addEventListener("input", (e) => {
        w.name = e.target.value; refreshMarker(w);
      });
      row.querySelector(".wgo").addEventListener("click", () => map.flyTo([w.lat, w.lng], Math.max(map.getZoom(), 15)));
      row.querySelector(".wdel").addEventListener("click", () => {
        map.removeLayer(w.marker);
        state.waypoints = state.waypoints.filter((x) => x.id !== w.id); renderWptList();
      });
      list.appendChild(row);
    });
  }
  function refreshMarker(w) {
    w.marker.setIcon(L.divIcon({ className: "wpt-div", html: '<div class="wpt-pin">' + w.icon + '</div><div class="wpt-name">' + w.name + '</div>', iconSize: [0, 0], iconAnchor: [0, 0] }));
  }

N.addWaypoint = addWaypoint;

  /* =====================================================
   *  UKUR JARAK
   * ===================================================== */
  $("btnMeasure").addEventListener("click", () => {
    state.measuring = !state.measuring;
    $("btnMeasure").classList.toggle("active", state.measuring);
    $("btnMeasure").textContent = state.measuring ? "Berhenti" : "Mulai";
    $("btnMeasurePoint").disabled = !state.measuring;
    if (state.measuring) {
      state.measureLayer = L.layerGroup().addTo(map);
      state.measurePoints = []; state.measureTotal = 0;
    }
  });
  $("btnMeasureClear").addEventListener("click", () => {
    if (state.measureLayer) { map.removeLayer(state.measureLayer); state.measureLayer = null; }
    state.measurePoints = []; state.measureTotal = 0;
    if (state.measuring) state.measureLayer = L.layerGroup().addTo(map);
    $("measureInfo").textContent = "Aktifkan ukur, arahkan pivot tengah, lalu tambah titik.";
  });

  function addMeasurePoint() {
    if (!state.measuring) return;
    const point = map.getCenter();
    const pts = state.measurePoints;
    if (pts.length) {
      L.polyline([pts[pts.length - 1], point], { color: "#2ecc71", weight: 2.5 }).addTo(state.measureLayer);
      const d = map.distance(pts[pts.length - 1], point);
      state.measureTotal += d;
      L.marker(point, { icon: L.divIcon({ className: "measure-label", html: fmtDist(state.measureTotal), iconSize: [0, 0] }), interactive: false }).addTo(state.measureLayer);
    } else {
      L.circleMarker(point, { radius: 4, color: "#2ecc71" }).addTo(state.measureLayer);
    }
    state.measurePoints.push(point);
    L.polyline(state.measurePoints, { color: "#2ecc71", weight: 2.5, dashArray: "6 4" }).addTo(state.measureLayer);
    $("measureInfo").innerHTML = "Titik: " + state.measurePoints.length + " — Total: <b>" + fmtDist(state.measureTotal) + "</b>";
  }
  $("btnMeasurePoint").addEventListener("click", addMeasurePoint);

  /* =====================================================
   *  DEKLINASI -> panah utara magnetik
   * ===================================================== */
  $("declIn").addEventListener("input", () => {
    const d = parseFloat($("declIn").value) || 0;
    state.declination = d;
    updateBearingDisplay();
  });

  /* =====================================================
   * ROTASI PETA + KOMPAS
   * ===================================================== */
  function updateBearingDisplay() {
    const bearing = ((map.getBearing() % 360) + 360) % 360;
    const magneticBearing = (bearing + state.declination + 360) % 360;
    const signedBearing = ((bearing + 180) % 360 + 360) % 360 - 180;
    $("trueNorthGroup").setAttribute("transform", "rotate(" + bearing + " 50 50)");
    $("magArrow").setAttribute("transform", "rotate(" + magneticBearing + " 50 50)");
    $("mapBearing").value = String(Math.round(signedBearing));
    $("mapBearingValue").textContent = Math.round(signedBearing) + "°";
    $("declBadge").textContent = "Utara " + Math.round(bearing) + "°, Mag " + Math.round(magneticBearing) + "°";
  }
  $("mapBearing").addEventListener("input", () => {
    map.setBearing(Number($("mapBearing").value));
  });
  $("btnResetBearing").addEventListener("click", () => map.resetNorth({ animate: true }));
  map.on("rotate", updateBearingDisplay);
  updateBearingDisplay();

  /* =====================================================
   *  CETAK / FRAME
   * ===================================================== */
  function frameDims() {
    const p = PAPER[$("paperSize").value];
    const landscape = $("paperOrient").value === "landscape";
    const mW = landscape ? p.w : p.h;
    const mH = landscape ? p.h : p.w;
    const margin = 14; // mm total (margin @page 8mm kiri/kanan + sedikit)
    return { w: mW - margin, h: mH - margin };
  }
  function updateFrame() {
    let f = $("printFrame");
    if (!f) { f = document.createElement("div"); f.id = "printFrame"; map.getContainer().appendChild(f); }
    const d = frameDims();
    f.style.width = d.w + "mm";
    f.style.height = d.h + "mm";
    f.style.left = "50%";
    f.style.top = "50%";
    f.style.transform = "translate(-50%,-50%) scale(0.55)";
    f.style.transformOrigin = "center center";
    state.frameShown = true;
  }
  ["paperSize", "paperOrient", "targetScale"].forEach((id) => $(id).addEventListener("change", updateFrame));
  updateFrame();

  $("btnFitFrame").addEventListener("click", () => {
    const S = parseInt($("targetScale").value, 10);
    const c = map.getCenter();
    const mpp = S / (PRINT_PX_PER_MM * 1000); // m per px untuk skala S
    const z = Math.log2(156543.03392 * Math.cos(c.lat * Math.PI / 180) / mpp);
    map.setZoom(z);
  });

  function escapePrintText(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function getActiveText(selector) {
    const active = document.querySelector(selector + " .active");
    return active ? active.textContent.trim() : "-";
  }

  function populatePrintMetadata() {
    const now = new Date();
    const center = map.getCenter();
    const bounds = map.getBounds();
    const bearing = typeof map.getBearing === "function"
      ? ((map.getBearing() % 360) + 360) % 360
      : 0;
    const magneticBearing = (bearing + state.declination + 360) % 360;
    const mpp = N.metersPerPixel();
    const currentScale = mpp * PRINT_PX_PER_MM * 1000;
    const targetScale = parseInt($("targetScale").value, 10);
    const paper = $("paperSize").value + " / " +
      ($("paperOrient").value === "landscape" ? "Lanskap" : "Potret");
    const grid = state.grid === "none" ? "Tanpa grid" :
      state.grid === "utm" ? "UTM " + ($("gridSize").value / 1000) + " km" :
      state.grid === "mgrs" ? "MGRS " + ($("gridSize").value / 1000) + " km" :
      "Lintang/Bujur";
    const layer = getActiveText("#layerBtns");
    const elevation = $("cElev").textContent || "-";

    $("printTitle").textContent = $("mapTitleBox").textContent || "PETA NAVIGASI DARAT";
    $("printDate").textContent =
      now.toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" }) +
      " " + now.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    $("printCenterLatLon").textContent =
      "Pusat Lat/Lon: " + U.fmtDMS(center.lat, true) + " " + U.fmtDMS(center.lng, false);
    $("printUTMref").textContent = "Pusat UTM: " + U.fmtUtm(center.lat, center.lng);
    $("printElevation").textContent = "Elevasi pusat: " + elevation;

    $("printMapInfo").innerHTML =
      "<b>PARAMETER PETA</b><br>" +
      "Lapisan: " + escapePrintText(layer) + "<br>" +
      "Skala target: " + fmtScale(targetScale) + "<br>" +
      "Skala tampilan: " + fmtScale(currentScale) + "<br>" +
      "Kertas: " + escapePrintText(paper) + "<br>" +
      "Grid: " + escapePrintText(grid) + "<br>" +
      "Rotasi: " + Math.round(bearing) + "°<br>" +
      "Deklinasi: " + (state.declination >= 0 ? "+" : "") + state.declination + "°<br>" +
      "Utara sejati: " + Math.round(bearing) + "°<br>" +
      "Utara magnetik: " + Math.round(magneticBearing) + "°<br>" +
      "Zoom: " + map.getZoom().toFixed(2);

    let legendText =
      "<div>■ Jalur ukur: " + (state.measurePoints.length ? fmtDist(state.measureTotal) : "tidak ada") + "</div>" +
      "<div>● Jalur GPS: " + (state.trackPoints.length ?
        state.trackPoints.length + " titik" : "tidak ada") + "</div>" +
      "<div>▲ " + state.waypoints.length + " waypoint</div>" +
      "<div>+ Pivot pusat peta</div>" +
      "<div>▲ Utara sejati / ◇ Utara magnetik</div>" +
      "<div>Sumber: " + escapePrintText(layer) + "</div>" +
      "<div>Peta cetak, bukan sebagai satu-satunya acuan lapangan.</div>";

    if ($("aziOut")) {
      const aziText = $("aziOut").textContent.replace(/\s+/g, " ").trim();
      legendText += "<div>Azimut: " + escapePrintText(aziText) + "</div>";
    }
    if ($("profInfo")) {
      const profText = $("profInfo").textContent.replace(/\s+/g, " ").trim();
      if (profText) legendText += "<div>Profil: " + escapePrintText(profText) + "</div>";
    }
    $("printLegendContent").innerHTML = legendText;

    $("printBounds").innerHTML =
      "<b>BATAS CETAK</b><br>" +
      "NW " + U.fmtDMS(bounds.getNorth(), true) + " " + U.fmtDMS(bounds.getWest(), false) + "<br>" +
      "SE " + U.fmtDMS(bounds.getSouth(), true) + " " + U.fmtDMS(bounds.getEast(), false) + "<br>" +
      "PUSAT " + U.fmtUtm(center.lat, center.lng);

    if (state.waypoints.length) {
      $("printWaypointList").innerHTML =
        "<b>WAYPOINT</b><br>" +
        state.waypoints.map((w) =>
          escapePrintText(w.icon) + " " + escapePrintText(w.name) +
          " — " + U.fmtUtm(w.lat, w.lng)
        ).join("<br>");
    } else {
      $("printWaypointList").innerHTML = "<b>WAYPOINT</b><br>Tidak ada waypoint.";
    }

    fetch("https://api.open-meteo.com/v1/elevation?latitude=" + center.lat.toFixed(4) +
      "&longitude=" + center.lng.toFixed(4))
      .then((r) => r.ok ? r.json() : Promise.reject())
      .then((j) => {
        if (j && j.elevation && j.elevation.length) {
          $("printElevation").textContent =
            "Elevasi pusat: " + Math.round(j.elevation[0]) + " m";
        }
      })
      .catch(() => {});
  }

  function applyPrintPageSize() {
    const size = $("paperSize").value;
    const orientation = $("paperOrient").value;
    const cssSize = size === "letter" ? "letter" :
      size === "A3" ? "A3" : "A4";
    let style = $("printPageStyle");
    if (!style) {
      style = document.createElement("style");
      style.id = "printPageStyle";
      document.head.appendChild(style);
    }
    style.textContent = '@page{size:' + cssSize + ' ' + orientation + ';margin:8mm}';
  }

  $("btnPrint").addEventListener("click", () => {
    applyPrintPageSize();
    populatePrintMetadata();
    map.invalidateSize();
    window.setTimeout(() => window.print(), 100);
  });

  window.addEventListener("beforeprint", () => {
    applyPrintPageSize();
    populatePrintMetadata();
  });
  window.addEventListener("afterprint", () => {
    map.invalidateSize();
  });

  /* =====================================================
   *  CARI LOKASI
   * ===================================================== */
  $("btnSearch").addEventListener("click", doSearch);
  $("searchInput").addEventListener("keydown", (e) => { if (e.key === "Enter") doSearch(); });
  function doSearch() {
    const q = $("searchInput").value.trim();
    if (!q) return;
    // koordinat "lat, lon" atau "lat lon"
    const m = q.match(/^(-?\d+\.?\d*)\s*[,\s]\s*(-?\d+\.?\d*)$/);
    if (m) {
      const lat = parseFloat(m[1]), lng = parseFloat(m[2]);
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        map.flyTo([lat, lng], Math.max(map.getZoom(), 15)); return;
      }
    }
    // UTM kasar: "zoneN easting northing" (diabaikan jika tidak cocok)
    fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" + encodeURIComponent(q), { headers: { "Accept-Language": "id" } })
      .then((r) => r.json())
      .then((j) => {
        if (j && j.length) {
          const r0 = j[0];
          map.flyTo([+r0.lat, +r0.lon], 14);
          L.marker([+r0.lat, +r0.lon]).addTo(map).bindPopup(r0.display_name).openPopup();
        } else { alert("Lokasi tidak ditemukan: " + q); }
      })
      .catch(() => alert("Gagal mencari (cek koneksi)."));
  }

  /* =====================================================
   *  GPS — lokasi user saat pertama dijalankan
   * ===================================================== */
  let userLocMarker = null, userAccCircle = null;

  function locateUser() {
    if (!navigator.geolocation) {
      alert("Browser tidak mendukung GPS.");
      return;
    }
    const btn = $("btnLocate");
    const orig = btn ? btn.textContent : "";
    if (btn) { btn.textContent = "📡 Mencari…"; btn.disabled = true; }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const ll = [pos.coords.latitude, pos.coords.longitude];
        const acc = pos.coords.accuracy || 50;

        if (userLocMarker) map.removeLayer(userLocMarker);
        if (userAccCircle) map.removeLayer(userAccCircle);

        userLocMarker = L.marker(ll, {
          icon: L.divIcon({
            className: "user-loc",
            html: '<div class="user-dot"></div><div class="user-pulse"></div>',
            iconSize: [24, 24], iconAnchor: [12, 12]
          }),
          interactive: false, zIndexOffset: 1000
        }).addTo(map);

        userAccCircle = L.circle(ll, {
          radius: acc, color: "#3498db", weight: 1,
          fillColor: "#3498db", fillOpacity: 0.08, interactive: false
        }).addTo(map);

        // zoom adaptif: makin akurat makin dekat
        let z = 16;
        if (acc < 30) z = 17;
        else if (acc > 300) z = 14;
        map.setView(ll, z);

        if (btn) { btn.textContent = orig; btn.disabled = false; }
      },
      (err) => {
        if (btn) { btn.textContent = orig; btn.disabled = false; }
        // diam: tetap pada posisi default bila izin ditolak
        if (err.code === err.PERMISSION_DENIED) {
          alert("Izin lokasi ditolak. Peta tetap pada posisi default. Klik 'Lokasi Saya' untuk mencoba lagi.");
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }

  // jalankan otomatis saat pertama load
  map.whenReady(() => { setTimeout(locateUser, 300); });
  $("btnLocate").addEventListener("click", locateUser);

  /* =====================================================
   *  TOGGLE PANEL + MAP EVENTS
   * ===================================================== */
  const panel = $("panel");
  const mobileMenu = $("btnMobileMenu");
  const panelBackdrop = $("panelBackdrop");
  const mobileViewport = window.matchMedia("(max-width: 760px)");
  function setPanelOpen(open) {
    const mobile = mobileViewport.matches;
    panel.classList.toggle("collapsed", !open);
    panel.inert = mobile && !open;
    panel.setAttribute("aria-hidden", String(mobile && !open));
    document.body.classList.toggle("mobile-menu-open", open && mobile);
    mobileMenu.classList.toggle("is-open", open && mobile);
    mobileMenu.setAttribute("aria-expanded", String(open && mobile));
    mobileMenu.setAttribute("aria-label", open && mobile ? "Tutup menu" : "Buka menu");
    setTimeout(() => map.invalidateSize(), 260);
  }
  if (mobileViewport.matches) setPanelOpen(false);
  $("btnTogglePanel").addEventListener("click", () => {
    setPanelOpen(panel.classList.contains("collapsed"));
  });
  mobileMenu.addEventListener("click", () => {
    setPanelOpen(panel.classList.contains("collapsed"));
  });
  panelBackdrop.addEventListener("click", () => setPanelOpen(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && mobileViewport.matches && !panel.classList.contains("collapsed")) {
      setPanelOpen(false);
      mobileMenu.focus();
    }
  });
  mobileViewport.addEventListener("change", (e) => setPanelOpen(!e.matches));
  setTimeout(() => { map.invalidateSize(); }, 400);

  map.on("moveend zoomend rotate", () => { N.drawGrid(); updateScale(); });
  map.whenReady(() => { N.drawGrid(); updateScale(); updateCenterPosition(); });
})();
