"use strict";
/* ---------- ESPACE PRIVÉ (contenu chiffré, ouvert par mot de passe) ----------
   livre.enc.json (contenu du livre) et oeuvres.enc.json (images des œuvres protégées)
   sont illisibles sans le mot de passe. Une fois ouverts, ils sont gardés uniquement
   dans ce téléphone et marchent hors ligne. */
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const KEY = "edl-livre-v1", PKEY = "edl-livre-prog-v1", OKEY = "edl-oeuvres-v1";
const GAP = [0, 1, 2, 4, 8, 16];
const dayN = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return Math.round((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

let BOOK = null, REV = "";
try { const l = JSON.parse(localStorage.getItem(KEY) || "null"); if (l && l.book) { BOOK = l.book; REV = l.rev || ""; } } catch (e) {}
let OREV = "";
window.PRIV_IMG = null;
try { const o = JSON.parse(localStorage.getItem(OKEY) || "null"); if (o && o.images) { window.PRIV_IMG = o.images; OREV = o.rev || ""; } } catch (e) {}
const nImg = () => window.PRIV_IMG ? Object.keys(window.PRIV_IMG).length : 0;
let P = {cards: {}, quiz: {}, read: {}};
try { P = Object.assign(P, JSON.parse(localStorage.getItem(PKEY) || "{}")); } catch (e) {}
const saveP = () => { try { localStorage.setItem(PKEY, JSON.stringify(P)); } catch (e) {} };

async function fetchEnc(name) {
  const r = await fetch(name, {cache: "no-cache"});
  if (!r.ok) throw new Error("absent");
  const j = await r.json();
  if (!j || j.format !== "prepa-louvre-livre" || !j.ct) throw new Error("format");
  return j;
}
async function decrypt(enc, pw) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({name: "PBKDF2", hash: "SHA-256", salt: unb64(enc.salt), iterations: enc.iter}, base, {name: "AES-GCM", length: 256}, false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({name: "AES-GCM", iv: unb64(enc.iv)}, key, unb64(enc.ct));
  return JSON.parse(new TextDecoder().decode(plain));
}
function keepBook(book, rev) { BOOK = book; REV = rev || ""; localStorage.setItem(KEY, JSON.stringify({rev: REV, book})); }
function keepImg(data, rev) { const images = {}; for (const [k, v] of Object.entries(data.images || {})) images[k] = {...v, priv: 1}; window.PRIV_IMG = images; OREV = rev || ""; localStorage.setItem(OKEY, JSON.stringify({rev: OREV, images})); }

const cardsOf = ch => (ch.cartes || []).map((c, i) => ({...c, id: ch.id + ":" + i, ch}));
const allCards = () => BOOK.chapitres.flatMap(cardsOf);
const box = id => (P.cards[id] && P.cards[id].box) || 0;
function chapStats(ch) {
  const cs = cardsOf(ch), known = cs.filter(c => box(c.id) >= 3).length, q = P.quiz[ch.id];
  return {n: cs.length, known, q: q && q.n ? Math.round(q.ok / q.n * 100) : null};
}

/* ---------- écrans ---------- */
let view = {k: "home"};
function render() {
  const el = $("livre-body"); if (!el) return;
  if (!BOOK && !window.PRIV_IMG) return renderLocked(el);
  if (!BOOK) return renderNoBook(el);
  if (view.k === "chap") return renderChap(el, BOOK.chapitres.find(c => c.id === view.id));
  if (view.k === "cards") return renderCards(el);
  if (view.k === "quiz") return renderQuiz(el);
  renderHome(el);
}
window.renderLivre = () => { view = {k: "home"}; render(); };

function renderLocked(el, msg) {
  el.innerHTML = `<div class="card soft"><h3>Espace privé</h3>
  <p>Le contenu tiré du livre et les images des œuvres récentes sont protégés par un mot de passe. Tape-le une seule fois : tout restera ensuite dans ton téléphone, même sans réseau.</p>
  <label class="f" for="lv-pw">Mot de passe</label><input type="password" id="lv-pw" autocomplete="current-password">
  <button class="p big" id="lv-open" style="margin-top:12px">Ouvrir</button><div id="lv-msg" style="margin-top:10px">${msg || ""}</div></div>`;
  const go = async () => {
    const pw = $("lv-pw").value, m = $("lv-msg"), ko = t => { m.innerHTML = `<p class="small" style="color:var(--ko)">${t}</p>`; $("lv-open").disabled = false; };
    if (!pw) return ko("Tape le mot de passe.");
    $("lv-open").disabled = true; m.innerHTML = `<p class="small mute">Ouverture…</p>`;
    const files = await Promise.all(["livre.enc.json", "oeuvres.enc.json"].map(n => fetchEnc(n).catch(e => null)));
    if (!files[0] && !files[1]) return ko(navigator.onLine ? "Le contenu privé n'est pas encore en ligne." : "Il faut du réseau la première fois pour récupérer le contenu privé.");
    let ok = 0;
    try {
      if (files[0]) { try { keepBook(await decrypt(files[0], pw), files[0].rev); ok++; } catch (e) { if (e.name === "QuotaExceededError") throw e; } }
      if (files[1]) { try { keepImg(await decrypt(files[1], pw), files[1].rev); ok++; } catch (e) { if (e.name === "QuotaExceededError") throw e; } }
    } catch (e) { return ko("Mémoire du téléphone pleine : impossible de garder le contenu privé."); }
    if (!ok) { ko("Mot de passe incorrect."); $("lv-pw").select(); return; }
    view = {k: "home"}; render();
  };
  $("lv-open").onclick = go;
  $("lv-pw").addEventListener("keydown", e => { if (e.key === "Enter") go(); });
}

const imgLine = () => nImg() ? `<div class="card soft"><p style="margin:0"><strong>Images des œuvres récentes : ${nImg()} déverrouillées ✓</strong></p><p class="small mute" style="margin:4px 0 0">Elles apparaissent dans les fiches, les cartes et « Reconnaître » (onglet Œuvres). Réservées à tes révisions : ne les diffuse pas.</p></div>` : "";
function lockAll() { if (!confirm("Retirer le contenu privé (livre et images) de ce téléphone ? Il faudra retaper le mot de passe pour le rouvrir. Ta progression est gardée.")) return; localStorage.removeItem(KEY); localStorage.removeItem(OKEY); BOOK = null; window.PRIV_IMG = null; render(); }
function renderNoBook(el) {
  el.innerHTML = `${imgLine()}<div class="card"><h3>Livre de préparation</h3><p class="small mute">Le contenu du livre n'est pas encore disponible. Il apparaîtra ici dès qu'il sera mis en ligne.</p></div><div id="lv-upd"></div><button class="wide" id="lv-lock">Retirer le contenu privé de ce téléphone</button>`;
  $("lv-lock").onclick = lockAll; checkUpdate();
}

function renderHome(el) {
  const t = dayN(), due = allCards().filter(c => (P.cards[c.id] ? P.cards[c.id].due : 0) <= t).length;
  el.innerHTML = `<div class="card soft"><p class="tiny mute" style="margin:0">${esc(BOOK.auteurs || "")}</p><h3 style="margin:2px 0 6px">${esc(BOOK.titre || "Livre de préparation")}</h3>
    ${BOOK.edition ? `<p class="small mute">${esc(BOOK.edition)}</p>` : ""}
    <div class="stack"><button class="p big" id="lv-cards">Cartes du livre${due ? ` · ${due} à revoir` : ""}</button><button id="lv-quiz">10 questions sur tout le livre</button></div></div>
  <div id="lv-upd"></div>${imgLine()}
  <h3>Chapitres</h3>
  ${BOOK.chapitres.map(ch => { const s = chapStats(ch); return `<button class="card w" data-ch="${esc(ch.id)}" style="width:100%;text-align:left;padding:14px;display:block">
    <span class="tiny mute">${esc(ch.num || "")}${ch.pages ? " · p. " + esc(ch.pages) : ""}${P.read[ch.id] ? " · lu ✓" : ""}</span><br><strong>${esc(ch.titre)}</strong><br>
    <span class="tiny mute">${s.n ? `${s.known}/${s.n} cartes sues` : ""}${s.q !== null ? ` · quiz ${s.q} %` : ""}</span></button>`; }).join("")}
  <p class="small mute" style="margin-top:16px">${esc(BOOK.note || "Résumés, cartes et questions rédigés à partir du livre, pour un usage personnel. Le livre fait foi : reporte-toi aux pages indiquées.")}</p>
  <button class="wide" id="lv-lock">Retirer le contenu privé de ce téléphone</button>`;
  $("lv-cards").onclick = () => { view = {k: "cards"}; render(); };
  $("lv-quiz").onclick = () => { view = {k: "quiz"}; render(); };
  el.querySelectorAll("[data-ch]").forEach(b => b.onclick = () => { view = {k: "chap", id: b.dataset.ch}; render(); window.scrollTo(0, 0); });
  $("lv-lock").onclick = lockAll;
  checkUpdate();
}

function renderChap(el, ch) {
  if (!ch) { view = {k: "home"}; return render(); }
  P.read[ch.id] = true; saveP();
  const list = (t, a) => a && a.length ? `<h3>${t}</h3><ul>${a.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
  el.innerHTML = `<button id="lv-back">‹ Tous les chapitres</button>
  <div class="card" style="margin-top:12px"><p class="tiny mute" style="margin:0">${esc(ch.num || "")}${ch.pages ? " · pages " + esc(ch.pages) + " du livre" : ""}</p><h2>${esc(ch.titre)}</h2>
  ${(ch.resume || []).map(p => `<p>${esc(p)}</p>`).join("")}
  ${list("À retenir", ch.retenir)}
  ${list("Méthode", ch.methode)}
  ${(ch.oeuvres || []).length ? `<h3>Œuvres et exemples cités</h3><ul>${ch.oeuvres.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
  ${(ch.sujets || []).map(s => `<div class="card soft"><strong>${esc(s.titre)}</strong>${s.consigne ? `<p class="small">${esc(s.consigne)}</p>` : ""}${(s.pistes || []).length ? `<details><summary class="small">Pistes (après avoir cherché)</summary><ul class="small">${s.pistes.map(x => `<li>${esc(x)}</li>`).join("")}</ul></details>` : ""}</div>`).join("")}
  </div>
  <div class="stack">${(ch.cartes || []).length ? `<button class="p big" id="lv-cc">Cartes de ce chapitre (${ch.cartes.length})</button>` : ""}${(ch.quiz || []).length ? `<button id="lv-cq">Questions de ce chapitre (${ch.quiz.length})</button>` : ""}</div>`;
  $("lv-back").onclick = () => { view = {k: "home"}; render(); };
  if ($("lv-cc")) $("lv-cc").onclick = () => { view = {k: "cards", ch: ch.id}; render(); };
  if ($("lv-cq")) $("lv-cq").onclick = () => { view = {k: "quiz", ch: ch.id}; render(); };
}

function pickCards() {
  const t = dayN(), pool = view.ch ? cardsOf(BOOK.chapitres.find(c => c.id === view.ch)) : allCards();
  const due = pool.filter(c => (P.cards[c.id] ? P.cards[c.id].due : 0) <= t);
  return shuffle(due.length ? due : pool.slice().sort((a, b) => box(a.id) - box(b.id))).slice(0, 10);
}
function renderCards(el) {
  const L = pickCards(); let i = 0, ok = 0;
  const back = () => { view = view.ch ? {k: "chap", id: view.ch} : {k: "home"}; render(); };
  if (!L.length) { el.innerHTML = `<p class="mute">Pas encore de cartes.</p><button id="lv-b">Retour</button>`; $("lv-b").onclick = back; return; }
  const step = shown => {
    if (i >= L.length) { el.innerHTML = `<div class="card soft" style="text-align:center;padding:24px"><h2>${ok}/${L.length} sues</h2><p class="mute">Les autres reviendront dès demain.</p><button class="p big" id="lv-b">Terminer</button></div>`; $("lv-b").onclick = back; return; }
    const c = L[i];
    el.innerHTML = `<p class="tiny mute">${i + 1}/${L.length} · ${esc(c.ch.titre)}</p><div class="card" style="min-height:180px"><p style="font-size:19px;font-weight:600">${esc(c.q)}</p>${shown ? `<hr style="border:0;border-top:1px solid var(--line)"><p>${esc(c.r)}</p>` : ""}</div>
      ${shown ? `<div class="rate"><button data-r="0">À revoir</button><button data-r="1">Presque</button><button class="p" data-r="2">Je savais</button></div>` : `<button class="p wide" id="lv-flip">Voir la réponse</button>`}
      <button class="wide" id="lv-stop" style="margin-top:10px">Arrêter</button>`;
    $("lv-stop").onclick = back;
    if (!shown) $("lv-flip").onclick = () => step(true);
    else el.querySelectorAll("[data-r]").forEach(b => b.onclick = () => {
      const k = +b.dataset.r, s = P.cards[c.id] || {box: 0};
      s.box = k === 0 ? 1 : k === 1 ? Math.max(1, s.box) : Math.min(5, s.box + 1); s.due = dayN() + GAP[s.box]; P.cards[c.id] = s; saveP();
      if (k === 2) ok++; i++; step(false);
    });
  };
  step(false);
}

function renderQuiz(el) {
  const chs = view.ch ? [BOOK.chapitres.find(c => c.id === view.ch)] : BOOK.chapitres;
  const L = shuffle(chs.flatMap(ch => (ch.quiz || []).map(q => ({...q, ch})))).slice(0, 10);
  let i = 0, ok = 0;
  const back = () => { view = view.ch ? {k: "chap", id: view.ch} : {k: "home"}; render(); };
  if (!L.length) { el.innerHTML = `<p class="mute">Pas encore de questions.</p><button id="lv-b">Retour</button>`; $("lv-b").onclick = back; return; }
  const step = () => {
    if (i >= L.length) { el.innerHTML = `<div class="card soft" style="text-align:center;padding:24px"><h2>${ok}/${L.length}</h2><p class="mute">${ok >= L.length * .8 ? "Très bien !" : "Relis les chapitres concernés."}</p><button class="p big" id="lv-b">Terminer</button></div>`; $("lv-b").onclick = back; return; }
    const q = L[i], o = shuffle(q.o);
    el.innerHTML = `<p class="tiny mute">${i + 1}/${L.length} · ${esc(q.ch.titre)}</p><p style="font-size:19px;font-weight:600">${esc(q.q)}</p><div class="opts">${o.map((x, k) => `<button data-k="${k}">${esc(x)}</button>`).join("")}</div><div id="lv-fb" style="margin-top:12px"></div>`;
    el.querySelectorAll(".opts button").forEach(b => b.onclick = () => {
      const good = o[+b.dataset.k] === q.a; if (good) ok++;
      const s = P.quiz[q.ch.id] || {ok: 0, n: 0}; s.n++; if (good) s.ok++; P.quiz[q.ch.id] = s; saveP();
      el.querySelectorAll(".opts button").forEach(x => { x.disabled = true; if (o[+x.dataset.k] === q.a) x.classList.add("good"); else if (x === b) x.classList.add("bad"); });
      $("lv-fb").innerHTML = `<p style="color:${good ? "var(--ok)" : "var(--ko)"}"><strong>${good ? "Juste !" : "Réponse : " + esc(q.a)}</strong></p>${q.x ? `<p class="small mute">${esc(q.x)}</p>` : ""}<button class="p wide" id="lv-n">Suivante</button>`;
      $("lv-n").onclick = () => { i++; step(); };
    });
  };
  step();
}

/* un nouveau contenu (chapitres ou images) a été mis en ligne, ou un fichier encore jamais ouvert ? */
async function checkUpdate() {
  if (!navigator.onLine) return;
  const todo = [];
  for (const [name, rev, has] of [["livre.enc.json", REV, !!BOOK], ["oeuvres.enc.json", OREV, !!window.PRIV_IMG]]) {
    try { const enc = await fetchEnc(name); if (!has || (enc.rev && enc.rev !== rev)) todo.push([name, enc]); } catch (e) {}
  }
  const z = $("lv-upd"); if (!todo.length || !z) return;
  z.innerHTML = `<div class="card dl"><p style="margin:0 0 8px"><strong>Nouveau contenu privé disponible.</strong></p><input type="password" id="lv-pw2" placeholder="Mot de passe" autocomplete="current-password"><button class="p wide" id="lv-up" style="margin-top:8px">Mettre à jour</button><div id="lv-m2"></div></div>`;
  $("lv-up").onclick = async () => {
    let ok = 0;
    for (const [name, enc] of todo) { try { const d = await decrypt(enc, $("lv-pw2").value); name === "livre.enc.json" ? keepBook(d, enc.rev) : keepImg(d, enc.rev); ok++; } catch (e) {} }
    if (ok) render(); else $("lv-m2").innerHTML = `<p class="small" style="color:var(--ko)">Mot de passe incorrect.</p>`;
  };
}
}
