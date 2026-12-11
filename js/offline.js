/* =====================================================
 * NavDar — Peta offline: cache tile IndexedDB + unduh area
 * ===================================================== */
(function () {
  "use strict";
  const N = window.__NavDar;
  const map = N.map, state = N.state;
  const $ = (id) => document.getElementById(id);

  /* ---------- IndexedDB helper ---------- */
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const rq = indexedDB.open("navdar-tiles", 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore("tiles");
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
    return dbp;
  }
  async function tileGet(key) {
    const d = await db();
    return new Promise((res) => {
      const rq = d.transaction("tiles").objectStore("tiles").get(key);
      rq.onsuccess = () => res(rq.result || null);
      rq.onerror = () => res(null);
    });
  }
  async function tilePut(key, blob) {
    const d = await db();
    return new Promise((res, rej) => {
      const tx = d.transaction("tiles", "readwrite");
      tx.objectStore("tiles").put(blob, key);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  }
  async function tileCount() {
    const d = await db();
    return new Promise((res) => {
      const rq = d.transaction("tiles").objectStore("tiles").count();
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => res(0);
    });
  }
  async function tileClear() {
    const d = await db();
    return new Promise((res) => {
      const tx = d.transaction("tiles", "readwrite");
      tx.objectStore("tiles").clear();
      tx.oncomplete = res; tx.onerror = res;
    });
  }

  const TOPO_URL = "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png";

  /* ---------- Layer dengan cache ---------- */
  const CachedTopo = L.TileLayer.extend({
    createTile: function (coords, done) {
      const tile = document.createElement("img");
      tile.src = ""; const key = coords.z + "/" + coords.x + "/" + coords.y;
      const url = L.TileLayer.prototype.getTileUrl.call(this, coords);
      const self = this;
      tileGet(key).then((hit) => {
        if (hit) {
          tile.src = URL.createObjectURL(hit);
          done(null, tile);
        } else {
          tile.src = url;
          tile.onload = () => {
            fetch(url).then((r) => r.ok ? r.blob() : null)
              .then((b) => b && tilePut(key, b)).catch(() => {});
            done(null, tile);
          };
          tile.onerror = () => done({ error: "offline & tidak di cache" }, tile);
        }
      });
      return tile;
    }
  });

  let cachedLayer = null;

  function enableOffline() {
    if (cachedLayer) return;
    if (state.baseLayer) map.removeLayer(state.baseLayer);
    cachedLayer = new CachedTopo(TOPO_URL, { maxZoom: 17, attribution: "&copy; OpenTopoMap (cache)" });
    cachedLayer.addTo(map);
    cachedLayer.bringToBack();
  }
  function disableOffline() {
    if (cachedLayer) { map.removeLayer(cachedLayer); cachedLayer = null; }
    if (state.baseLayer) { state.baseLayer.addTo(map); state.baseLayer.bringToBack(); }
  }

  $("chkOffline").addEventListener("change", (e) => {
    if (e.target.checked) enableOffline(); else disableOffline();
  });

  /* ---------- Unduh area saat ini ---------- */
  let busy = false;
  $("btnDownloadArea").addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    const status = $("dlStatus");
    try {
      const zBase = Math.round(map.getZoom());
      const zMax = Math.min(zBase + 2, 17);
      const tasks = [];
      for (let z = zBase; z <= zMax; z++) {
        const b = map.getBounds();
        const tl = map.project(b.getNorthWest(), z).divideBy(256).floor();
        const br = map.project(b.getSouthEast(), z).divideBy(256).floor();
        for (let x = tl.x; x <= br.x; x++) {
          for (let y = tl.y; y <= br.y; y++) {
            tasks.push({ z, x, y });
          }
        }
      }
      // batasi maksimum 600 tile
      const list = tasks.slice(0, 600);
      let ok = 0, skip = 0;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        const key = t.z + "/" + t.x + "/" + t.y;
        if (await tileGet(key)) { skip++; continue; }
        const sub = ["a", "b", "c"][(t.x + t.y) % 3];
        const url = TOPO_URL.replace("{s}", sub).replace("{z}", t.z).replace("{x}", t.x).replace("{y}", t.y);
        try {
          const r = await fetch(url);
          if (r.ok) { await tilePut(key, await r.blob()); ok++; }
        } catch (e) { /* lewati */ }
        status.textContent = "Mengunduh " + (i + 1) + "/" + list.length + " tile…";
        await new Promise((r) => setTimeout(r, 60)); // sopan ke server
      }
      status.textContent = "Selesai. Baru: " + ok + ", sudah ada: " + skip + ".";
      updateCount();
    } finally {
      busy = false;
    }
  });

  $("btnClearCache").addEventListener("click", async () => {
    await tileClear();
    updateCount();
    $("dlStatus").textContent = "Cache dihapus.";
  });

  async function updateCount() {
    const n = await tileCount();
    $("cacheCount").textContent = n + " tile tersimpan";
  }
  updateCount();

  N.offline = { enableOffline, disableOffline };
})();
