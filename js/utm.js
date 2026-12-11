/* =========================================================
 * utm.js — Konversi WGS84 <-> UTM & MGRS (mandiri, tanpa dependensi)
 * ========================================================= */
(function (global) {
  "use strict";

  const a = 6378137.0;              // semi-major axis WGS84
  const f = 1 / 298.257223563;      // flattening
  const e2 = 2 * f - f * f;
  const ep2 = e2 / (1 - e2);
  const K0 = 0.9996;

  // ---- lat/lon -> UTM ---------------------------------------------
  function ll2utm(lat, lon, zone) {
    if (!zone) zone = Math.floor((lon + 180) / 6) + 1;
    const lon0 = (zone - 1) * 6 - 180 + 3;
    const rad = Math.PI / 180;
    const phi = lat * rad, lam = lon * rad, lam0 = lon0 * rad;
    const sinP = Math.sin(phi), cosP = Math.cos(phi), tanP = Math.tan(phi);
    const N = a / Math.sqrt(1 - e2 * sinP * sinP);
    const T = tanP * tanP;
    const C = ep2 * cosP * cosP;
    const A = (lam - lam0) * cosP;
    const M = a * ((1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256) * phi
      - (3 * e2 / 8 + 3 * e2 * e2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * phi)
      + (15 * e2 * e2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * phi)
      - (35 * e2 ** 3 / 3072) * Math.sin(6 * phi));
    const east = K0 * N * (A + (1 - T + C) * A ** 3 / 6
      + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
    let north = K0 * (M + N * tanP * (A * A / 2
      + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24
      + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720));
    if (lat < 0) north += 10000000;
    return { easting: east, northing: north, zone, south: lat < 0 };
  }

  // ---- UTM -> lat/lon ---------------------------------------------
  function utm2ll(easting, northing, zone, south) {
    const rad = 180 / Math.PI;
    const x = easting - 500000;
    let y = northing;
    if (south) y -= 10000000;
    const lon0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180;
    const M = y / K0;
    const mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256));
    const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
    const phi1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
      + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
      + (151 * e1 ** 3 / 96) * Math.sin(6 * mu)
      + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
    const sinP1 = Math.sin(phi1), cosP1 = Math.cos(phi1), tanP1 = Math.tan(phi1);
    const N1 = a / Math.sqrt(1 - e2 * sinP1 * sinP1);
    const T1 = tanP1 * tanP1;
    const C1 = ep2 * cosP1 * cosP1;
    const R1 = a * (1 - e2) / (1 - e2 * sinP1 * sinP1) ** 1.5;
    const D = x / (N1 * K0);
    const lat = phi1 - (N1 * tanP1 / R1) * (D * D / 2
      - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24
      + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
    let lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6
      + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / cosP1;
    return { lat: lat * rad, lon: lon * rad };
  }

  // ---- MGRS (100 km square) ---------------------------------------
  const SETORIG = [
    ["A", "B", "C", "D", "E", "F", "G", "H"], // zone col 1-8
    ["J", "K", "L", "M", "N", "P", "Q", "R"],
    ["S", "T", "U", "V", "W", "X", "Y", "Z"],
  ];
  const LETTERS = "ABCDEFGHJKLMNPQRSTUVWX"; // northing letters per MGRS (minus I,O)

  function mgrs100kId(easting, northing, zone) {
    const col = Math.floor(easting / 100000);
    const row = Math.floor(northing % 2000000 / 100000);
    const colLetters = SETORIG[(zone - 1) % 3];
    const colL = colLetters[col - 1];
    // 20-row cycle by zone parity (sets: 0 = ABCDEFGHJKLMNPQRSTUV, 1 = FGHJKLMNPQRSTUVABCDE)
    const set = zone % 2;
    const seq = set === 1
      ? "ABCDEFGHJKLMNPQRSTUV"
      : "FGHJKLMNPQRSTUVABCDE";
    const rowL = seq[row];
    return colL + rowL;
  }

  function toMGRS(lat, lon, digits) {
    digits = digits == null ? 5 : digits; // 5 -> 1 m precision; 4 -> 10 m; 3 -> 100 m
    const u = ll2utm(lat, lon);
    const zone = u.zone;
    // zone letter (C..X, no I,O)
    const zoneL = "CDEFGHJKLMNPQRSTUVWX"[Math.floor((lat + 80) / 8)] || "W";
    const e100k = Math.floor(u.easting / 100000);
    const n100k = Math.floor(u.northing % 100000);
    const sq = mgrs100kId(u.easting, u.northing, zone);
    const div = 10 ** (5 - digits);
    const e = String(Math.floor((u.easting % 100000) / div)).padStart(digits, "0");
    const n = String(Math.floor((u.northing % 100000) / div)).padStart(digits, "0");
    return `${zone}${zoneL} ${sq} ${e} ${n}`;
  }

  // ---- format helpers ----------------------------------------------
  function fmtDMS(v, isLat) {
    const hemi = isLat ? (v >= 0 ? "N" : "S") : (v >= 0 ? "E" : "W");
    const abs = Math.abs(v);
    const d = Math.floor(abs);
    const mF = (abs - d) * 60;
    const m = Math.floor(mF);
    const s = (mF - m) * 60;
    return `${d}° ${String(m).padStart(2, "0")}' ${s.toFixed(2).padStart(5, "0")}" ${hemi}`;
  }

  function fmtUtm(lat, lon) {
    const u = ll2utm(lat, lon);
    const h = u.south ? "S" : "N";
    return `${u.zone}${h} ${Math.round(u.easting)} E  ${Math.round(u.northing)} N`;
  }

  global.NavUtm = { ll2utm, utm2ll, toMGRS, fmtDMS, fmtUtm };
})(window);
