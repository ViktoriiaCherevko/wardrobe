// Photos picked by the owner: scaled down in the browser, and cut out of a plain background for collages.

export function loadImg(file) {
  return new Promise(function (resolve, reject) {
    const im = new Image();
    im.onload = function () { resolve(im); };
    im.onerror = function () { reject(new Error("image")); };
    im.src = URL.createObjectURL(file);
  });
}

export function scaled(im, max) {
  const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(im.naturalWidth * k));
  cv.height = Math.max(1, Math.round(im.naturalHeight * k));
  cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
  return cv;
}

export function blobOf(cv, type, quality) {
  return new Promise(function (resolve, reject) {
    cv.toBlob(function (b) { if (b) resolve(b); else reject(new Error("encode")); }, type, quality);
  });
}

// Median colour of the outer frame, and how much the frame strays from it.
function edgeColor(p, w, h) {
  const r = [], g = [], b = [];
  const add = function (x, y) { const o = (y * w + x) * 4; r.push(p[o]); g.push(p[o + 1]); b.push(p[o + 2]); };
  for (let x = 0; x < w; x += 2) { add(x, 0); add(x, 1); add(x, h - 1); add(x, h - 2); }
  for (let y = 0; y < h; y += 2) { add(0, y); add(1, y); add(w - 1, y); add(w - 2, y); }
  const med = function (a) { a = a.slice().sort(function (m, n) { return m - n; }); return a[a.length >> 1]; };
  const R = med(r), G = med(g), B = med(b);
  return { r: R, g: G, b: B, dev: med(r.map(function (v, i) { return Math.abs(v - R) + Math.abs(g[i] - G) + Math.abs(b[i] - B); })) };
}

// Floods the background in from the frame. Gives { cv, hex }, or null when the photo has no plain background to remove.
export function cutOut(im) {
  const cv = scaled(im, 760), w = cv.width, h = cv.height;
  if (w < 8 || h < 8) return null;
  const ctx = cv.getContext("2d"), d = ctx.getImageData(0, 0, w, h), p = d.data, bg = edgeColor(p, w, h), n = w * h;
  if (bg.dev > 40) return null;
  const T = Math.max(16, Math.min(44, 16 + 3 * bg.dev)), T2 = T * T, out = new Uint8Array(n), stack = new Int32Array(n);
  let sp = 0;
  const seed = function (i) {
    if (out[i]) return;
    const o = i * 4, a = p[o] - bg.r, b = p[o + 1] - bg.g, c = p[o + 2] - bg.b;
    if (a * a + b * b + c * c < T2) { out[i] = 1; stack[sp++] = i; }
  };
  for (let x = 0; x < w; x++) { seed(x); seed(n - w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (sp) {
    const i = stack[--sp], x = i % w;
    if (x > 0) seed(i - 1);
    if (x < w - 1) seed(i + 1);
    if (i >= w) seed(i - w);
    if (i < n - w) seed(i + w);
  }
  const edge = function (m, i) { const x = i % w; return (x > 0 && m[i - 1]) || (x < w - 1 && m[i + 1]) || (i >= w && m[i - w]) || (i < n - w && m[i + w]); };
  const gone = new Uint8Array(n);
  for (let i = 0; i < n; i++) gone[i] = out[i] || edge(out, i) ? 1 : 0;   // shave the one-pixel fringe that still carries background
  let kept = 0, x0 = w, y0 = h, x1 = -1, y1 = -1, sr = 0, sg = 0, sb = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (gone[i]) { p[o + 3] = 0; continue; }
    p[o + 3] = edge(gone, i) ? 150 : 255;
    kept++; sr += p[o]; sg += p[o + 1]; sb += p[o + 2];
    const x = i % w, y = (i - x) / w;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (kept < 0.03 * n || kept > 0.93 * n) return null;
  ctx.putImageData(d, 0, 0);
  const c2 = document.createElement("canvas");
  c2.width = x1 - x0 + 1; c2.height = y1 - y0 + 1;
  c2.getContext("2d").drawImage(cv, -x0, -y0);
  const hx = function (v) { return ("0" + Math.round(v / kept).toString(16)).slice(-2); };
  return { cv: c2, hex: ("#" + hx(sr) + hx(sg) + hx(sb)).toUpperCase() };
}

// 3:4 catalogue tile: a packshot is centred on its own background, any other photo fills the tile.
export function tileOf(im) {
  const s = scaled(im, 960), w = s.width, h = s.height, bg = edgeColor(s.getContext("2d").getImageData(0, 0, w, h).data, w, h);
  const cv = document.createElement("canvas"), c = cv.getContext("2d");
  const k = bg.dev < 14 ? Math.min(720 / w, 960 / h) : Math.max(720 / w, 960 / h);
  cv.width = 720; cv.height = 960;
  c.fillStyle = "rgb(" + bg.r + "," + bg.g + "," + bg.b + ")";
  c.fillRect(0, 0, 720, 960);
  c.drawImage(s, (720 - w * k) / 2, (960 - h * k) / 2, w * k, h * k);
  return cv;
}
