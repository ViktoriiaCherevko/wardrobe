// Storage: the owner's edits and photos are read from and written to the repository through GitHub's API.
//   edits.json   every changed or added outfit and item, on the data branch
//   uploads/     photos added from the site, on the data branch
// Reading needs no key. Writing needs the owner's access key, which stays in this browser.
import { REPO } from "./config.js";

const API = "https://api.github.com/repos/" + REPO.owner + "/" + REPO.repo;
const RAW = "https://raw.githubusercontent.com/" + REPO.owner + "/" + REPO.repo + "/" + REPO.dataBranch + "/";
const KEY_NAME = "wardrobe-github-key";
const EDITS = "edits.json";

let key = "";
let remote = null;                 // { data, sha }: the edits file as GitHub last gave or accepted it
let pending = [];                  // changes that are not written yet
let chain = Promise.resolve();     // writes go one after another: GitHub refuses two at once on one branch
let notify = function () {};

export function onStatus(fn) { notify = fn; }
export function connected() { return !!key; }
export function unsaved() { return pending.length > 0; }
export function waiting() { return pending.map(function (op) { return { kind: op.kind, id: op.id, data: copy(op.data) }; }); }
export function fileUrl(name) { return RAW + "uploads/" + name; }

function readKey() { try { return localStorage.getItem(KEY_NAME) || ""; } catch (e) { return ""; } }
function keepKey(value) { try { if (value) localStorage.setItem(KEY_NAME, value); else localStorage.removeItem(KEY_NAME); } catch (e) {} }

function headers(withBody, useKey) {
  const h = { Accept: "application/vnd.github+json" };
  const k = useKey === undefined ? key : useKey;
  if (k) h.Authorization = "Bearer " + k;
  if (withBody) h["Content-Type"] = "application/json";
  return h;
}
function problem(status, text) { const e = new Error(text || ""); e.status = status; return e; }
async function failure(response) {
  let text = "";
  try { text = (await response.json()).message || ""; } catch (e) {}
  return problem(response.status, text);
}
function request(url, options, seconds) {   // fetch that gives up instead of waiting forever
  const stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, (seconds || 30) * 1000);
  return fetch(url, Object.assign({ cache: "no-store", signal: stop.signal }, options)).finally(function () { clearTimeout(timer); });
}

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64) {
  const bin = atob(String(b64).replace(/\s/g, "")), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
function blobBase64(blob) {
  return new Promise(function (resolve, reject) {
    const reader = new FileReader();
    reader.onload = function () { resolve(String(reader.result).split(",")[1]); };
    reader.onerror = function () { reject(reader.error); };
    reader.readAsDataURL(blob);
  });
}
function shape(d) {
  const ok = function (v) { return v && typeof v === "object" && !Array.isArray(v); };
  return { looks: ok(d) && ok(d.looks) ? d.looks : {}, items: ok(d) && ok(d.items) ? d.items : {} };
}
function copy(v) { return JSON.parse(JSON.stringify(v)); }

async function fetchEdits() {
  const r = await request(API + "/contents/" + EDITS + "?ref=" + encodeURIComponent(REPO.dataBranch), { headers: headers() });
  if (r.status === 404) return { data: shape(), sha: null };
  if (!r.ok) throw await failure(r);
  const file = await r.json();
  let content = file.content;
  if (!content) {   // GitHub leaves the content out of files over 1 MB
    const b = await request(API + "/git/blobs/" + file.sha, { headers: headers() });
    if (!b.ok) throw await failure(b);
    content = (await b.json()).content;
  }
  return { data: shape(JSON.parse(fromBase64(content))), sha: file.sha };
}

// Reads the saved edits. state: "connected" (can save), "view" (no key on this device),
// "expired" (the key stopped working) or "offline" (GitHub could not be reached).
export async function load() {
  key = readKey();
  try {
    remote = await fetchEdits();
    return { data: copy(remote.data), state: key ? "connected" : "view" };
  } catch (e) {
    if (key && e.status === 401) {
      key = ""; keepKey("");
      try { remote = await fetchEdits(); return { data: copy(remote.data), state: "expired" }; } catch (e2) {}
    }
  }
  remote = null;
  try {   // the API did not answer, for example the hourly limit for visitors: use the public copy, which can be a few minutes old
    const r = await request(RAW + EDITS, {});
    if (r.ok) return { data: shape(await r.json()), state: key ? "connected" : "view" };
  } catch (e) {}
  return { data: shape(), state: "offline" };
}

// Checks an access key and keeps it in this browser.
export async function connect(value) {
  value = String(value || "").trim();
  if (!value) throw problem(0, "empty");
  const r = await request(API, { headers: headers(false, value) });
  if (!r.ok) throw await failure(r);
  const repo = await r.json();
  if (!repo.permissions || !repo.permissions.push) throw problem(403, "no-push");
  key = value; keepKey(value);
}
export function disconnect() { key = ""; keepKey(""); pending = []; }

function enqueue(job) { const run = chain.then(job); chain = run.catch(function () {}); return run; }
function putFile(path, content, sha, message, seconds) {
  const body = { message: message, content: content, branch: REPO.dataBranch };
  if (sha) body.sha = sha;
  return request(API + "/contents/" + path, { method: "PUT", headers: headers(true), body: JSON.stringify(body) }, seconds);
}

async function writeEdits() {
  if (!pending.length) return;
  const batch = pending.slice();
  const message = batch.length === 1 ? batch[0].message : "Update wardrobe (" + batch.length + " changes)";
  for (let attempt = 0; attempt < 4; attempt++) {
    if (!remote || attempt) remote = await fetchEdits();   // start from the newest file, so edits made on another device are kept
    const next = { looks: Object.assign({}, remote.data.looks), items: Object.assign({}, remote.data.items) };
    batch.forEach(function (op) { next[op.kind][op.id] = op.data; });
    const r = await putFile(EDITS, toBase64(JSON.stringify(next, null, 1) + "\n"), remote.sha, message);
    if (r.ok) {
      remote = { data: next, sha: (await r.json()).content.sha };
      pending = pending.filter(function (op) { return batch.indexOf(op) < 0; });
      return;
    }
    if (r.status !== 409 && r.status !== 422) throw await failure(r);   // 409 and 422: the file changed since it was read
  }
  throw problem(409, "conflict");
}

// Writes everything that is waiting. The page shows the change at once; this makes it permanent.
export function flush() {
  if (!key) return Promise.reject(problem(401, "not-connected"));
  if (!pending.length) return Promise.resolve();
  notify("saving");
  return enqueue(writeEdits).then(
    function () { notify(pending.length ? "saving" : "saved"); },
    function (e) { notify("error", e); throw e; }
  );
}
export function save(kind, id, data, message) {
  pending.push({ kind: kind, id: id, data: copy(data), message: message || "Update wardrobe" });
  return flush();
}

// Stores a photo and gives back its file name. The edit that refers to it is saved separately.
export function upload(blob, stem) {
  if (!key) return Promise.reject(problem(401, "not-connected"));
  const ext = blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg";
  const name = stem + "-" + Date.now().toString(36) + "." + ext;
  notify("saving");
  return enqueue(async function () {
    const r = await putFile("uploads/" + name, await blobBase64(blob), null, "Add photo " + name, 120);
    if (!r.ok) throw await failure(r);
    return name;
  }).catch(function (e) { notify(pending.length ? "saving" : "ready"); throw e; });
}

// A short reason for a failed request, for messages on the page.
export function reason(e) {
  if (!e || e.status === undefined) return "no connection to GitHub";
  if (e.status === 401) return "GitHub did not accept the access key";
  if (e.status === 403) return /rate limit/i.test(e.message) ? "GitHub is limiting requests, try again in a few minutes" : "this key may not write to the repository (it needs Contents: Read and write)";
  if (e.status === 404) return "the repository or its data branch was not found";
  if (e.status === 409) return "another device was saving at the same moment";
  if (e.status === 413 || e.status === 422) return "GitHub refused the file";
  return e.message || "GitHub answered with an error";
}
