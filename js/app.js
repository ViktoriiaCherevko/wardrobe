// My Wardrobe: the catalogue, the outfit boards and the editors.
//   data/items.json, data/looks.json   the base catalogue, published with the site
//   github.js                          the owner's own edits and photos, saved to the repository
import * as gh from "./github.js?v=5";
import { loadImg, scaled, blobOf, cutOut, tileOf, isCutout } from "./photo.js?v=5";

const $ = (id) => document.getElementById(id);

const COLORS = { "Black": "#1F1F20", "Grey": "#9B9B9B", "White": "#FBFAF7", "Cream": "#EDE4D1", "Beige": "#D2BC9E", "Brown": "#6E4F3A",
  "Blue": "#27408B", "Light blue": "#9CC4E4", "Denim": "#5B7AA6", "Green": "#3F7A52", "Khaki": "#77754F", "Red": "#C4302B", "Burgundy": "#6D1F2C",
  "Pink": "#E8A7BC", "Orange": "#E07B2E", "Yellow": "#E9C83F", "Purple": "#6F4A9C" };
const CAT_ORDER = ["Tops", "Bottoms", "Dresses", "Outerwear", "Shoes", "Bags", "Accessories", "Lingerie"];
const SEASONS = ["Spring", "Summer", "Fall", "Winter"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MULTI = ["color", "season", "style", "brand"];
// Outfit board, 1200 x 1600 units. Each slot: centre x, centre y, largest width, largest height, stacking order.
const SLOTS = { bottom: [540, 1110, 620, 960, 1], dress: [500, 820, 660, 1280, 1], layer: [800, 430, 600, 640, 2], top: [390, 400, 540, 580, 3],
  bag: [985, 1010, 300, 300, 4], shoes: [960, 1410, 330, 250, 4], acc: [185, 1390, 230, 230, 5], acc2: [1020, 770, 170, 170, 5] };
const PART_ORDER = ["dress", "top", "layer", "bottom", "shoes", "bag", "acc", "acc2"];
const CAT_SLOT = { "Bottoms": "bottom", "Dresses": "dress", "Shoes": "shoes", "Bags": "bag", "Accessories": "acc2", "Outerwear": "layer" };
const TEXT = ["name", "brand", "type", "shade", "print", "fabric", "fit", "details", "layer", "size", "ref", "note", "ask", "photo", "link"];
const MAX_MORE = 8;   // photos an item can have besides the main one
const LENS = "https://lens.google.com/uploadbyurl?url=";   // Google's image search for a photo that is public on the web
const STATUS = {
  view: "View only. Connect GitHub on this device to add and edit.",
  expired: "Your GitHub key no longer works. Connect again to edit.",
  offline: "Couldn't reach GitHub, so saved edits may be missing. Reload to try again.",
  ready: "Connected. Changes are saved to GitHub.",
  saving: "Saving to GitHub…",
  saved: "All changes saved to GitHub."
};

const state = { view: "", q: "", cat: "", color: [], season: [], style: [], brand: [], open: "", more: false };
const store = { ready: false, canEdit: false, looks: {}, items: {} };   // the owner's edits, as saved on GitHub
const urls = {};                                                        // photos uploaded in this visit, shown from memory
let baseItems = [], baseLooks = [];
let items = [], looks = [], byId = {}, gridShown = [], shown = [], lastOpen = "";

function norm(s) { return String(s).toLowerCase().replace(/['’`]/g, ""); }
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function has(it, key, v) { return Array.isArray(it[key]) ? it[key].indexOf(v) >= 0 : it[key] === v; }
function count(key, v) { return items.filter((it) => has(it, key, v)).length; }
function uniq(key) { const s = []; items.forEach((it) => { [].concat(it[key]).forEach((v) => { if (v && s.indexOf(v) < 0) s.push(v); }); }); return s; }
function byRef(ref) { return (a, b) => { const i = ref.indexOf(a), j = ref.indexOf(b); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || a.localeCompare(b); }; }
function byCount(key) { return (a, b) => count(key, b) - count(key, a) || a.localeCompare(b); }
function swatch(v) { const it = items.filter((i) => i.color === v)[0]; return COLORS[v] || (it && it.hex) || "#999"; }
function today() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function no(it) { return "No. " + it.id; }
function showDialog(d) { if (!d.open) d.showModal(); document.documentElement.style.overflow = "hidden"; d.scrollTop = 0; }
function unlock() { if (!$("dlg").open && !$("ed").open && !$("it").open && !$("gh").open) document.documentElement.style.overflow = ""; }

/* ---------- where a picture comes from: the files published with the site, or a photo the owner uploaded ---------- */
function uploaded(name) { return urls[name] || gh.fileUrl(name); }
function tileSrc(it) { return it.img ? uploaded(it.img) : "img/" + it.id + ".jpg"; }
function thumbSrc(it) { return it.img ? uploaded(it.img) : "img/" + it.id + "s.jpg"; }
function cutSrc(it) { return it.cut ? uploaded(it.cut) : "cut/" + it.id + ".webp"; }
function shot(lk) { return lk.pid ? uploaded(lk.pid) : (lk.photo || ""); }
function publicPhoto(it) { return it.img ? gh.fileUrl(it.img) : new URL("img/" + it.id + ".jpg", location.href).href; }   // an address Google can open

// Every photo of an item, the main one first: where to show it from, an address Google can open, and a caption.
function photosOf(it) {
  if (it.nophoto) return [];
  const list = [{ src: tileSrc(it), open: publicPhoto(it), cap: it.photo || "" }];
  (it.more || []).forEach((m) => {
    if (m.f) list.push({ src: uploaded(m.f), open: gh.fileUrl(m.f), cap: m.cap || "Your photo" });
    else if (m.src) list.push({ src: m.src, open: new URL(m.src, location.href).href, cap: m.cap || "" });
  });
  return list;
}

// A shop link as typed: "" when empty, a full http(s) address when valid, null when it is not a web address.
function cleanLink(v) {
  v = String(v || "").trim();
  if (!v) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = "https://" + v;
  try {
    const u = new URL(v);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname.indexOf(".") > 0 ? u.href : null;
  } catch (e) { return null; }
}

function setView(v) {
  state.view = v;
  ["looks", "items"].forEach((n) => { $("view-" + n).hidden = n !== v; $("tab-" + n).setAttribute("aria-selected", String(n === v)); });
}

/* ---------- outfits ---------- */
function layout(lk) {   // resolved placement of every drawable piece: centre, width and stacking order in board units
  const solo = !lk.items.some((p) => p.slot === "layer"), out = [];
  lk.items.forEach((p) => {
    const it = byId[p.id], s = SLOTS[p.slot] || SLOTS.top;
    if (!it || !it.cw) return;
    const cx = p.cx != null ? p.cx : (solo && p.slot === "top" ? 560 : s[0]), cy = p.cy != null ? p.cy : s[1];
    let k;
    if (p.fw && p.fh) k = Math.min(p.fw / it.cw, p.fh / it.ch);   // the saved box: if the item's photo was replaced, the new one is fitted inside it
    else if (p.fw) {                                               // saved before heights were kept
      k = p.fw / it.cw;
      if (it.ch * k > s[3] * 1.25) k = Math.min(s[2] / it.cw, s[3] / it.ch);   // a photo replaced by a tighter cut-out would come out far too tall
    } else k = Math.min((p.w || s[2]) / it.cw, (p.h || s[3]) / it.ch);
    out.push({ id: p.id, slot: p.slot, cx: cx, cy: cy, fw: it.cw * k, z: p.z || s[4] });
  });
  return out;
}
function place(im, q) {
  const it = byId[q.id], h = q.fw * it.ch / it.cw;
  im.style.left = ((q.cx - q.fw / 2) / 12) + "%";
  im.style.top = ((q.cy - h / 2) / 16) + "%";
  im.style.width = (q.fw / 12) + "%";
  im.style.zIndex = q.z;
}
function board(lk) {
  const box = el("div", "canvas"), names = [];
  layout(lk).forEach((q) => {
    const it = byId[q.id], im = new Image();
    im.src = cutSrc(it); im.alt = ""; im.decoding = "async"; place(im, q);
    box.appendChild(im); names.push(it.name.toLowerCase());
  });
  box.setAttribute("role", "img");
  box.setAttribute("aria-label", "Outfit collage: " + names.join(", "));
  return box;
}
function lookCard(lk) {
  const a = el("article", "look"), ph = shot(lk);
  const parts = lk.items.filter((p) => byId[p.id]).slice().sort((x, y) => PART_ORDER.indexOf(x.slot) - PART_ORDER.indexOf(y.slot));
  if (ph) {
    const sh = el("div", "canvas shot"), pi = new Image();
    pi.src = ph; pi.alt = "Photo: " + String(lk.title).toLowerCase(); pi.loading = "lazy";
    sh.appendChild(pi); a.appendChild(sh);
  } else a.appendChild(board(lk));
  const head = lk.custom ? (ph ? "My photo" : "My outfit") : (ph ? "" : "Outfit " + String(lk.id).replace(/\D/g, ""));
  a.appendChild(el("p", "eyebrow", [head, lk.when].filter(Boolean).join(" · ")));
  a.appendChild(el("h2", null, lk.title));
  if (lk.note) a.appendChild(el("p", "look-note", lk.note));
  const ul = el("ul", "parts");
  parts.forEach((p) => {
    const it = byId[p.id], li = el("li"), b = el("button", "part"), im = new Image(), tx = el("span");
    b.type = "button";
    im.src = it.cw ? cutSrc(it) : thumbSrc(it); im.alt = ""; im.loading = "lazy"; im.width = 33; im.height = 44;
    tx.appendChild(el("b", null, [no(it), it.brand].filter(Boolean).join(" · ")));
    tx.appendChild(el("i", null, it.name));
    b.appendChild(im); b.appendChild(tx);
    b.addEventListener("click", () => { shown = parts.map((q) => byId[q.id]); openItem(it.id); });
    li.appendChild(b); ul.appendChild(li);
  });
  a.appendChild(ul);
  if (store.canEdit) {
    const eb = el("button", "look-edit", "Edit outfit");
    eb.type = "button";
    eb.addEventListener("click", () => openEditor(lk));
    a.appendChild(eb);
  }
  return a;
}
function renderLooks() {
  const box = $("look-list");
  box.replaceChildren();
  if (!looks.length) { box.appendChild(el("p", "empty", "No outfits yet.")); return; }
  looks.forEach((lk) => box.appendChild(lookCard(lk)));
}

/* ---------- catalogue ---------- */
function match(it) {
  if (state.cat && it.cat !== state.cat) return false;
  for (let k = 0; k < MULTI.length; k++) {
    const key = MULTI[k], sel = state[key];
    if (sel.length && !sel.some((v) => has(it, key, v))) return false;
  }
  if (state.q) return norm(state.q).split(/\s+/).filter(Boolean).every((w) => it._hay.indexOf(w) >= 0);
  return true;
}
function chip(key, val, label, n, sw) {
  const b = el("button", "chip");
  b.type = "button"; b.dataset.key = key; b.dataset.val = val;
  if (sw) { const s = el("span", "sw"); s.style.background = sw; b.appendChild(s); }
  b.appendChild(el("span", null, label));
  b.appendChild(el("small", null, String(n)));
  b.addEventListener("click", () => {
    if (key === "cat") state.cat = state.cat === val ? "" : val;
    else { const a = state[key], i = a.indexOf(val); if (i < 0) a.push(val); else a.splice(i, 1); }
    update();
  });
  return b;
}
function fill(id, nodes) { const box = $(id); box.replaceChildren.apply(box, nodes); }
function buildFilters() {
  const cats = uniq("cat").sort(byRef(CAT_ORDER));
  fill("f-cat", [chip("cat", "", "All", items.length)].concat(cats.map((c) => chip("cat", c, c, count("cat", c)))));
  fill("f-color", uniq("color").sort(byRef(Object.keys(COLORS))).map((c) => chip("color", c, c, count("color", c), swatch(c))));
  fill("f-season", SEASONS.filter((s) => count("season", s)).map((s) => chip("season", s, s, count("season", s))));
  fill("f-style", uniq("style").sort(byCount("style")).map((s) => chip("style", s, s, count("style", s))));
  fill("f-brand", uniq("brand").sort(byCount("brand")).map((s) => chip("brand", s, s, count("brand", s))));
}
function syncChips() {
  document.querySelectorAll(".chip[data-key]").forEach((b) => {
    const key = b.dataset.key, val = b.dataset.val;
    b.setAttribute("aria-pressed", String(key === "cat" ? state.cat === val : state[key].indexOf(val) >= 0));
  });
}
function card(it) {
  const b = el("button", "item");
  b.type = "button"; b.dataset.id = it.id;
  const ph = el("span", "ph");
  if (it.nophoto) ph.appendChild(el("span", "noph", "No photo"));
  else {
    const img = new Image();
    img.src = thumbSrc(it); img.alt = it.name + ", " + it.shade; img.loading = "lazy"; img.decoding = "async"; img.width = 480; img.height = 640;
    ph.appendChild(img);
  }
  if (it.ask) ph.appendChild(el("span", "flag", "to confirm"));
  const shots = photosOf(it).length;
  if (shots > 1) {   // small dots: this item has several photos
    const pips = el("span", "pips");
    for (let i = 0; i < Math.min(shots, 5); i++) pips.appendChild(el("i"));
    ph.appendChild(pips);
  }
  const meta = el("span", "meta");
  meta.appendChild(el("span", null, no(it)));
  meta.appendChild(el("span", "br", it.brand));
  const sh = el("span", "sh"), sw = el("span", "sw");
  sw.style.background = it.hex;
  sh.appendChild(sw); sh.appendChild(el("span", null, it.shade || it.color));
  b.appendChild(ph); b.appendChild(meta); b.appendChild(el("span", "nm", it.name)); b.appendChild(sh);
  b.addEventListener("click", () => { shown = gridShown; openItem(it.id); });
  return b;
}
function render() {
  const list = $("list"), hit = items.filter(match);
  gridShown = [];
  list.replaceChildren();
  if (!hit.length) { list.appendChild(el("p", "empty", "Nothing matches these filters.")); return; }
  const cats = [];
  hit.forEach((i) => { if (cats.indexOf(i.cat) < 0) cats.push(i.cat); });
  cats.sort(byRef(CAT_ORDER));
  cats.forEach((c) => {
    const group = hit.filter((i) => i.cat === c);
    gridShown = gridShown.concat(group);
    const sec = el("section", "group"), h = el("h2", null, c);
    h.appendChild(el("span", null, String(group.length)));
    sec.appendChild(h);
    const grid = el("div", "grid");
    group.forEach((it) => grid.appendChild(card(it)));
    sec.appendChild(grid); list.appendChild(sec);
  });
}
function status() {
  const st = $("status"), active = state.q || state.cat || MULTI.some((k) => state[k].length);
  st.hidden = !active;
  if (!active) return;
  const reset = el("button", null, "Reset filters");
  reset.type = "button";
  reset.addEventListener("click", () => { state.q = ""; state.cat = ""; MULTI.forEach((k) => { state[k] = []; }); $("q").value = ""; update(); });
  st.replaceChildren(el("span", null, "Showing " + gridShown.length + " of " + items.length), reset);
}
function update() { syncChips(); render(); status(); }

function summary() {
  const n = items.length, lede = $("lede"), cats = uniq("cat").sort(byRef(CAT_ORDER));
  lede.replaceChildren(el("b", null, n + (n === 1 ? " item" : " items")), document.createTextNode(cats.map((c) => " · " + c + " " + count("cat", c)).join("")));
  const last = items.map((i) => i.added || "").sort().pop();
  if (last) { const d = last.split("-"); $("updated").textContent = "Updated " + MONTHS[+d[1] - 1] + " " + (+d[2]) + ", " + d[0]; }
  const bar = $("bar");
  bar.replaceChildren();
  uniq("color").sort(byCount("color")).forEach((c) => {
    const i = el("i");
    i.style.flex = count("color", c) + " 1 0"; i.style.background = swatch(c); i.title = c + ": " + count("color", c);
    bar.appendChild(i);
  });
  $("n-items").textContent = String(n);
  $("n-looks").textContent = String(looks.length);
}

/* ---------- item card ---------- */
function openItem(id) {
  const it = byId[id];
  if (!it) return;
  state.open = lastOpen = id;
  $("d-no").textContent = no(it); $("d-brand").textContent = it.brand; $("d-name").textContent = it.name;
  const link = cleanLink(it.link);
  $("d-shop").hidden = !link;
  if (link) { $("d-link").href = link; $("d-link").textContent = "Shop page: " + new URL(link).hostname.replace(/^www\./, "") + " ↗"; }
  askFind(false);
  $("d-find-open").hidden = !!it.nophoto;
  drawSlides(it);
  const dl = $("d-dl");
  dl.replaceChildren();
  [["Category", [it.cat, it.type].filter(Boolean).join(" · ")], ["Colour", it.shade || it.color], ["Pattern", it.print], ["Fabric, by eye", it.fabric], ["Fit", it.fit], ["Details", it.details],
   ["Season", it.season.length === 4 ? "All year" : it.season.join(", ")], ["Layering", it.layer], ["Size", it.size], ["Ref.", it.ref], ["Note", it.note]]
    .forEach((r) => { if (r[1]) { dl.appendChild(el("dt", null, r[0])); dl.appendChild(el("dd", null, r[1])); } });
  if (it.style.length) {
    const dd = el("dd", "tags");
    it.style.forEach((s) => dd.appendChild(el("span", "tag", s)));
    dl.appendChild(el("dt", null, "Style")); dl.appendChild(dd);
  }
  const ask = $("d-ask");
  ask.hidden = !it.ask;
  if (it.ask) ask.replaceChildren(el("b", null, "To confirm"), document.createTextNode(it.ask));
  const i = shown.map((x) => x.id).indexOf(id);
  $("d-prev").disabled = i <= 0;
  $("d-next").disabled = i < 0 || i >= shown.length - 1;
  showDialog($("dlg"));
  $("d-slides").scrollLeft = 0;
}

/* ---------- photo slider in the item card ---------- */
let slides = [], slide = 0;
function drawSlides(it) {
  const box = $("d-slides"), dots = $("d-dots");
  slides = photosOf(it); slide = 0;
  box.replaceChildren(); dots.replaceChildren();
  slides.forEach((p, i) => {
    const im = new Image();
    im.src = p.src; im.alt = it.name + (i ? ", photo " + (i + 1) : ", " + it.shade); im.decoding = "async"; im.draggable = false;
    if (i) im.loading = "lazy";
    box.appendChild(im);
    const d = el("button", "dot");
    d.type = "button"; d.setAttribute("aria-label", "Photo " + (i + 1));
    d.addEventListener("click", () => goSlide(i));
    dots.appendChild(d);
  });
  box.hidden = !slides.length; box.scrollLeft = 0;
  const many = slides.length > 1;
  dots.hidden = !many; $("d-sprev").hidden = !many; $("d-snext").hidden = !many;
  markSlide();
}
function markSlide() {
  const n = slides.length, p = slides[slide];
  Array.prototype.forEach.call($("d-dots").children, (d, i) => d.setAttribute("aria-current", String(i === slide)));
  $("d-sprev").disabled = slide <= 0;
  $("d-snext").disabled = slide >= n - 1;
  $("d-cap").textContent = n ? [n > 1 ? (slide + 1) + " / " + n : "", p.cap].filter(Boolean).join(" · ") : "No photo yet";
}
function goSlide(i) {
  const box = $("d-slides"), calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  i = Math.max(0, Math.min(slides.length - 1, i));
  box.scrollTo({ left: i * box.clientWidth, behavior: calm ? "auto" : "smooth" });
}
function watchSlide() {   // swiping moves the strip; this follows which photo is in view
  const box = $("d-slides"), i = Math.round(box.scrollLeft / Math.max(1, box.clientWidth));
  if (i !== slide && slides[i]) { slide = i; askFind(false); markSlide(); }
}
function step(d) { const i = shown.map((x) => x.id).indexOf(state.open) + d; if (i >= 0 && i < shown.length) openItem(shown[i].id); }
function askFind(show) {   // the small "find this item online?" window on the photo
  const on = !!show && !!byId[state.open] && !!slides[slide];
  if (on) $("f-yes").href = LENS + encodeURIComponent(slides[slide].open);   // the photo that is showing now
  $("d-find").hidden = !on;
  $("d-find-open").setAttribute("aria-expanded", String(on));
}

/* ---------- the owner's edits on top of the base catalogue ---------- */
function tidy(it) {
  it.cat = it.cat || "Tops"; it.color = it.color || "";
  it.season = Array.isArray(it.season) ? it.season : [];
  it.style = Array.isArray(it.style) ? it.style : [];
  TEXT.forEach((k) => { if (typeof it[k] !== "string") it[k] = ""; });
  if (!Array.isArray(it.more)) it.more = [];
  if (!it.hex) it.hex = COLORS[it.color] || "#999999";
  it._hay = norm([it.id, it.name, it.cat, it.type, it.color, it.shade, it.print, it.fabric, it.fit, it.details, it.style.join(" "), it.season.join(" "), it.layer, it.brand, it.size, it.ref, it.note].join(" "));
  return it;
}
function applyEdits() {
  const base = {};
  items = baseItems.map((b) => { base[b.id] = 1; return Object.assign({}, b, store.items[b.id] || {}, { id: b.id }); });
  Object.keys(store.items).sort().forEach((id) => {
    const e = store.items[id];
    if (base[id] || !e || !e.custom || !e.name) return;
    items.push(Object.assign({}, e, { id: id }));
  });
  items = items.filter((it) => !it.hidden).map(tidy);
  byId = {};
  items.forEach((it) => { byId[it.id] = it; });
  const seen = {}, mine = [];
  looks = baseLooks.map((b) => { seen[b.id] = 1; return store.looks[b.id] || b; });
  Object.keys(store.looks).forEach((id) => { if (!seen[id]) mine.push(store.looks[id]); });
  mine.sort((a, b) => String(b.id).localeCompare(String(a.id)));
  looks = mine.concat(looks).filter((l) => l && !l.deleted && Array.isArray(l.items));
  if (state.cat && !count("cat", state.cat)) state.cat = "";
  MULTI.forEach((k) => { state[k] = state[k].filter((v) => count(k, v)); });
  summary(); buildFilters(); update(); renderLooks();
}
function saveDoc(kind, id, data, message) {   // shown at once, then written to GitHub; the status line reports the result
  store[kind][id] = data;
  gh.save(kind, id, data, message).catch(() => {});
}
function upload(blob, stem) { return gh.upload(blob, stem).then((name) => { urls[name] = URL.createObjectURL(blob); return name; }); }

/* ---------- saving status and the GitHub connection ---------- */
function setStatus(kind, e) {
  $("sync").textContent = kind === "error" ? "Couldn't save: " + gh.reason(e) + "." : STATUS[kind];
  $("gh-retry").hidden = kind !== "error";
}
function gate() {   // editing controls are shown only on a device that holds the access key
  store.canEdit = gh.connected();
  $("look-tools").hidden = !store.canEdit; $("item-tools").hidden = !store.canEdit; $("d-edit").hidden = !store.canEdit;
  const b = $("gh-open");
  b.hidden = false; b.textContent = store.canEdit ? "GitHub key" : "Connect GitHub";
}
function loadStore() {
  return gh.load().then((res) => {
    store.looks = res.data.looks; store.items = res.data.items; store.ready = true;
    gh.waiting().forEach((op) => { store[op.kind][op.id] = op.data; });   // changes made here that are not on GitHub yet
    gate(); setStatus(res.state === "connected" ? "ready" : res.state); applyEdits();
  });
}
function openGitHub() {
  const on = gh.connected();
  $("g-text").textContent = on
    ? "This device is connected: changes you make here are saved to the wardrobe's repository on GitHub. Disconnect to remove the access key from this browser."
    : "To add and edit from this device, paste a GitHub access key for this wardrobe's repository. The key is kept in this browser only and is sent only to GitHub. Anyone who has it can change the repository, so don't share it.";
  $("g-steps").hidden = on; $("g-fld").hidden = on; $("g-connect").hidden = on; $("g-off").hidden = !on;
  $("g-key").value = ""; $("g-msg").textContent = "";
  showDialog($("gh"));
}
function connectGitHub(e) {
  e.preventDefault();
  const b = $("g-connect");
  b.disabled = true; $("g-msg").textContent = "Checking the key…";
  gh.connect($("g-key").value).then(loadStore).then(
    () => { b.disabled = false; $("g-key").value = ""; $("gh").close(); gh.flush().catch(() => {}); },
    (err) => { b.disabled = false; $("g-msg").textContent = err.status === 0 ? "Paste the key first." : "Couldn't connect: " + gh.reason(err) + "."; }
  );
}
function disconnectGitHub() { gh.disconnect(); gate(); setStatus("view"); renderLooks(); $("gh").close(); }

/* ---------- outfit editor ---------- */
let ed = null;
function openEditor(lk, fresh) {
  const isNew = !lk;
  lk = lk || { id: "U" + Date.now().toString(36), when: "", title: "", note: "", items: [], custom: true };
  const ph = fresh ? fresh.url : shot(lk);
  ed = { id: lk.id, isNew: isNew, photo: ph, blob: fresh ? fresh.blob : null, pid: lk.pid || "", path: lk.photo || "", custom: !!lk.custom, added: lk.added || "", sel: -1, cat: "Tops", busy: false,
    parts: ph ? lk.items.filter((p) => byId[p.id]).map((p) => ({ id: p.id, slot: p.slot })) : layout(lk) };
  if (!ph) lk.items.forEach((p) => { if (byId[p.id] && !byId[p.id].cw) ed.parts.push({ id: p.id, slot: p.slot, flat: true }); });
  $("e-head").textContent = isNew ? (ph ? "New photo outfit" : "New outfit") : "Edit outfit";
  $("e-save").disabled = false;
  $("e-when").value = lk.when || ""; $("e-title").value = lk.title || ""; $("e-note").value = lk.note || "";
  $("e-del").hidden = isNew;
  const wl = $("e-whens"), ws = [];
  wl.replaceChildren();
  looks.forEach((l) => { if (l.when && ws.indexOf(l.when) < 0) ws.push(l.when); });
  ws.forEach((w) => { const o = el("option"); o.value = w; wl.appendChild(o); });
  drawStage(); drawPicker();
  showDialog($("ed"));
}
function drawStage() {
  const stage = $("e-stage");
  stage.replaceChildren();
  if (ed.photo) {
    const sh = el("div", "canvas shot"), pi = new Image();
    pi.src = ed.photo; pi.alt = "Your photo";
    sh.appendChild(pi); stage.appendChild(sh);
  } else {
    const box = el("div", "canvas edit"), grip = el("button", "grip"), ims = [];
    const setGrip = () => {   // the round handle sits on the selected piece's lower right corner, kept inside the board
      const q = ed.parts[ed.sel];
      grip.hidden = !q || q.flat;
      if (grip.hidden) return;
      const it = byId[q.id], h = q.fw * it.ch / it.cw;
      grip.style.left = Math.max(4, Math.min(96, (q.cx + q.fw / 2) / 12)) + "%";
      grip.style.top = Math.max(3, Math.min(97, (q.cy + h / 2) / 16)) + "%";
    };
    grip.type = "button"; grip.setAttribute("aria-label", "Drag to resize the selected piece");
    grip.addEventListener("pointerdown", (e) => {
      const q = ed.parts[ed.sel], im = ims[ed.sel];
      if (!q || !im) return;
      e.preventDefault(); e.stopPropagation();
      const r = box.getBoundingClientRect(), mx = r.left + q.cx / 1200 * r.width, my = r.top + q.cy / 1600 * r.height;
      const d0 = Math.max(12, Math.hypot(e.clientX - mx, e.clientY - my)), fw0 = q.fw;
      try { grip.setPointerCapture(e.pointerId); } catch (err) {}
      const mv = (ev) => { q.fw = Math.max(60, Math.min(1400, fw0 * Math.hypot(ev.clientX - mx, ev.clientY - my) / d0)); place(im, q); setGrip(); };
      const up = () => { grip.removeEventListener("pointermove", mv); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", up); };
      grip.addEventListener("pointermove", mv); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", up);
    });
    ed.parts.forEach((q, i) => {
      if (q.flat) return;
      const im = new Image();
      ims[i] = im;
      im.src = cutSrc(byId[q.id]); im.alt = byId[q.id].name; im.draggable = false; place(im, q);
      if (i === ed.sel) im.className = "sel";
      im.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        ed.sel = i;
        const r = box.getBoundingClientRect(), k = 1200 / r.width, x0 = e.clientX, y0 = e.clientY, cx0 = q.cx, cy0 = q.cy;
        ims.forEach((c) => c.classList.toggle("sel", c === im));
        drawTools(); setGrip();
        try { im.setPointerCapture(e.pointerId); } catch (err) {}
        const mv = (ev) => { q.cx = Math.max(0, Math.min(1200, cx0 + (ev.clientX - x0) * k)); q.cy = Math.max(0, Math.min(1600, cy0 + (ev.clientY - y0) * k)); place(im, q); setGrip(); };
        const up = () => { im.removeEventListener("pointermove", mv); im.removeEventListener("pointerup", up); im.removeEventListener("pointercancel", up); };
        im.addEventListener("pointermove", mv); im.addEventListener("pointerup", up); im.addEventListener("pointercancel", up);
      });
      box.appendChild(im);
    });
    box.appendChild(grip); setGrip();
    box.addEventListener("pointerdown", (e) => { if (e.target === box && ed.sel >= 0) { ed.sel = -1; drawStage(); } });
    stage.appendChild(box);
  }
  drawTools(); drawParts();
}
function say(text) { $("e-tools").replaceChildren(el("span", null, text)); }
function tool(label, fn) { const b = el("button", "ib", label); b.type = "button"; b.addEventListener("click", fn); return b; }
function drawTools() {
  const t = $("e-tools"), q = ed.parts[ed.sel];
  t.replaceChildren();
  if (ed.photo) { say("This is your photo. Below, tag the pieces you're wearing in it."); return; }
  if (!q) { say(ed.parts.length ? "Tap a piece to select it. Drag it to move it; drag the round handle at its corner to make it bigger or smaller." : "Add pieces from the list below, then arrange them on the board."); return; }
  const zs = ed.parts.map((p) => p.z || 0);
  t.appendChild(tool("Smaller", () => { q.fw = Math.max(60, q.fw / 1.1); drawStage(); }));
  t.appendChild(tool("Bigger", () => { q.fw = Math.min(1400, q.fw * 1.1); drawStage(); }));
  t.appendChild(tool("To front", () => { q.z = Math.max.apply(null, zs) + 1; drawStage(); }));
  t.appendChild(tool("To back", () => { q.z = Math.min.apply(null, zs) - 1; drawStage(); }));
  t.appendChild(tool("Remove", () => { ed.parts.splice(ed.sel, 1); ed.sel = -1; drawStage(); }));
}
function drawParts() {
  const ul = $("e-parts");
  ul.replaceChildren();
  ed.parts.forEach((q, i) => {
    const li = el("li"), b = el("button", null, "×");
    b.type = "button"; b.setAttribute("aria-label", "Remove: " + byId[q.id].name);
    b.addEventListener("click", () => { ed.parts.splice(i, 1); ed.sel = -1; drawStage(); });
    li.appendChild(el("span", null, no(byId[q.id]) + " " + byId[q.id].name + (q.flat ? " (no cut-out photo)" : "")));
    li.appendChild(b); ul.appendChild(li);
  });
}
function drawPicker() {
  const cats = uniq("cat").sort(byRef(CAT_ORDER)), row = $("e-cats"), pick = $("e-pick");
  row.replaceChildren(); pick.replaceChildren();
  if (cats.indexOf(ed.cat) < 0) ed.cat = cats[0];
  cats.forEach((c) => {
    const b = el("button", "chip", c);
    b.type = "button"; b.setAttribute("aria-pressed", String(c === ed.cat));
    b.addEventListener("click", () => { ed.cat = c; drawPicker(); });
    row.appendChild(b);
  });
  items.filter((it) => it.cat === ed.cat).forEach((it) => {
    const b = el("button"), im = new Image();
    b.type = "button"; b.title = it.name; b.setAttribute("aria-label", "Add: " + it.name);
    if (it.cw || !it.nophoto) { im.src = it.cw ? cutSrc(it) : thumbSrc(it); im.alt = ""; im.loading = "lazy"; b.appendChild(im); }
    else b.appendChild(el("small", null, it.name));
    b.appendChild(el("small", null, no(it)));
    b.addEventListener("click", () => addPart(it));
    pick.appendChild(b);
  });
}
function addPart(it) {
  if (ed.photo || !it.cw) { ed.parts.push({ id: it.id, slot: CAT_SLOT[it.cat] || "top", flat: !ed.photo }); drawStage(); return; }
  const slot = CAT_SLOT[it.cat] || (ed.parts.some((p) => p.slot === "top") ? "layer" : "top"), s = SLOTS[slot];
  const k = Math.min(s[2] / it.cw, s[3] / it.ch), n = ed.parts.filter((p) => p.slot === slot).length;
  ed.parts.push({ id: it.id, slot: slot, cx: Math.min(1100, s[0] + 40 * n), cy: Math.min(1500, s[1] + 40 * n), fw: it.cw * k, z: s[4] + n });
  ed.sel = ed.parts.length - 1;
  drawStage();
}
function saveLook() {
  if (ed.busy) return;
  if (!ed.parts.length) { say("This outfit has no pieces yet. Add at least one."); return; }
  const names = ed.parts.slice(0, 3).map((q) => byId[q.id].name).join(", ");
  const lk = { id: ed.id, when: $("e-when").value.trim(), title: $("e-title").value.trim() || names, note: $("e-note").value.trim(), custom: ed.custom, added: ed.added || today(),
    items: ed.parts.map((q) => (ed.photo || q.flat) ? { id: q.id, slot: q.slot } : { id: q.id, slot: q.slot, cx: Math.round(q.cx), cy: Math.round(q.cy), fw: Math.round(q.fw), fh: Math.round(q.fw * byId[q.id].ch / byId[q.id].cw), z: q.z }) };
  const done = (pid) => {
    if (pid) lk.pid = pid; else if (ed.path) lk.photo = ed.path;
    saveDoc("looks", lk.id, lk, (ed.isNew ? "Add outfit: " : "Update outfit: ") + lk.title);
    $("ed").close(); applyEdits();
  };
  if (!ed.blob) { done(ed.pid); return; }
  ed.busy = true; $("e-save").disabled = true; say("Saving your photo…");
  upload(ed.blob, ed.id + "-photo").then(
    (pid) => { ed.busy = false; done(pid); },
    (err) => { ed.busy = false; $("e-save").disabled = false; say("Couldn't save the photo: " + gh.reason(err) + "."); }
  );
}
function deleteLook() {
  if (!window.confirm("Delete this outfit?")) return;
  saveDoc("looks", ed.id, { id: ed.id, deleted: true }, "Delete outfit " + ed.id);
  $("ed").close(); applyEdits();
}
function pickLookPhoto(e) {
  const f = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!f) return;
  loadImg(f).then((im) => blobOf(scaled(im, 1400, true), "image/jpeg", 0.86))
    .then((b) => openEditor(null, { blob: b, url: URL.createObjectURL(b) }))
    .catch(() => { $("sync").textContent = "Couldn't read that photo. Try a JPEG or PNG."; });
}

/* ---------- adding and editing items ---------- */
const EDIT = ["name", "brand", "cat", "type", "color", "shade", "size", "details", "note"];
let fm = null;
function newItemId() {
  let n = 0;
  Object.keys(store.items).forEach((id) => { const m = /^M(\d+)$/.exec(id); if (m) n = Math.max(n, +m[1]); });
  return "M" + String(n + 1).padStart(2, "0");
}
function note(text) { $("i-msg").textContent = text; }
function openItemForm(it) {
  const f = $("i-form"), cs = f.elements.cat, co = f.elements.color, box = $("i-seasons"), prev = $("i-prev");
  fm = { id: it ? it.id : newItemId(), isNew: !it, im: null, tile: null, cutCv: null, hex: "", whole: false, busy: false,
    more: it ? (it.more || []).map((m) => Object.assign({}, m)) : [], add: [], moreChanged: false, sent: {} };
  $("i-head").textContent = it ? "Edit " + no(it) : "New item";
  $("i-hide").hidden = !it; $("i-save").disabled = false; $("i-cut").checked = true; $("i-file").value = ""; $("i-add").value = "";
  cs.replaceChildren(); co.replaceChildren();
  CAT_ORDER.concat(uniq("cat").filter((c) => CAT_ORDER.indexOf(c) < 0)).forEach((c) => { const o = el("option", null, c); o.value = c; cs.appendChild(o); });
  Object.keys(COLORS).concat(uniq("color").filter((c) => !COLORS[c])).forEach((c) => { const o = el("option", null, c); o.value = c; co.appendChild(o); });
  while (box.children.length > 1) box.removeChild(box.lastChild);
  SEASONS.forEach((s) => {
    const l = el("label", "check"), c = el("input");
    c.type = "checkbox"; c.name = "s-" + s; c.checked = it ? it.season.indexOf(s) >= 0 : true;
    l.appendChild(c); l.appendChild(document.createTextNode(" " + s)); box.appendChild(l);
  });
  EDIT.forEach((k) => { f.elements[k].value = it ? (it[k] || "") : ""; });
  f.elements.link.value = it ? (it.link || "") : "";
  if (!it) { cs.value = state.cat || "Tops"; co.value = "Black"; }
  f.elements.style.value = it ? it.style.join(", ") : "";
  prev.replaceChildren();
  if (it && !it.nophoto) { const im = new Image(); im.src = it.cw ? cutSrc(it) : thumbSrc(it); im.alt = ""; prev.appendChild(im); }
  else prev.textContent = "No photo";
  fm.hint = it ? "Choose a photo only if you want to replace the current one." : "A photo on a plain, light background works best.";
  note(fm.hint);
  drawThumbs();
  showDialog($("it"));
}
function drawThumbs() {   // the item's other photos: those it has, then those waiting to be saved
  const box = $("i-thumbs");
  box.replaceChildren();
  const thumb = (src, label, remove) => {
    const t = el("div", "thumb"), im = new Image(), b = el("button", null, "×");
    im.src = src; im.alt = "";
    b.type = "button"; b.setAttribute("aria-label", "Remove " + label);
    b.addEventListener("click", () => { remove(); drawThumbs(); });
    t.appendChild(im); t.appendChild(b); box.appendChild(t);
  };
  fm.more.forEach((m, i) => thumb(m.f ? uploaded(m.f) : m.src, "photo " + (i + 2), () => { fm.more.splice(i, 1); fm.moreChanged = true; }));
  fm.add.forEach((p, i) => thumb(p.url, "new photo " + (i + 1), () => { fm.add.splice(i, 1); }));
  $("i-more-note").textContent = fm.more.length + fm.add.length ? "" : "Only the main photo so far.";
}
async function pickMore(e) {
  const files = Array.prototype.slice.call(e.target.files || []);
  e.target.value = "";
  if (!fm || !files.length) return;
  const was = byId[fm.id];
  if (!fm.im && (fm.isNew || (was && was.nophoto))) {   // no main photo yet: the first one picked becomes it
    try { fm.im = await loadImg(files.shift()); prepPhoto(); }
    catch (err) { fm.warn = true; note("Couldn't read that photo. Try a JPEG or PNG."); return; }
  }
  for (const file of files) {
    if (fm.more.length + fm.add.length >= MAX_MORE) { fm.warn = true; note("An item can have up to " + MAX_MORE + " more photos."); break; }
    try {
      const cv = scaled(await loadImg(file), 1400, true), blob = await blobOf(cv, "image/jpeg", 0.86);
      fm.add.push({ blob: blob, url: URL.createObjectURL(blob), w: cv.width, h: cv.height });
    } catch (err) { fm.warn = true; note("Couldn't read one of the photos. Try a JPEG or PNG."); }
  }
  drawThumbs();
}
function prepPhoto() {
  if (!fm || !fm.im) return;
  const ready = isCutout(fm.im), want = $("i-cut").checked, c = (want || ready) ? cutOut(fm.im) : null;
  fm.tile = tileOf(fm.im); fm.whole = !c; fm.cutCv = c ? c.cv : scaled(fm.im, 760); fm.hex = c ? c.hex : "";
  $("i-prev").replaceChildren(fm.cutCv);
  note(c && ready ? "This photo already has a transparent background, so it is used as it is."
    : c ? "Background removed. If it looks wrong, untick the box to use the whole photo."
    : want ? "Couldn't remove the background, so collages will show the whole photo. A plain, light background works best."
    : "Collages will show the whole photo.");
}
function pickItemPhoto(e) {
  const f = e.target.files && e.target.files[0];
  if (!f || !fm) return;
  loadImg(f).then((im) => { fm.im = im; prepPhoto(); }).catch(() => note("Couldn't read that photo. Try a JPEG or PNG."));
}
async function saveItem(e) {
  e.preventDefault();
  if (!fm || fm.busy) return;
  const f = $("i-form"), id = fm.id, was = byId[id], d = Object.assign({}, store.items[id] || {});
  EDIT.forEach((k) => { d[k] = f.elements[k].value.trim(); });
  const link = cleanLink(f.elements.link.value);
  const stop = (text, field) => { fm.warn = true; note(text); $("it").scrollTop = 0; field.focus({ preventScroll: true }); };
  if (!d.name) { stop("Give the item a name.", f.elements.name); return; }
  if (link === null) { stop("The shop link doesn't look like a web address. It should start with https://", f.elements.link); return; }
  d.link = link; d.id = id; d.ask = "";
  d.season = SEASONS.filter((s) => f.elements["s-" + s].checked);
  d.style = f.elements.style.value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 6);
  if (fm.isNew) { d.custom = true; d.added = today(); }
  if (!fm.im && (fm.isNew || (was && d.color !== was.color)) && COLORS[d.color]) d.hex = COLORS[d.color];
  if (!fm.im && fm.isNew) d.nophoto = true;
  if (fm.im || fm.add.length) {
    fm.busy = true; $("i-save").disabled = true;
    note((fm.im ? 1 : 0) + fm.add.length > 1 ? "Saving the photos…" : "Saving the photo…");
    try {   // a photo that got through is not sent again if a later one fails and Save is pressed once more
      if (fm.im) {
        if (!fm.sent.tile) fm.sent.tile = await upload(await blobOf(fm.tile, "image/jpeg", 0.86), id + "-tile");
        if (!fm.sent.cut) fm.sent.cut = await upload(await (fm.whole ? blobOf(fm.cutCv, "image/jpeg", 0.88) : blobOf(fm.cutCv, "image/webp", 0.9)), id + "-cut");
        Object.assign(d, { img: fm.sent.tile, cut: fm.sent.cut, cw: fm.cutCv.width, ch: fm.cutCv.height, hex: COLORS[d.color] || fm.hex || "#999999", nophoto: false, photo: "Your photo" });
      }
      for (const p of fm.add) { if (!p.f) p.f = await upload(p.blob, id + "-photo"); }
    } catch (err) {
      fm.busy = false; $("i-save").disabled = false;
      note("Couldn't save the photo: " + gh.reason(err) + ".");
      return;
    }
    fm.busy = false;
  }
  if (fm.moreChanged || fm.add.length) d.more = fm.more.concat(fm.add.map((p) => ({ f: p.f, w: p.w, h: p.h })));
  saveDoc("items", id, d, (fm.isNew ? "Add item: " : "Update item: ") + d.name);
  $("it").close(); applyEdits();
  if ($("dlg").open) { shown = shown.map((x) => byId[x.id]).filter(Boolean); if (byId[id]) openItem(id); else $("dlg").close(); }
}
function hideItem() {
  const id = fm && fm.id;
  if (!byId[id] || !window.confirm("Remove item " + no(byId[id]) + " from the wardrobe and from outfits?")) return;
  saveDoc("items", id, Object.assign({}, store.items[id] || {}, { id: id, hidden: true }), "Remove item " + id + " from the wardrobe");
  $("it").close();
  if ($("dlg").open) $("dlg").close();
  applyEdits();
}

/* ---------- start ---------- */
function remember() { try { sessionStorage.setItem("wardrobe-view", JSON.stringify(state)); } catch (e) {} }
function recall() { try { return JSON.parse(sessionStorage.getItem("wardrobe-view") || "null"); } catch (e) { return null; } }
function getJSON(url) { return fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }); }
function boot() {
  const saved = recall();
  if (saved && typeof saved === "object") {
    if (saved.view === "looks" || saved.view === "items") state.view = saved.view;
    if (typeof saved.q === "string") state.q = saved.q;
    if (typeof saved.cat === "string") state.cat = saved.cat;
    MULTI.forEach((k) => { if (Array.isArray(saved[k])) state[k] = saved[k].filter((v) => typeof v === "string"); });
    state.more = !!saved.more;
  }
  $("q").value = state.q; $("more").open = state.more;
  Promise.all([getJSON("data/items.json"), getJSON("data/looks.json").catch(() => [])]).then((res) => {
    baseItems = res[0]; baseLooks = res[1];
    applyEdits();
    setView(state.view || (looks.length ? "looks" : "items"));
    loadStore();
  }).catch(() => {
    setView("items");
    $("sync").textContent = "";
    $("list").replaceChildren(el("p", "empty", "Couldn't load the wardrobe. Reload the page."));
  });
}

$("tab-looks").addEventListener("click", () => setView("looks"));
$("tab-items").addEventListener("click", () => setView("items"));
$("q").addEventListener("input", (e) => { state.q = e.target.value; update(); });
$("more").addEventListener("toggle", (e) => { state.more = e.target.open; });
$("d-close").addEventListener("click", () => $("dlg").close());
$("d-prev").addEventListener("click", () => step(-1));
$("d-next").addEventListener("click", () => step(1));
$("d-edit").addEventListener("click", () => { if (byId[state.open]) openItemForm(byId[state.open]); });
$("d-slides").addEventListener("click", () => askFind($("d-find").hidden));
$("d-slides").addEventListener("scroll", watchSlide, { passive: true });
$("d-sprev").addEventListener("click", () => goSlide(slide - 1));
$("d-snext").addEventListener("click", () => goSlide(slide + 1));
$("d-find-open").addEventListener("click", () => askFind(true));
$("f-no").addEventListener("click", () => askFind(false));
$("f-yes").addEventListener("click", () => setTimeout(() => askFind(false), 0));
$("dlg").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$("dlg").addEventListener("keydown", (e) => { if ($("it").open) return; if (e.key === "ArrowLeft") step(-1); else if (e.key === "ArrowRight") step(1); });
$("dlg").addEventListener("close", () => {
  state.open = ""; unlock();
  const b = document.querySelector('.item[data-id="' + lastOpen + '"]');
  if (b && !$("view-items").hidden) b.focus();
});
$("new-look").addEventListener("click", () => openEditor(null));
$("new-photo").addEventListener("click", () => $("f-look").click());
$("f-look").addEventListener("change", pickLookPhoto);
$("e-cancel").addEventListener("click", () => $("ed").close());
$("e-save").addEventListener("click", saveLook);
$("e-del").addEventListener("click", deleteLook);
$("ed").addEventListener("close", unlock);
$("new-item").addEventListener("click", () => openItemForm(null));
$("i-cancel").addEventListener("click", () => $("it").close());
$("i-file").addEventListener("change", pickItemPhoto);
$("i-cut").addEventListener("change", prepPhoto);
$("i-add").addEventListener("change", pickMore);
$("i-form").addEventListener("submit", saveItem);
$("i-form").addEventListener("input", () => { if (fm && fm.warn) { fm.warn = false; note(fm.hint); } });
$("i-hide").addEventListener("click", hideItem);
$("it").addEventListener("close", unlock);
$("gh-open").addEventListener("click", openGitHub);
$("gh-retry").addEventListener("click", () => gh.flush().catch(() => {}));
$("g-close").addEventListener("click", () => $("gh").close());
$("g-form").addEventListener("submit", connectGitHub);
$("g-off").addEventListener("click", disconnectGitHub);
$("gh").addEventListener("close", unlock);

gh.onStatus(setStatus);
window.addEventListener("pagehide", remember);
window.addEventListener("beforeunload", (e) => { if (gh.unsaved()) { e.preventDefault(); e.returnValue = ""; } });
boot();
