"use strict";
if (typeof CAPS === "undefined") { globalThis.CAPS = []; globalThis.VID = []; } /* un ancien index.html peut rester en cache pendant une mise à jour */
{
/* À changer à CHAQUE mise en ligne (heure de Paris), en même temps que le numéro de SHELL dans sw.js */
const VERSION = "26 décembre 2026 à 10 h 15";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const R = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const words = s => (String(s).trim().match(/\S+/g) || []).length;
const plural = (n, w) => n + " " + w + (n > 1 ? "s" : "");
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const dayN = d => Math.round((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5);
const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const fmt = d => d.toLocaleDateString("fr-FR", {day: "numeric", month: "long"});
function toast(msg, ms = 2600) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), ms); }

/* ---------- ÉTAT (enregistré dans le téléphone) ---------- */
const KEY = "edl-prep-v2";
const BASE = {cards: {}, quiz: {}, plan: {}, light: {}, days: {}, desc: {text: "", pick: null, grid: {}}, comp: {sujet: 0, ana: "", prob: "", plan: "", txt: "", works: [], grid: {}}, log: [], timers: {}, mock: null, vids: {}, myv: [], notes: {}, updated: 0};
let S = JSON.parse(JSON.stringify(BASE));
try { const l = JSON.parse(localStorage.getItem(KEY) || "null"); if (l) S = Object.assign(S, l); } catch (e) {}
function save() { S.updated = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("Mémoire du téléphone pleine : enregistre une copie et fais du tri."); } }
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- RÉSEAU ---------- */
const net = () => { $("net").textContent = navigator.onLine ? "" : "Hors ligne ✓"; };
addEventListener("online", () => { net(); cacheImages(false); }); addEventListener("offline", net); net();

/* ---------- NAVIGATION ---------- */
const VIEWS = {jour: "Aujourd'hui", oeuvres: "Les 33 œuvres", videos: "Vidéos", reperes: "Repères", epreuves: "Épreuves", planning: "Planning", livre: "Livre"};
function route() {
  const v = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : "jour";
  document.querySelectorAll("video").forEach(x => x.pause());
  Object.keys(VIEWS).forEach(x => { const el = $("v-" + x); if (el) el.classList.toggle("hide", x !== v); });
  document.querySelectorAll("#tabs a").forEach(a => a.classList.toggle("on", a.dataset.v === v));
  $("ttl").textContent = VIEWS[v];
  if (v === "jour") renderHome();
  if (v === "planning") renderPlan();
  if (v === "oeuvres") renderWorks();
  if (v === "videos") renderVideos();
  if (v === "livre" && window.renderLivre) window.renderLivre();
  window.scrollTo(0, 0);
}
addEventListener("hashchange", route);

/* ---------- FEUILLE PLEIN ÉCRAN ---------- */
let sheetClose = null;
function openSheet(title, onClose) { const open = !$("sheet").classList.contains("hide"); $("sh-t").textContent = title; $("sh-b").innerHTML = ""; $("sh-p").classList.add("hide"); $("sheet").classList.remove("hide"); document.body.style.overflow = "hidden"; $("sheet").scrollTop = 0; if (onClose || !open) sheetClose = onClose || null; if (!open) history.pushState({sheet: 1}, ""); return $("sh-b"); }
function closeSheet(fromPop) { if ($("sheet").classList.contains("hide")) return; $("sh-b").querySelectorAll("video").forEach(v => v.pause()); $("sheet").classList.add("hide"); document.body.style.overflow = ""; const f = sheetClose; sheetClose = null; if (f) f(); if (!fromPop && history.state && history.state.sheet) history.back(); }
$("sh-x").onclick = () => closeSheet();
addEventListener("popstate", () => closeSheet(true));
const setProg = p => { $("sh-p").classList.remove("hide"); $("sh-p").firstChild.style.width = Math.round(p * 100) + "%"; };

/* ---------- IMAGES ---------- */
const imgOf = w => (window.PRIV_IMG && window.PRIV_IMG[w.id]) || IMG[w.id];
function imgTag(x, cls = "pic", alt = "") { return x ? `<img class="${cls}" src="${imgUrl(x.f)}" alt="${esc(alt)}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('p'),{className:'small mute',textContent:'Image indisponible hors ligne : ouvre l\\'application une fois avec du réseau.'}))">` : ""; }
const credit = x => x ? `<p class="credit">${x.cmp ? "<strong>Œuvre comparable, pas celle du programme.</strong> " : ""}${x.priv ? "Image protégée, réservée à tes révisions (ne pas la diffuser). " : ""}Photo : ${x.src ? `<a href="${esc(x.src)}" target="_blank" rel="noopener">${esc(x.who || "source")}</a>` : esc(x.who || "")}${x.src || x.who ? ", " : ""}${x.src || x.priv ? esc(x.l || "") : `<a href="${imgPage(x.f)}" target="_blank" rel="noopener">Wikimedia Commons</a>, ${esc(x.l)}`}</p>` : "";
const searchLink = w => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent((w.a ? w.a + " " : "") + w.t + " " + w.cons.split(",")[0])}`;
async function cacheImages(manual) {
  if (!("caches" in window) || !navigator.onLine) { if (manual) toast("Il faut du réseau pour télécharger les images."); return; }
  const c = await caches.open("edl-img-v1"); let n = 0, fail = 0;
  for (const u of ALL_IMG_URLS) {
    if (await c.match(u)) { n++; continue; }
    try { const r = await fetch(u, {mode: "no-cors"}); await c.put(u, r); n++; } catch (e) { fail++; }
    showImgStat(n);
  }
  showImgStat(n);
  if (manual) toast(fail ? `${n} images prêtes, ${fail} en échec : réessaie plus tard.` : "Toutes les images sont prêtes pour le hors-ligne.");
}
async function showImgStat(n) {
  if (n === undefined && "caches" in window) { const c = await caches.open("edl-img-v1"); n = 0; for (const u of ALL_IMG_URLS) if (await c.match(u)) n++; }
  $("imgstat").textContent = `Images disponibles hors ligne : ${n ?? 0} sur ${ALL_IMG_URLS.length}.`;
}
$("dl-img").onclick = () => cacheImages(true);

/* ---------- PLANNING (zone C) ---------- */
const START = new Date(2026, 11, 21);
const inHol = d => HOLIDAYS.find(h => d >= parse(h[0]) && d < parse(h[1]));
const WK_WORKS = [3, 4, 2, 2, 2, 2, 2, 4, 4, 2, 2, 2, 2, 0, 0, 0, 0];
const WK_CAPS = ["frise", "carte", "temples", "dater", "plan-eglise"];
const CIV = ["Mésopotamie et Perse", "Égypte", "Grèce", "Rome", "Inde", "Chine", "Toutes civilisations"];
const WEEKS = [];
{ let k = 0;
  for (let i = 0; i < 17; i++) {
    const s = new Date(START); s.setDate(s.getDate() + i * 7);
    const e = new Date(s); e.setDate(e.getDate() + 6);
    const hol = inHol(s); const works = W.slice(k, k + WK_WORKS[i]); k += WK_WORKS[i];
    const ph = i < 2 ? "Découverte" : i < 13 ? "Approfondissement" : i < 15 ? "Entraînement" : "Sprint final";
    const T = [], P = [];
    if (works.length) T.push("Fiches : " + works.map(w => w.t).join(" · ") + " (lis la fiche, regarde l'image, complète avec la notice du musée)");
    if (works.length) { const c = CAPS.find(x => x.id === "cap-" + WK_CAPS[i]); T.push("Vidéos : " + (c ? "« " + c.t + " » (une minute), puis celles des œuvres de la semaine" : "celles des œuvres de la semaine")); }
    T.push(hol ? "Séance du jour (20 min), chaque jour" : "Séance du jour (20 min), 4 fois dans la semaine");
    T.push(i < 7 ? "Repères : " + CIV[i] + " (frise, sites, pays actuels), puis une série de 10 questions" : "Repères : deux séries de 10 questions");
    if (i === 0) T.push("Description : lis la méthode et l'exemple de très bonne copie, apprends 15 mots du vocabulaire");
    else if (i < 15 && (hol || i % 2 === 0)) T.push("Description chronométrée de 40 minutes (onglet Épreuves)");
    if (i === 1) T.push("Composition : étudie les sujets 2022 et 2025 et l'exemple de très bonne copie");
    else if (i >= 2 && i < 13) T.push(hol ? "Composition complète en 2 heures, puis autocorrection" : i % 2 ? "Composition : plan détaillé en 45 minutes avec 4 œuvres" : "Composition : rédige une introduction complète (30 minutes)");
    else if (i === 13 || i === 14) T.push("Composition complète en 2 heures (mercredi ou samedi après-midi)");
    if (i === 8) T.push("Visite d'un musée : décris une œuvre sur place, à voix haute");
    if (i === 15) { T.push("Concours blanc complet (3 h), à 13 h comme le jour J"); T.push("Deuxième concours blanc en fin de semaine"); }
    if (i === 16) { T.push("Dernier concours blanc en début de semaine, puis révisions légères"); T.push("Préparer convocation, pièce d'identité, stylos ; dormir tôt vendredi"); }
    if (i === 4) P.push("Parcoursup : crée ton dossier et ajoute le vœu École du Louvre (ouverture le 18 janvier)");
    if (i === 10) P.push("Parcoursup : vérifie que le vœu est bien enregistré avant le 11 mars");
    if (i === 12) P.push("Parcoursup : complète ton dossier et confirme le vœu (avant le 1er avril)");
    if (i === 14) P.push("Parcoursup : vérifie que le vœu est confirmé (dernier jour le 1er avril)");
    WEEKS.push({i, s, e, hol: hol ? hol[2] : "", ph, T, P, h: i >= 15 ? "10 à 12 h" : hol ? "5 à 6 h" : "environ 2 h", works});
  }
}
const weekTasks = i => { const w = WEEKS[i]; return S.light[i] ? ["Semaine allégée : séance du jour (20 min), 3 fois", ...w.P] : [...w.T, ...w.P]; };
const tkey = (i, t) => i + "|" + t;
function weekIdx() { const t = today(); for (let i = WEEKS.length - 1; i >= 0; i--) if (t >= WEEKS[i].s) return i; return 0; }
function todoHtml(i) { return weekTasks(i).map(t => { const k = tkey(i, t), d = !!S.plan[k]; return `<li class="${d ? "done" : ""}"><label><input type="checkbox" data-k="${esc(k)}" ${d ? "checked" : ""}><span>${t.startsWith("Parcoursup") ? '<span class="pill red">Parcoursup</span> ' : ""}${esc(t)}</span></label></li>`; }).join(""); }
function renderPlan(keep) {
  const cur = weekIdx();
  $("weeks").innerHTML = WEEKS.map((w, i) => { const L = weekTasks(i), d = L.filter(t => S.plan[tkey(i, t)]).length;
    return `<details class="wk ${i === cur ? "now" : ""} ${w.hol ? "hol" : ""}" ${i === cur || i === keep ? "open" : ""}><summary><div><strong>Semaine ${i + 1} · ${fmt(w.s)} – ${fmt(w.e)}</strong><div class="ph">${w.ph}${w.hol ? " · " + w.hol : ""} · ${S.light[i] ? "allégée" : w.h}${i === cur ? " · <strong>cette semaine</strong>" : ""}</div></div><div><div class="tiny mute" style="text-align:right">${d}/${L.length}</div><div class="wp"><i style="width:${Math.round(d / L.length * 100)}%"></i></div></div></summary><div class="bd"><ul class="todo">${todoHtml(i)}</ul>${w.hol || i >= 15 ? "" : `<button class="wide" data-light="${i}" style="margin-top:8px">${S.light[i] ? "Revenir au programme normal" : "Semaine chargée au lycée : alléger"}</button>`}</div></details>`; }).join("");
}
document.addEventListener("change", e => { const k = e.target.dataset && e.target.dataset.k; if (k) { S.plan[k] = e.target.checked; save(); e.target.closest("li").classList.toggle("done", e.target.checked); } });
document.addEventListener("click", e => { const b = e.target.closest("[data-light]"); if (b) { const i = +b.dataset.light; S.light[i] = !S.light[i]; save(); renderPlan(i); toast(S.light[i] ? "Semaine allégée : seulement la séance du jour." : "Programme normal rétabli."); } });

/* ---------- ACCUEIL ---------- */
function streak() { let n = 0; const d = today(); if (!S.days[iso(d)]) d.setDate(d.getDate() - 1); while (S.days[iso(d)]) { n++; d.setDate(d.getDate() - 1); } return n; }
function renderHome() {
  $("days").textContent = Math.max(0, Math.round((new Date(2027, 3, 17) - today()) / 864e5));
  const done = S.days[iso(today())]; const st = streak();
  $("go-session").textContent = done ? "✓ Séance faite · en refaire une" : "▶ Ma séance du jour · 20 min";
  $("streak").textContent = st ? `${st} jour${st > 1 ? "s" : ""} de suite avec une séance. Continue !` : "Une séance de 20 minutes par jour suffit à tout retenir d'ici avril.";
  const nx = DEADLINES.find(x => parse(x[0]) >= today());
  if (nx) { const n = Math.ceil((parse(nx[0]) - today()) / 864e5); $("deadline").innerHTML = `<p class="small mute" style="margin:0 0 4px">Prochaine échéance · ${fmt(parse(nx[0]))}${n ? ` · dans ${plural(n, "jour")}` : " · aujourd'hui"}</p><strong>${esc(nx[1])}</strong>`; } else $("deadline").classList.add("hide");
  const i = weekIdx(), w = WEEKS[i];
  $("wkname").textContent = `Semaine ${i + 1} · ${fmt(w.s)} – ${fmt(w.e)} · ${w.hol || w.ph}`;
  $("wktodo").innerHTML = todoHtml(i);
  const mast = W.filter(x => lvl(x.id) >= 3).length;
  const qa = Object.values(S.quiz).reduce((a, c) => [a[0] + c.ok, a[1] + c.n], [0, 0]);
  const nd = S.log.filter(l => l.type === "desc").length, nc = S.log.filter(l => l.type === "comp").length, nb = S.log.filter(l => l.type === "blanc").length;
  const sts = [[mast + "/33", "œuvres bien sues", mast / 33], [qa[1] ? Math.round(qa[0] / qa[1] * 100) + " %" : "–", "réussite aux repères", qa[1] ? qa[0] / qa[1] : 0], [nd, "descriptions", Math.min(1, nd / 12)], [nc + nb, "compositions et concours blancs", Math.min(1, (nc + nb) / 10)], [vSeen() + "/" + allV().length, "vidéos vues", vSeen() / allV().length]];
  $("stats").innerHTML = sts.map(s => `<div class="card stat"><b>${s[0]}</b><span class="small mute">${s[1]}</span><div class="meter"><i style="width:${Math.round(s[2] * 100)}%"></i></div></div>`).join("");
  if ($("ver")) $("ver").textContent = "Version du " + VERSION;
  showImgStat();
}

/* ---------- CARTES MÉMOIRE (répétition espacée) ---------- */
const GAP = [0, 1, 2, 4, 8, 16];
const lvl = id => (S.cards[id] && S.cards[id].box) || 0;
const lv = id => `<span class="lv" title="Niveau de mémorisation">${[1, 2, 3, 4, 5].map(k => `<i class="${lvl(id) >= k ? "f" : ""}"></i>`).join("")}</span>`;
function rateCard(id, k) { const c = S.cards[id] || {box: 0}; c.box = k === 0 ? 1 : k === 1 ? Math.max(1, c.box) : Math.min(5, c.box + 1); c.due = dayN(today()) + GAP[c.box]; S.cards[id] = c; save(); }
function dueCards(n) { const t = dayN(today()); const due = shuffle(W.filter(w => (S.cards[w.id] ? S.cards[w.id].due : 0) <= t)); const pool = due.length ? due : W.slice().sort((a, b) => lvl(a.id) - lvl(b.id)).slice(0, 10); return {due: due.length, list: shuffle(pool).slice(0, n)}; }
function cardItem(w, useImg) {
  return (box, next) => {
    let shown = false; const x = imgOf(w); const im = useImg && x;
    const draw = () => {
      box.innerHTML = `<div class="fc">${im ? imgTag(x, "", "Œuvre à reconnaître") : `<span class="tiny mute">${w.n} · ${esc(w.p)}</span><span class="t">${esc(w.t)}</span>`}
      ${shown ? `<div style="text-align:left">${im ? `<p class="t" style="font-size:22px;margin:0 0 6px">${esc(w.t)}</p>` : ""}<p style="margin:0 0 4px"><strong>${esc(w.a || "Anonyme")}</strong> · ${esc(w.d)}</p><p class="small" style="margin:0 0 4px">${esc(w.tech)}</p><p class="small" style="margin:0 0 4px">${esc(w.cons)}</p><p class="tiny mute" style="margin:0">${w.pts.map(esc).join(" · ")}</p></div>` : `<p class="mute small" style="margin:0">${im ? "Quelle est cette œuvre ? Artiste, date, lieu de conservation ?" : "Artiste, date, technique, lieu de conservation ? Réponds de tête."}</p>`}${lv(w.id)}</div>
      ${shown ? `<div class="rate"><button data-r="0">À revoir</button><button data-r="1">Presque</button><button class="p" data-r="2">Je savais</button></div>` : `<button class="p wide" id="flip" style="margin-top:12px">Retourner la carte</button>`}`;
      if (!shown) box.querySelector("#flip").onclick = () => { shown = true; draw(); };
      else box.querySelectorAll("[data-r]").forEach(b => b.onclick = () => { rateCard(w.id, +b.dataset.r); next(+b.dataset.r === 2); });
    };
    draw();
  };
}

/* ---------- QUESTIONS ---------- */
const roman = n => { const m = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]]; let s = ""; for (const [v, r] of m) while (n >= v) { s += r; n -= v; } return s; };
const yr = y => y < 0 ? `${-y} av. J.-C.` : `${y}`;
const sie = c => roman(c) + (c === 1 ? "er" : "e");
const QN = ["1er", "2e", "3e", "4e"];
const quart = y => { const c = Math.floor((y - 1) / 100) + 1, q = Math.ceil((y - (c - 1) * 100) / 25); return `${QN[q - 1]} quart du ${sie(c)} siècle`; };
const opts = (good, pool) => shuffle([good, ...shuffle([...new Set(pool)].filter(x => x !== good)).slice(0, 3)]);
const CATS = {
  chrono: {n: "Chronologie", g: () => { const a = shuffle(EV).slice(0, 4); const old = a.reduce((m, x) => x[1] < m[1] ? x : m); return {q: "Lequel de ces événements est le plus ancien ?", o: shuffle(a.map(x => x[0])), a: old[0], x: a.slice().sort((p, q) => p[1] - q[1]).map(x => x[0] + " (" + yr(x[1]) + ")").join(" → ")}; }},
  date: {n: "Dater un événement", g: () => { const L = EV.filter(x => x[1] > -5000); const e = R(L); return {q: `Quelle date pour : ${e[0]} ?`, o: opts(yr(e[1]), L.map(x => yr(x[1]))), a: yr(e[1])}; }},
  civ: {n: "Sites et civilisations", g: () => { const s = R(SITES); return {q: `À quelle civilisation associer le site de ${s[0]} ?`, o: opts(s[1], SITES.map(x => x[1])), a: s[1]}; }},
  pays: {n: "Sites et pays actuels", g: () => { const s = R(SITES); return {q: `Dans quel pays actuel se trouve le site de ${s[0]} ?`, o: opts(s[2], SITES.map(x => x[2])), a: s[2]}; }},
  romain: {n: "Chiffres romains", g: () => { const y = 1000 + Math.floor(Math.random() * 1027); return {q: `Écris l'année ${y} en chiffres romains.`, input: true, a: roman(y)}; }},
  quart: {n: "Quarts de siècle", g: () => { const y = Math.random() < .5 ? 100 + Math.floor(Math.random() * 1926) : R(EV.filter(e => e[1] > 99))[1]; const g = quart(y); const c = Math.floor((y - 1) / 100) + 1; const pool = [1, 2, 3, 4].flatMap(q => [c - 1, c, c + 1].filter(cc => cc >= 1).map(cc => `${QN[q - 1]} quart du ${sie(cc)} siècle`)); return {q: `À quel quart de siècle appartient l'année ${y} ?`, o: opts(g, pool), a: g}; }},
  voc: {n: "Vocabulaire et plans", g: () => { const v = R(VOC); return Math.random() < .5 ? {q: `Que désigne le mot « ${v[0]} » ?`, o: opts(v[1], VOC.map(x => x[1])), a: v[1]} : {q: `Quel terme correspond à : ${v[1].toLowerCase()} ?`, o: opts(v[0], VOC.map(x => x[0])), a: v[0]}; }},
  myth: {n: "Mythologie et Bible", g: () => { const m = R(MYTH); return {q: m[0] + " ?", o: opts(m[1], MYTH.map(x => x[1])), a: m[1]}; }},
  art: {n: "Dates d'artistes", g: () => { const a = R(ART); return {q: `Quelles sont les dates de ${a[0]} ?`, o: opts(a[1], ART.map(x => x[1])), a: a[1]}; }},
  oeuvre: {n: "Œuvres du programme", g: () => { const w = R(W); const k = Math.random(); if (k < .4) return {q: `Où est conservée l'œuvre « ${w.t} » ?`, o: opts(w.cons, W.map(x => x.cons)), a: w.cons}; if (k < .7) return {q: `De quand date « ${w.t} » ?`, o: opts(w.d, W.map(x => x.d)), a: w.d}; return {q: `Quelle est la technique de « ${w.t} » ?`, o: opts(w.tech, W.map(x => x.tech)), a: w.tech}; }}
};
function quizItem(q, onAnswer) {
  return (box, next) => {
    box.innerHTML = `<p class="small mute" style="margin:0 0 4px">${CATS[q.k] ? CATS[q.k].n : ""}</p><p style="font-size:19px;font-weight:600;margin:0">${esc(q.q)}</p>${q.input ? `<div class="row" style="margin-top:12px"><input id="qin" autocomplete="off" autocapitalize="characters" style="max-width:220px;text-transform:uppercase" aria-label="Ta réponse"><button class="p" id="qok">Valider</button></div>` : `<div class="opts">${q.o.map((o, i) => `<button data-i="${i}">${esc(o)}</button>`).join("")}</div>`}<div id="qfb" style="margin-top:12px"></div>`;
    const done = (good, btn) => {
      if (onAnswer) onAnswer(good);
      if (q.k) { const s = S.quiz[q.k] || {ok: 0, n: 0}; s.n++; if (good) s.ok++; S.quiz[q.k] = s; save(); }
      box.querySelectorAll(".opts button").forEach(b => { b.disabled = true; if (b.textContent === q.a) b.classList.add("good"); else if (b === btn) b.classList.add("bad"); });
      const fb = box.querySelector("#qfb");
      fb.innerHTML = `<p style="margin:0 0 10px;color:${good ? "var(--ok)" : "var(--ko)"}"><strong>${good ? "Juste !" : "Réponse : " + esc(q.a)}</strong></p>${q.x ? `<p class="small mute">${esc(q.x)}</p>` : ""}<button class="p wide" id="qnext">Suivante</button>`;
      fb.querySelector("#qnext").onclick = () => next(good); fb.querySelector("#qnext").focus();
    };
    if (q.input) { const inp = box.querySelector("#qin"); box.querySelector("#qok").onclick = () => done(inp.value.trim().toUpperCase() === q.a); inp.addEventListener("keydown", e => { if (e.key === "Enter") box.querySelector("#qok").click(); }); inp.focus(); }
    else box.querySelectorAll(".opts button").forEach(b => b.onclick = () => done(b.textContent === q.a, b));
  };
}
function recoItem(w) {
  const x = imgOf(w); const others = shuffle(W.filter(o => o !== w)).slice(0, 3);
  const q = {q: "Quelle est cette œuvre ?", o: shuffle([w, ...others].map(o => o.t)), a: w.t, x: `${w.a ? w.a + ", " : ""}${w.d}, ${w.cons}`};
  return (box, next) => { quizItem(q, good => rateCard(w.id, good ? 2 : 0))(box, next); box.insertAdjacentHTML("afterbegin", imgTag(x, "pic", "Œuvre à reconnaître") + (x.cmp ? `<p class="credit"><strong>Œuvre comparable</strong> (même type d'objet)</p>` : "")); };
}

/* lance une suite d'exercices dans la feuille plein écran */
function runSeq(title, items, onEnd) {
  const box = openSheet(title); let i = 0, ok = 0;
  const step = () => {
    if (i >= items.length) { setProg(1); onEnd(box, ok, items.length); return; }
    setProg(i / items.length);
    const div = document.createElement("div"); box.innerHTML = ""; box.appendChild(div);
    items[i](div, good => { if (good) ok++; i++; step(); }); $("sheet").scrollTop = 0;
  };
  step();
}

/* ---------- SÉANCE DU JOUR ---------- */
$("go-session").onclick = () => {
  const w = WEEKS[weekIdx()];
  const cards = dueCards(6).list.map(c => cardItem(c, Math.random() < .4));
  const civCats = ["civ", "pays", "chrono", "date"];
  const qs = Array.from({length: 5}, (_, j) => { const k = j < 2 ? R(civCats) : R(Object.keys(CATS)); return quizItem({k, ...CATS[k].g()}); });
  const withImg = W.filter(x => imgOf(x)); const recos = shuffle(withImg).slice(0, 4).map(recoItem);
  const head = (t, sub) => (box, next) => { box.innerHTML = `<div class="card soft" style="text-align:center;padding:28px 16px"><h2>${t}</h2><p class="mute">${sub}</p><button class="p big" id="go">C'est parti</button></div>`; box.querySelector("#go").onclick = () => next(false); };
  const items = [head("1. Cartes mémoire", "6 œuvres à revoir · 7 minutes environ"), ...cards, head("2. Repères", "5 questions · 5 minutes"), ...qs, head("3. Reconnaître les œuvres", "4 images · 5 minutes"), ...recos];
  runSeq("Séance du jour", items, (box) => {
    S.days[iso(today())] = true; S.log.push({type: "seance", date: Date.now()}); save();
    const st = streak();
    box.innerHTML = `<div class="card soft" style="text-align:center;padding:28px 16px"><h2>Séance terminée ✓</h2><p>${st > 1 ? `${st} jours de suite. Bravo !` : "Bravo, à demain !"}</p><p class="small mute">Cette semaine (${esc(w.ph)}) : ${esc(weekTasks(weekIdx())[0])}</p><button class="p big" id="fin">Retour à l'accueil</button></div>`;
    box.querySelector("#fin").onclick = () => closeSheet();
  });
  sheetClose = () => renderHome();
};

/* ---------- ŒUVRES ---------- */
[P1, P2, P3].forEach(p => $("fper").insertAdjacentHTML("beforeend", `<option>${p}</option>`));
const THEMES = [...new Set(W.flatMap(w => w.th))].sort((a, b) => a.localeCompare(b, "fr"));
THEMES.forEach(t => $("fth").insertAdjacentHTML("beforeend", `<option>${esc(t)}</option>`));
const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function renderWorks() {
  const q = norm($("q").value), p = $("fper").value, t = $("fth").value;
  const L = W.filter(w => (!p || w.p === p) && (!t || w.th.includes(t)) && (!q || norm([w.t, w.a, w.cons, w.d, w.tech].join(" ")).includes(q)));
  $("works").innerHTML = L.map(w => { const x = imgOf(w); return `<button class="card w ${lvl(w.id) >= 3 ? "ok" : ""}" data-w="${w.id}"><div class="th">${x ? `<img src="${imgUrl(x.f)}" alt="" loading="lazy" onerror="this.remove()">` : "Pas d'image hors ligne"}</div><div class="tx"><span class="tiny mute">${w.n}</span><span class="n">${esc(w.t)}</span><span class="tiny mute">${esc(w.a || w.d)}</span>${lv(w.id)}</div></button>`; }).join("") || `<p class="mute">Aucune œuvre ne correspond.</p>`;
  const m = W.filter(w => lvl(w.id) >= 3).length; $("mastery").textContent = `${m} œuvre${m > 1 ? "s" : ""} sur 33 bien sue${m > 1 ? "s" : ""}. Touche une œuvre pour ouvrir sa fiche.`;
}
["q", "fper", "fth"].forEach(i => $(i).addEventListener("input", renderWorks));
const refOf = w => `${w.a ? esc(w.a) + ", " : ""}<u>${esc(w.t)}</u>, ${esc(w.d)}, ${esc(w.cons)}.`;
/* Description modèle d'une œuvre, si elle est écrite */
const dcopyOf = id => id === "w25" && typeof COPY_DESC !== "undefined" ? {k: "Décrire une peinture à deux figures", c: COPY_DESC} : typeof DCOPY !== "undefined" ? DCOPY[id] : null;
function openWork(id) {
  const w = W.find(x => x.id === id); if (!w) return; const x = imgOf(w);
  const b = openSheet(w.n + " / 33", renderWorks);
  b.innerHTML = `${x ? imgTag(x, "pic", w.t) + credit(x) : `<p class="small mute">Œuvre récente protégée par le droit d'auteur : son image est réservée à l'espace privé. Ouvre l'onglet « Livre » avec le mot de passe pour la voir ici. <a href="${searchLink(w)}" target="_blank" rel="noopener">Voir des photos (avec réseau)</a></p>`}
  <p class="tiny mute" style="margin:0">${esc(w.p)}</p><h2>${esc(w.t)}</h2><p><strong>${esc(w.a || "Anonyme")}</strong> · ${esc(w.d)}</p>
  <p class="small"><strong>Technique :</strong> ${esc(w.tech)}${DIM[w.id] ? `<br><strong>Dimensions :</strong> ${esc(DIM[w.id])}` : ""}<br><strong>Conservation :</strong> ${esc(w.cons)}</p>
  <p>${esc(w.ctx)}</p><h3>À retenir pour la composition</h3><ul>${w.pts.map(p => `<li>${esc(p)}</li>`).join("")}</ul>
  <p>${w.th.map(t => `<span class="pill">${esc(t)}</span>`).join("")}</p>
  <div class="ref"><strong>Référence à citer :</strong> ${refOf(w)}</div>
  <h3 style="margin-top:20px">Vidéos</h3>${vFor(w.id).map(v => vItem(v, true)).join("") || `<p class="small mute">Pas de vidéo fiable trouvée pour cette œuvre. Si tu en repères une, ajoute-la dans l'onglet Vidéos.</p>`}
  <label class="f" for="w-note">Ce que je retiens</label><textarea id="w-note" placeholder="Trois idées à garder pour la composition…" style="min-height:110px"></textarea>
  ${dcopyOf(w.id) ? `<details class="card" id="w-desc" style="margin-top:14px"><summary><strong>Voir une très bonne copie</strong></summary><p class="small mute" style="margin-top:10px">Décris d'abord l'œuvre toi-même, puis compare.</p><div id="w-copy"></div></details>` : ""}
  <p class="small mute" style="margin-top:12px">Niveau de mémorisation : ${lv(w.id)}</p>
  <div class="stack"><button class="b" id="w-claude">Préparer pour Claude : approfondir cette œuvre</button><button class="p" id="w-close">Fermer</button></div>`;
  b.querySelector("#w-close").onclick = () => closeSheet();
  const nt = b.querySelector("#w-note"); nt.value = S.notes[w.id] || ""; nt.oninput = () => { S.notes[w.id] = nt.value; save(); };
  const dm = dcopyOf(w.id); if (dm) drawCopy(b.querySelector("#w-copy"), dm.c, `<p class="small"><strong>${esc(dm.k)}</strong></p><p class="tiny mute">Écrite par Claude d'après ${dm.x ? "la photo ci-dessous, plus complète que celle de la fiche" : x && !(dm.v && x.cmp) ? "la photo de la fiche" : "la photo de l'espace privé (onglet « Livre », avec le mot de passe)"} : ce n'est pas une vraie copie notée. Environ trois pages manuscrites, à écrire en 40 minutes.</p>${dm.v && x && x.cmp ? `<p class="small"><strong>Attention : cette description suit la photo de l'œuvre exacte, réservée à l'espace privé.</strong> La photo affichée plus haut montre un objet comparable, au décor différent.</p>` : !dm.x && x && x.cmp ? `<p class="small"><strong>Attention : c'est l'objet comparable de la photo qui est décrit, pas l'œuvre exacte de la liste.</strong> Retiens la méthode, pas les détails.</p>` : ""}` + (dm.x ? imgTag(dm.x, "pic", w.t) + credit(dm.x) : ""));
  b.querySelector("#w-claude").onclick = () => sendToClaude(`Tu es professeur d'histoire de l'art et me prépares au concours d'entrée de l'École du Louvre (session 2027). Présente-moi en français, en 300 mots environ, l'œuvre suivante, qui est sur la liste officielle : ${w.a ? w.a + ", " : ""}${w.t}, ${w.d}, ${w.tech}, ${w.cons}.\nDonne : 1) une description précise de ce qu'on voit ; 2) le contexte de création (commanditaire, fonction) ; 3) trois idées d'arguments de composition qu'elle permet de soutenir ; 4) cinq questions pour vérifier que je la connais, avec les réponses à la fin. Si tu n'es pas sûr d'un fait, dis-le.`);
}
$("works").addEventListener("click", e => { const b = e.target.closest("[data-w]"); if (b) openWork(b.dataset.w); });
function oMode(m) { ["list", "cards", "reco"].forEach(k => { $("m-" + k).classList.toggle("on", k === m); $("o-" + k).classList.toggle("hide", k !== m); }); if (m === "list") renderWorks(); if (m === "cards") drawCardsIntro(); if (m === "reco") drawRecoIntro(); }
["list", "cards", "reco"].forEach(k => $("m-" + k).onclick = () => oMode(k));
function drawCardsIntro() {
  const d = dueCards(10);
  $("o-cards").innerHTML = `<div class="card soft"><h3>Cartes mémoire</h3><p>${d.due ? `<strong>${plural(d.due, "carte")}</strong> à revoir aujourd'hui.` : "Tout est à jour : révision libre des cartes les plus fragiles."}</p><p class="small mute">Les cartes que tu connais reviennent de plus en plus tard (1, 2, 4, 8 puis 16 jours) : tu travailles surtout ce que tu ne sais pas encore.</p><div class="stack"><button class="p big" id="c-go">Réviser 10 cartes</button><button id="c-go-img">Réviser 10 cartes par l'image</button></div></div>`;
  const go = img => runSeq("Cartes mémoire", dueCards(10).list.map(w => cardItem(w, img)), (box, ok, n) => { box.innerHTML = `<div class="card soft" style="text-align:center;padding:24px"><h2>${ok}/${n} sues</h2><p class="mute">Les autres reviendront dès demain.</p><button class="p big" id="fin">Terminer</button></div>`; box.querySelector("#fin").onclick = () => closeSheet(); });
  $("c-go").onclick = () => { go(false); sheetClose = drawCardsIntro; }; $("c-go-img").onclick = () => { go(true); sheetClose = drawCardsIntro; };
}
function drawRecoIntro() {
  const n = W.filter(w => imgOf(w)).length;
  $("o-reco").innerHTML = `<div class="card soft"><h3>Reconnaître les œuvres</h3><p>Une image, quatre titres : retrouve la bonne œuvre. Le jour J, tu dois citer les œuvres précisément et les décrire de mémoire : il faut les avoir en tête.</p><p class="small mute">${n} œuvres ont une image ; pour les autres, travaille avec les fiches.</p><button class="p big" id="r-go">Lancer 10 images</button></div>`;
  $("r-go").onclick = () => { runSeq("Reconnaître", shuffle(W.filter(w => imgOf(w))).slice(0, 10).map(recoItem), (box, ok, n) => { box.innerHTML = `<div class="card soft" style="text-align:center;padding:24px"><h2>${ok}/${n}</h2><p class="mute">${ok >= 8 ? "Excellent œil !" : "Revois les fiches des œuvres manquées."}</p><button class="p big" id="fin">Terminer</button></div>`; box.querySelector("#fin").onclick = () => closeSheet(); }); };
}

/* ---------- REPÈRES ---------- */
let sel = new Set(Object.keys(CATS));
$("cats").innerHTML = Object.entries(CATS).map(([k, c]) => `<label><input type="checkbox" value="${k}" checked><span>${c.n}</span></label>`).join("");
$("cats").addEventListener("change", e => { e.target.checked ? sel.add(e.target.value) : sel.delete(e.target.value); });
function drawQIntro() { $("qzone").innerHTML = `<h3>Série de 10 questions</h3><p class="small mute">Les questions changent à chaque série. Choisis les thèmes plus bas si tu veux cibler.</p><button class="p big" id="qstart">Lancer 10 questions</button>`; $("qstart").onclick = startQuiz; }
function startQuiz(only) {
  const ks = Array.isArray(only) ? only : [...sel], bad = new Set();
  if (!ks.length) { toast("Coche au moins une série."); return; }
  runSeq("Repères", Array.from({length: 10}, () => { const k = R(ks); return quizItem({k, ...CATS[k].g()}, good => { if (!good) bad.add(k); }); }), (box, ok) => {
    S.log.push({type: "quiz", date: Date.now(), score: ok}); save(); renderScore();
    box.innerHTML = `<div class="card soft" style="text-align:center;padding:24px"><h2>${ok}/10</h2><p>${ok >= 8 ? "Très bien, tu tiens tes repères." : ok >= 5 ? "Correct : revois la frise et les sites manqués." : "À retravailler : relis la frise et refais une série demain."}</p><div class="stack"><button class="p big" id="again">Nouvelle série</button><button id="fin">Terminer</button></div></div>${capHint(bad)}`;
    box.querySelector("#again").onclick = () => startQuiz(only); box.querySelector("#fin").onclick = () => closeSheet();
  });
}
function renderScore() { $("qscore").innerHTML = Object.entries(CATS).map(([k, c]) => { const s = S.quiz[k]; const p = s && s.n ? Math.round(s.ok / s.n * 100) : 0; return `<div class="r"><span>${c.n}</span><div class="t"><i style="width:${p}%"></i></div><span class="tiny mute">${s && s.n ? p + " %" : "–"}</span></div>`; }).join(""); }
$("tl").innerHTML = EV.map(e => `<div class="e"><b>${yr(e[1])}</b><span>${esc(e[0])}</span></div>`).join("");

/* ---------- CHRONOMÈTRES ---------- */
const IV = {};
function timer(el, key, min) {
  const box = $(el);
  box.innerHTML = `<span class="clk" id="${key}-c"></span><button id="${key}-go" class="p">Démarrer</button><button id="${key}-rs">Remettre à zéro</button>`;
  const T = () => S.timers[key] || (S.timers[key] = {left: min * 60000, end: 0});
  const tick = () => { const t = T(); const left = t.end ? Math.max(0, t.end - Date.now()) : t.left; const m = Math.floor(left / 60000), s = Math.floor(left % 60000 / 1000);
    $(key + "-c").textContent = `${m}:${String(s).padStart(2, "0")}`; $(key + "-go").textContent = t.end ? "Pause" : left < min * 60000 ? "Reprendre" : "Démarrer";
    if (t.end && left === 0) { t.left = 0; t.end = 0; save(); $(key + "-c").textContent = "Terminé"; if (navigator.vibrate) navigator.vibrate([300, 150, 300]); toast("Temps écoulé !"); } };
  $(key + "-go").onclick = () => { const t = T(); if (t.end) { t.left = Math.max(0, t.end - Date.now()); t.end = 0; } else if (t.left > 0) t.end = Date.now() + t.left; save(); tick(); };
  $(key + "-rs").onclick = () => { S.timers[key] = {left: min * 60000, end: 0}; save(); tick(); };
  clearInterval(IV[key]); IV[key] = setInterval(tick, 1000); tick();
}

/* ---------- GRILLES D'AUTOCORRECTION ---------- */
function gridHtml(G, store, pre) {
  const tot = G.reduce((a, g) => a + g[2], 0);
  return `<div class="grid2">${G.map((g, i) => `<div class="r"><div><strong>${esc(g[0])}</strong><br><span class="tiny mute">${esc(g[1])}</span></div><select data-g="${pre}" data-i="${i}" aria-label="${esc(g[0])}"><option value="">–</option>${Array.from({length: g[2] + 1}, (_, v) => `<option ${store[i] === v ? "selected" : ""}>${v}</option>`).join("")}</select></div>`).join("")}
  <div class="r"><div><strong>Plus de 20 fautes d'orthographe ?</strong><br><span class="tiny mute">Malus de 5 points</span></div><select data-g="${pre}" data-i="f"><option value="0" ${store.f ? "" : "selected"}>Non</option><option value="1" ${store.f ? "selected" : ""}>Oui</option></select></div></div>
  <p style="margin:10px 0 0">Ta note estimée : <span class="total" id="${pre}-tot">${gridTotal(G, store)}</span> / ${tot}</p>`;
}
function gridTotal(G, st) { let n = 0, any = false; G.forEach((g, i) => { if (typeof st[i] === "number") { n += st[i]; any = true; } }); if (!any) return "–"; return Math.max(0, n - (st.f ? 5 : 0)); }
document.addEventListener("change", e => { const g = e.target.dataset && e.target.dataset.g; if (!g) return; const [store, G] = g === "d" ? [S.desc.grid, GRID_DESC] : g === "c" ? [S.comp.grid, GRID_COMP] : g === "bd" ? [S.mock.g2, GRID_DESC] : [S.mock.g3, GRID_COMP]; const i = e.target.dataset.i; if (i === "f") store.f = e.target.value === "1"; else store[i] = e.target.value === "" ? undefined : +e.target.value; save(); $(g + "-tot").textContent = gridTotal(G, store); });

/* ---------- ENVOYER À CLAUDE (texte prêt à coller) ---------- */
async function sendToClaude(text, file) {
  const files = (Array.isArray(file) ? file : file ? [file] : []).map((f, i) => f instanceof File ? f : new File([f], `oeuvre-${i + 1}.jpg`, {type: f.type || "image/jpeg"}));
  const paper = files.some(f => /-page-/.test(f.name));
  const canFiles = files.length && navigator.canShare && navigator.canShare({files});
  let copied = false;
  try { await navigator.clipboard.writeText(text); copied = true; } catch (e) {}
  const b = openSheet("Préparer pour Claude");
  b.innerHTML = `<div class="card soft"><p><strong>${copied ? "Le texte est copié." : "Copie le texte ci-dessous."}</strong></p>${canFiles ? `<ol class="small" style="padding-left:18px"><li>Appuie sur « Envoyer à Claude », puis choisis Claude dans la liste.</li><li>${paper ? "Les photos de ta copie partent avec la consigne" : "La photo part avec la consigne"}. Si la consigne n'apparaît pas dans la zone de message, appuie longuement et choisis « Coller » : elle est déjà copiée.</li><li>Envoie : la correction arrive en une ou deux minutes.</li></ol>${files.length > 8 ? `<p class="small mute">Beaucoup de photos : si Claude en refuse, envoie la consigne avec les premières pages, puis les autres dans un second message.</p>` : ""}` : `<ol class="small" style="padding-left:18px"><li>Ouvre l'application Claude (version gratuite suffisante).</li><li>Appuie longuement dans la zone de message, puis « Coller ».</li>${files.length ? `<li>${paper ? "Enregistre les photos avec le bouton ci-dessous, puis ajoute-les dans l'ordre avec le bouton +" : "Ajoute la photo de l'œuvre avec le bouton +"}.</li>` : ""}<li>Envoie : la correction arrive en une minute.</li></ol>`}<p class="small mute">Pas de réseau en ce moment ? Garde ta copie enregistrée dans le carnet, et recommence quand tu auras du réseau.</p></div>
  <div class="stack">${navigator.share ? `<button class="p big" id="sh-share">${files.length ? "Envoyer à Claude" : "Partager vers Claude"}</button>` : ""}${files.length ? `<button id="sh-dl">Enregistrer ${files.length > 1 ? "les photos" : "la photo"} dans le téléphone</button>` : ""}<button id="sh-copy">Copier à nouveau</button></div>
  <label class="f">Le texte préparé</label><textarea readonly style="min-height:220px;font-size:14px">${esc(text)}</textarea>`;
  const dl = b.querySelector("#sh-dl");
  if (dl) dl.onclick = () => { files.forEach((f, i) => setTimeout(() => { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); }, i * 400)); toast("Photos enregistrées dans tes téléchargements."); };
  const sh = b.querySelector("#sh-share");
  if (sh) sh.onclick = async () => { const data = {text}; if (canFiles) data.files = files; try { await navigator.share(data); } catch (e) {} };
  b.querySelector("#sh-copy").onclick = async () => { try { await navigator.clipboard.writeText(text); toast("Copié !"); } catch (e) { b.querySelector("textarea").select(); document.execCommand("copy"); toast("Copié !"); } };
}
const HAND = (n, pic) => `Ma copie est manuscrite : je joins ${n > 1 ? "les " + n + " photos de mes pages, dans l'ordre" : "la photo de ma page"}${pic ? " ; la toute première image est l'œuvre décrite, les suivantes sont ma copie" : ""}. Lis-la attentivement. Si un mot ou un passage est illisible, signale-le entre crochets au lieu de deviner, et ne le compte pas comme une faute. Dis-moi aussi en une ligne si mon écriture est facile à lire et si ma présentation est soignée (marges, paragraphes, titres soulignés) : le jury corrige des copies manuscrites.`;
const descPrompt = (txt, ref, hand) => `Tu es correcteur du concours d'entrée de l'École du Louvre, exercice 2 : description d'une œuvre d'art reproduite en couleurs (40 minutes, noté sur 20). Critères officiels : acuité du regard, précision du vocabulaire, structure de la description, qualité de l'expression écrite. Le candidat ne doit pas interpréter, analyser le style ni replacer l'œuvre dans son contexte. Malus de 5 points au-delà de 20 fautes d'orthographe.
${ref ? "L'œuvre décrite : " + ref + ". " + (hand && !hand.pic ? "Je n'ai pas pu joindre sa photo : appuie-toi sur ce que tu sais de cette œuvre pour repérer ce que j'ai oublié." : "Je joins sa photo si je peux : vérifie ce que j'ai vu ou oublié.") : "Je joins la photo de l'œuvre : vérifie ce que j'ai vu ou oublié."}
Réponds en français avec : 1) une note estimée sur 20 ; 2) trois points forts ; 3) les oublis ou erreurs d'observation ; 4) le vocabulaire imprécis à remplacer, avec le mot juste ; 5) les fautes d'orthographe (nombre approximatif et exemples corrigés) ; 6) un conseil prioritaire pour la prochaine fois. Sois exigeant et bienveillant.

${hand ? HAND(hand.n, hand.pic) : `Ma copie :
"""${txt}"""`}`;
const compPrompt = (s, ws, ana, prob, plan, txt, hand) => `Tu es correcteur du concours d'entrée de l'École du Louvre, exercice 3 : composition d'histoire de l'art (2 heures, notée sur 40). Attendus officiels : introduction (présentation du sujet, enjeux, annonce du plan), plusieurs parties articulées, exemples référencés (titre souligné, date, lieu de conservation), au moins quatre œuvres de la liste au programme 2027 citées et analysées, conclusion, correction de la langue. Le jury 2025 a regretté les plans binaires oui/non et les réflexions superficielles sur les termes du sujet, et préfère des exemples peu nombreux mais développés à une énumération.

Sujet : « ${s} »
Œuvres de la liste que j'ai choisies : ${ws.length ? ws.join(" ; ") : "aucune"}
${hand ? HAND(hand.n, false) + " Elle peut contenir mon brouillon (analyse des termes, plan) : distingue-le de la copie rédigée." : `Analyse des termes : """${ana}"""
Problématique : """${prob}"""
Plan : """${plan}"""
Rédaction : """${txt}"""`}

Réponds en français : 1) appréciation générale et note estimée sur 40 si la copie est complète, sinon évaluation de ce qui est fourni ; 2) qualité de l'analyse des termes et de la problématique ; 3) solidité du plan et progression ; 4) pertinence de chaque œuvre choisie et une ou deux œuvres de la liste qui auraient mieux servi ; 5) langue et fautes relevées ; 6) une proposition de plan amélioré en trois parties. Sois exigeant et bienveillant.`;

/* ---------- COPIE SUR PAPIER ---------- */
const isPaper = k => (k === "mock" ? S.mock && S.mock.paper : S[k] && S[k].mode === "papier");
async function workBlob(p) {
  if (!p) return null;
  const ok = async u => { try { const r = await fetch(u); if (r.ok) { const b = await r.blob(); if (b.size && /^image\//.test(b.type)) return new File([b], "oeuvre.jpg", {type: b.type}); } } catch (e) {} return null; };
  if (/^(img\/|data:)/.test(p.f)) return ok(p.f);
  try { const j = await (await fetch("https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url&iiurlwidth=1200&titles=" + encodeURIComponent("File:" + p.f))).json(); const ii = Object.values(j.query.pages)[0].imageinfo[0]; return await ok(ii.thumburl || ii.url); } catch (e) { return null; }
}
async function needPages(id) { const p = await COPIE.get(id); if (!p.length) toast("Photographie d'abord ta copie (au moins une page)."); return p; }
function modeSeg(seg, k, apply) { seg.querySelectorAll("button").forEach(b => b.onclick = () => { S[k].mode = b.dataset.m; save(); apply(); }); }

/* ---------- DESCRIPTION ---------- */
$("voc").innerHTML = VOC.slice(19).concat(VOC2).map(v => `<p><strong>${esc(v[0])}</strong> : ${esc(v[1])}</p>`).join("");
$("m-intro").textContent = MODEL_INTRO;
/* Copies modèles : le texte, avec les annotations affichables ou non */
function drawCopy(id, copy, head) {
  const txt = s => esc(s).replace(/_([^_]+)_/g, "<u>$1</u>");
  const box = typeof id === "string" ? $(id) : id;
  box.innerHTML = `${head}<label class="small" style="display:flex;gap:8px;align-items:center;margin:12px 0"><input type="checkbox" checked style="width:auto;flex:none;margin:0"> Afficher les annotations</label><div class="copy">${copy.map(([p, n]) => `<p>${txt(p)}</p><p class="note">${txt(n)}</p>`).join("")}</div>`;
  box.querySelector("input").onchange = e => box.querySelector(".copy").classList.toggle("bare", !e.target.checked);
}
const COPY_TIP = "Copie écrite par Claude pour t'entraîner, à partir de la méthode et des attentes du jury : ce n'est pas une vraie copie notée. Fais d'abord l'exercice toi-même, puis compare. Ne l'apprends pas par cœur : observe comment elle est construite.";
if (typeof COPY_DESC !== "undefined") drawCopy("m-desc", COPY_DESC, `<p class="small mute">${COPY_TIP}</p>` + imgTag(IMG.w25, "pic", "Paul Cézanne, Les Joueurs de cartes") + `<p class="small">Paul Cézanne, <u>Les Joueurs de cartes</u>, 1893-1896, Paris, musée d'Orsay</p>` + credit(IMG.w25));
const COMPS = [...(typeof COPY_COMP !== "undefined" ? [{s: "Faut-il conserver les œuvres dans leur contexte d'origine ?", o: "Sujet d'entraînement", k: "Plan qui déplace la question en troisième partie", c: COPY_COMP}] : []), ...(typeof CCOMP !== "undefined" ? CCOMP : [])];
const drawComp = i => { const m = COMPS[i]; drawCopy("m-comp", m.c, `<div class="sujet">« ${esc(m.s)} »</div><p class="small"><strong>${esc(m.o)}.</strong> ${esc(m.k)}.</p><p class="small mute">${COPY_TIP}</p>`); };
if (COMPS.length) {
  if ($("m-pick")) { $("m-pick").innerHTML = `<label class="small">Choisis un sujet<select>${COMPS.map((m, i) => `<option value="${i}">${esc(m.s)}</option>`).join("")}</select></label>`; $("m-pick").querySelector("select").onchange = e => drawComp(+e.target.value); }
  drawComp(0);
}
let picBlob = null;
const POOL = () => [...DPOOL.map(d => ({...d, src: "pool"})), ...W.filter(w => imgOf(w) && !imgOf(w).cmp).map(w => ({...imgOf(w), t: `${w.a ? w.a + ", " : ""}${w.t}, ${w.d}, ${w.cons}`, src: "liste"}))];
function drawPick() {
  const p = S.desc.pick, box = $("d-pic");
  if (picBlob) { box.innerHTML = `<img class="pic" src="${URL.createObjectURL(picBlob)}" alt="Œuvre à décrire">`; return; }
  if (!p) { box.innerHTML = `<p class="small mute" style="margin:0">Tire une œuvre au hasard (le jour J, tu ne sauras pas laquelle tombera), ou prends en photo une reproduction.</p>`; return; }
  box.innerHTML = imgTag(p, "pic", "Œuvre à décrire") + `<details style="margin-top:8px"><summary class="small">Voir de quelle œuvre il s'agit (après avoir écrit)</summary><p class="small" style="margin:6px 0 0">${esc(p.t)}</p>${credit(p)}</details>`;
}
$("d-draw").onclick = () => { picBlob = null; const L = POOL(); let p = R(L); if (S.desc.pick && L.length > 1) while (p.f === S.desc.pick.f) p = R(L); S.desc.pick = p; save(); drawPick(); };
$("d-file").addEventListener("change", e => { const f = e.target.files && e.target.files[0]; if (!f) return; picBlob = f; S.desc.pick = null; save(); drawPick(); });
$("d-text").value = S.desc.text || "";
const dc = () => { const n = words($("d-text").value); $("d-count").textContent = plural(n, "mot") + (n ? " · vise 400 à 700 mots en 40 minutes" : ""); };
$("d-text").addEventListener("input", () => { S.desc.text = $("d-text").value; dc(); save(); });
$("d-grid").innerHTML = gridHtml(GRID_DESC, S.desc.grid, "d");
function dMode() { const pp = isPaper("desc"); $("d-mode").querySelectorAll("button").forEach(b => b.classList.toggle("on", (b.dataset.m === "papier") === pp)); $("d-app").classList.toggle("hide", pp); $("d-pap").classList.toggle("hide", !pp); if (pp && !$("d-pap").firstChild) COPIE.widget($("d-pap"), "cur-desc"); }
modeSeg($("d-mode"), "desc", dMode); dMode();
$("d-claude").onclick = async () => {
  const ref = S.desc.pick ? S.desc.pick.t : "";
  if (isPaper("desc")) { const p = await needPages("cur-desc"); if (!p.length) return; const w = picBlob || await workBlob(S.desc.pick); sendToClaude(descPrompt("", ref, {n: p.length, pic: !!w}), [...(w ? [w] : []), ...COPIE.asFiles(p, "description")]); return; }
  const t = $("d-text").value.trim(); if (words(t) < 40) { toast("Écris au moins quelques paragraphes d'abord."); return; } sendToClaude(descPrompt(t, ref), picBlob); };
$("d-save").onclick = async () => {
  const oeuvre = S.desc.pick ? S.desc.pick.t : "Photo personnelle", note = gridTotal(GRID_DESC, S.desc.grid);
  if (isPaper("desc")) { const p = await needPages("cur-desc"); if (!p.length) return; const date = Date.now(), pid = "log-" + date; await COPIE.move("cur-desc", pid); S.log.push({type: "desc", date, paper: 1, pid, pages: p.length, oeuvre, note, ref: S.desc.pick ? S.desc.pick.t : ""}); save(); COPIE.widget($("d-pap"), "cur-desc"); renderCarnet(); toast("Copie enregistrée dans ton carnet, avec ses photos."); return; }
  const t = $("d-text").value.trim(); if (!t) { toast("Rien à enregistrer pour l'instant."); return; } S.log.push({type: "desc", date: Date.now(), words: words(t), text: t.slice(0, 6000), oeuvre, note}); save(); renderCarnet(); toast("Enregistrée dans ton carnet."); };
$("d-new").onclick = async () => { const n = (await COPIE.get("cur-desc")).length; if (($("d-text").value.trim() || n) && !confirm("Effacer la description en cours ? Pense à l'enregistrer dans le carnet d'abord.")) return; const mode = S.desc.mode; S.desc = {text: "", pick: null, grid: {}, mode}; picBlob = null; await COPIE.del("cur-desc"); COPIE.widget($("d-pap"), "cur-desc"); $("d-text").value = ""; S.timers.desc = {left: 2400000, end: 0}; save(); dc(); drawPick(); $("d-grid").innerHTML = gridHtml(GRID_DESC, S.desc.grid, "d"); timer("t-desc", "desc", 40); };

/* ---------- COMPOSITION ---------- */
const C = () => S.comp;
function drawSujet() {
  const s = SUJ[C().sujet % SUJ.length];
  $("sujet").textContent = "« " + s[0] + " »"; $("sjlab").textContent = s[1] === "Entraînement" ? "Sujet d'entraînement" : s[1];
  $("c-works").innerHTML = W.map(w => { const sug = w.th.some(t => s[2].includes(t)); return `<label class="${sug ? "sug" : ""}"><input type="checkbox" value="${w.id}" ${C().works.includes(w.id) ? "checked" : ""}><span>${w.n}. ${esc(w.t)}</span></label>`; }).join(""); cn();
}
const cn = () => { const n = C().works.length; $("c-n").textContent = `(${n} cochée${n > 1 ? "s" : ""}${n < 4 ? ", il en faut au moins 4" : ""})`; $("c-count").textContent = plural(words($("c-txt").value), "mot"); };
const CF = [["c-ana", "ana"], ["c-prob", "prob"], ["c-plan", "plan"], ["c-txt", "txt"]];
CF.forEach(([i, k]) => { $(i).value = C()[k] || ""; $(i).addEventListener("input", () => { C()[k] = $(i).value; cn(); save(); }); });
$("c-works").addEventListener("change", e => { const v = e.target.value; C().works = e.target.checked ? [...new Set([...C().works, v])] : C().works.filter(x => x !== v); cn(); save(); });
$("sjnew").onclick = () => { C().sujet = (C().sujet + 1 + Math.floor(Math.random() * (SUJ.length - 1))) % SUJ.length; save(); drawSujet(); };
const worksRef = ids => ids.map(id => W.find(w => w.id === id)).filter(Boolean).map(w => `${w.a ? w.a + ", " : ""}${w.t}, ${w.d}, ${w.cons}`);
$("c-grid").innerHTML = gridHtml(GRID_COMP, S.comp.grid, "c");
function cMode() { const pp = isPaper("comp"); $("c-mode").querySelectorAll("button").forEach(b => b.classList.toggle("on", (b.dataset.m === "papier") === pp)); ["c-app", "c-app2"].forEach(i => $(i).classList.toggle("hide", pp)); $("c-pap").classList.toggle("hide", !pp); if (pp && !$("c-pap").firstChild) COPIE.widget($("c-pap"), "cur-comp"); }
modeSeg($("c-mode"), "comp", cMode); cMode();
$("c-claude").onclick = async () => { const c = C(); if (isPaper("comp")) { const p = await needPages("cur-comp"); if (!p.length) return; sendToClaude(compPrompt(SUJ[c.sujet % SUJ.length][0], worksRef(c.works), "", "", "", "", {n: p.length}), COPIE.asFiles(p, "composition")); return; } if (!(c.prob + c.plan + c.txt).trim()) { toast("Rédige au moins une problématique et un plan."); return; } sendToClaude(compPrompt(SUJ[c.sujet % SUJ.length][0], worksRef(c.works), c.ana, c.prob, c.plan, c.txt)); };
$("c-save").onclick = async () => { const c = C(); if (isPaper("comp")) { const p = await needPages("cur-comp"); if (!p.length) return; const date = Date.now(), pid = "log-" + date; await COPIE.move("cur-comp", pid); S.log.push({type: "comp", date, paper: 1, pid, pages: p.length, sujet: SUJ[c.sujet % SUJ.length][0], n: c.works.length, works: c.works.slice(), note: gridTotal(GRID_COMP, c.grid)}); save(); COPIE.widget($("c-pap"), "cur-comp"); renderCarnet(); toast("Copie enregistrée dans ton carnet, avec ses photos."); return; } if (!(c.prob + c.plan + c.txt).trim()) { toast("Rien à enregistrer pour l'instant."); return; } S.log.push({type: "comp", date: Date.now(), sujet: SUJ[c.sujet % SUJ.length][0], n: c.works.length, prob: c.prob.slice(0, 1000), plan: c.plan.slice(0, 3000), text: c.txt.slice(0, 8000), note: gridTotal(GRID_COMP, c.grid)}); save(); renderCarnet(); toast("Enregistrée dans ton carnet."); };
$("c-new").onclick = async () => { const n = (await COPIE.get("cur-comp")).length; if (((C().prob + C().plan + C().txt).trim() || n) && !confirm("Effacer la copie en cours ? Pense à l'enregistrer dans le carnet d'abord.")) return; Object.assign(S.comp, {ana: "", prob: "", plan: "", txt: "", works: [], grid: {}}); await COPIE.del("cur-comp"); COPIE.widget($("c-pap"), "cur-comp"); CF.forEach(([i]) => $(i).value = ""); S.timers.comp = {left: 7200000, end: 0}; save(); drawSujet(); $("c-grid").innerHTML = gridHtml(GRID_COMP, S.comp.grid, "c"); timer("t-comp", "comp", 120); };

/* ---------- CONCOURS BLANC (3 h) ---------- */
function newMock() {
  const ks = Object.keys(CATS);
  const qs = Array.from({length: 20}, () => { const k = R(ks); const q = CATS[k].g(); return {k, ...q}; });
  const L = POOL(); const pic = R(L);
  return {start: 0, tab: 1, qs, ans: {}, pic, t2: "", sj: Math.floor(Math.random() * SUJ.length), ana: "", prob: "", plan: "", t3: "", works: [], g2: {}, g3: {}, done: false};
}
function renderBlanc() {
  const m = S.mock; const box = $("x-blanc");
  if (!m) { box.innerHTML = `<div class="card soft"><h3>Concours blanc</h3><p>Les trois exercices en 3 heures, comme le samedi 17 avril : 20 questions de repères, une description, une composition. Fais-le d'une traite, téléphone en mode avion, idéalement un jour à 13 h.</p><button class="p big" id="b-new">Préparer un concours blanc</button></div>${mockHistory()}`; $("b-new").onclick = () => { S.mock = newMock(); save(); renderBlanc(); }; return; }
  if (!m.start) { box.innerHTML = `<div class="card soft"><h3>Prêt ?</h3><p>Le chronomètre de 3 heures démarrera dès que tu appuies. Tu pourras passer d'un exercice à l'autre comme le jour J.</p><p class="small mute">Conseil : environ 20 min pour les repères, 40 min pour la description, 2 h pour la composition.</p><div class="seg mode" id="b-mode"><button data-m="app" class="${m.paper ? "" : "on"}">J'écris dans l'appli</button><button data-m="papier" class="${m.paper ? "on" : ""}">J'écris sur papier</button></div><p class="tiny mute" style="margin:-6px 0 12px">${m.paper ? "Sur papier : les repères se font dans l'appli, la description et la composition sur copie double. À la fin, tu photographies tes pages." : "Tout se fait dans l'appli. Choisis « sur papier » pour t'entraîner à la main, comme le jour J."}</p><div class="stack"><button class="p big" id="b-start">Commencer (3 h)</button><button id="b-cancel">Annuler</button></div></div>`; $("b-mode").querySelectorAll("button").forEach(b => b.onclick = () => { m.paper = b.dataset.m === "papier"; save(); renderBlanc(); }); $("b-start").onclick = async () => { await COPIE.del("cur-mock-d"); await COPIE.del("cur-mock-c"); m.start = Date.now(); save(); renderBlanc(); }; $("b-cancel").onclick = () => { S.mock = null; save(); renderBlanc(); }; return; }
  const pap = !!m.paper;
  const left = Math.max(0, m.start + 3 * 3600000 - Date.now());
  const ex1 = m.qs.filter((q, i) => m.ans[i] === q.a).length;
  if (m.done) {
    const n2 = gridTotal(GRID_DESC, m.g2), n3 = gridTotal(GRID_COMP, m.g3);
    const tot = ex1 + (typeof n2 === "number" ? n2 : 0) + (typeof n3 === "number" ? n3 : 0);
    box.innerHTML = `<div class="card soft"><h3>Résultat</h3><p>Repères : <strong>${ex1}/20</strong> (corrigé automatiquement)</p><p class="small mute">Corrige maintenant la description et la composition avec les grilles, puis fais-les relire par Claude.</p></div>
    ${pap ? `<div class="card"><h3>Ta copie de description</h3><p class="small mute">Photographie tes pages si ce n'est pas déjà fait.</p><div id="bp-d"></div></div><div class="card"><h3>Ta copie de composition</h3><div id="bp-c"></div></div>` : ""}<div class="card"><h3>Description</h3><div id="bd-grid">${gridHtml(GRID_DESC, m.g2, "bd")}</div><button class="b wide" id="b-c2" style="margin-top:10px">Préparer pour Claude</button></div>
    <div class="card"><h3>Composition</h3><div>${gridHtml(GRID_COMP, m.g3, "bc")}</div><button class="b wide" id="b-c3" style="margin-top:10px">Préparer pour Claude</button></div>
    <div class="card soft"><p>Note estimée : <span class="total">${tot}</span> / 80</p><div class="stack"><button class="p big" id="b-save">Enregistrer et terminer</button></div></div>`;
    if (pap) { COPIE.widget($("bp-d"), "cur-mock-d"); COPIE.widget($("bp-c"), "cur-mock-c"); }
    $("b-c2").onclick = async () => { if (pap) { const p = await needPages("cur-mock-d"); if (!p.length) return; const w = await workBlob(m.pic); sendToClaude(descPrompt("", m.pic.t, {n: p.length, pic: !!w}), [...(w ? [w] : []), ...COPIE.asFiles(p, "description")]); return; } sendToClaude(descPrompt(m.t2 || "(vide)", m.pic.t)); };
    $("b-c3").onclick = async () => { if (pap) { const p = await needPages("cur-mock-c"); if (!p.length) return; sendToClaude(compPrompt(SUJ[m.sj][0], worksRef(m.works), "", "", "", "", {n: p.length}), COPIE.asFiles(p, "composition")); return; } sendToClaude(compPrompt(SUJ[m.sj][0], worksRef(m.works), m.ana, m.prob, m.plan, m.t3)); };
    $("b-save").onclick = async () => { const a = gridTotal(GRID_DESC, m.g2), b = gridTotal(GRID_COMP, m.g3), date = Date.now(); const e = {type: "blanc", date, ex1, ex2: a, ex3: b, sujet: SUJ[m.sj][0], total: ex1 + (+a || 0) + (+b || 0), text: m.t3.slice(0, 8000)}; if (pap) { e.paper = 1; e.ref = m.pic.t; e.works = m.works.slice(); e.pid = "log-" + date; e.pages = (await COPIE.move("cur-mock-d", e.pid + "-d")) + (await COPIE.move("cur-mock-c", e.pid + "-c")); } S.log.push(e); S.mock = null; save(); renderBlanc(); renderCarnet(); toast("Concours blanc enregistré dans le carnet."); };
    document.querySelectorAll("#x-blanc select").forEach(s => s.addEventListener("change", () => setTimeout(renderBlanc, 0)));
    return;
  }
  const hh = Math.floor(left / 3600000), mm = Math.floor(left % 3600000 / 60000);
  box.innerHTML = `<div class="card soft"><div class="row" style="justify-content:space-between"><span class="total" id="b-clk">${hh} h ${String(mm).padStart(2, "0")}</span><button class="p" id="b-end">J'ai fini</button></div><p class="tiny mute" style="margin:4px 0 0">Temps restant sur 3 heures</p></div>
  <div class="seg"><button data-t="1" class="${m.tab === 1 ? "on" : ""}">1 · Repères</button><button data-t="2" class="${m.tab === 2 ? "on" : ""}">2 · Description</button><button data-t="3" class="${m.tab === 3 ? "on" : ""}">3 · Composition</button></div><div id="b-body"></div>`;
  box.querySelectorAll("[data-t]").forEach(b => b.onclick = () => { m.tab = +b.dataset.t; save(); renderBlanc(); });
  $("b-end").onclick = () => { if (confirm("Terminer le concours blanc et passer à la correction ?")) { m.done = true; save(); renderBlanc(); } };
  const bb = $("b-body");
  if (m.tab === 1) {
    bb.innerHTML = m.qs.map((q, i) => `<div class="card"><p class="small mute" style="margin:0">${i + 1}/20 · ${CATS[q.k].n}</p><p style="font-weight:600;margin:4px 0 8px">${esc(q.q)}</p>${q.input ? `<input data-b="${i}" value="${esc(m.ans[i] || "")}" style="text-transform:uppercase" autocapitalize="characters">` : `<select data-b="${i}"><option value="">Choisir…</option>${q.o.map(o => `<option ${m.ans[i] === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`}</div>`).join("");
    bb.querySelectorAll("[data-b]").forEach(el => el.addEventListener("change", () => { m.ans[el.dataset.b] = el.tagName === "INPUT" ? el.value.trim().toUpperCase() : el.value; save(); }));
  } else if (pap) {
    const d = m.tab === 2;
    bb.innerHTML = `<div class="card">${d ? imgTag(m.pic, "pic", "Œuvre à décrire") + `<p class="tiny mute">Décris cette œuvre sur ta copie (environ 40 minutes).</p>` : `<div class="sujet">« ${esc(SUJ[m.sj][0])} »</div><p class="tiny mute">Rédige ta composition sur ta copie (environ 2 heures).</p><label class="f">Œuvres de la liste que tu utilises</label><div class="pick" id="b-works">${W.map(w => `<label><input type="checkbox" value="${w.id}" ${m.works.includes(w.id) ? "checked" : ""}><span>${w.n}. ${esc(w.t)}</span></label>`).join("")}</div>`}<h3 style="margin-top:14px">Photos de ta copie</h3><p class="tiny mute">Tu peux les prendre maintenant ou à la fin, après « J'ai fini ».</p><div id="bp"></div></div>`;
    COPIE.widget($("bp"), d ? "cur-mock-d" : "cur-mock-c");
    if (!d) $("b-works").addEventListener("change", e => { const v = e.target.value; m.works = e.target.checked ? [...new Set([...m.works, v])] : m.works.filter(x => x !== v); save(); });
  } else if (m.tab === 2) {
    bb.innerHTML = `<div class="card">${imgTag(m.pic, "pic", "Œuvre à décrire")}<p class="tiny mute">Décris cette œuvre (environ 40 minutes).</p><textarea id="b-t2" style="min-height:320px">${esc(m.t2)}</textarea><p class="small mute" id="b-w2"></p></div>`;
    const t = $("b-t2"), w = () => $("b-w2").textContent = plural(words(t.value), "mot"); w(); t.addEventListener("input", () => { m.t2 = t.value; w(); save(); });
  } else {
    const s = SUJ[m.sj];
    bb.innerHTML = `<div class="card"><div class="sujet">« ${esc(s[0])} »</div>
    <label class="f" for="b-ana">Analyse des termes</label><textarea id="b-ana" style="min-height:90px">${esc(m.ana)}</textarea>
    <label class="f" for="b-prob">Problématique</label><textarea id="b-prob" style="min-height:70px">${esc(m.prob)}</textarea>
    <label class="f" for="b-plan">Plan</label><textarea id="b-plan" style="min-height:140px">${esc(m.plan)}</textarea>
    <label class="f">Œuvres de la liste</label><div class="pick" id="b-works">${W.map(w => `<label><input type="checkbox" value="${w.id}" ${m.works.includes(w.id) ? "checked" : ""}><span>${w.n}. ${esc(w.t)}</span></label>`).join("")}</div>
    <label class="f" for="b-t3">Rédaction</label><textarea id="b-t3" style="min-height:360px">${esc(m.t3)}</textarea><p class="small mute" id="b-w3"></p></div>`;
    const w = () => $("b-w3").textContent = plural(words(m.t3), "mot"); w();
    [["b-ana", "ana"], ["b-prob", "prob"], ["b-plan", "plan"], ["b-t3", "t3"]].forEach(([i, k]) => $(i).addEventListener("input", () => { m[k] = $(i).value; if (k === "t3") w(); save(); }));
    $("b-works").addEventListener("change", e => { const v = e.target.value; m.works = e.target.checked ? [...new Set([...m.works, v])] : m.works.filter(x => x !== v); save(); });
  }
}
function mockHistory() { const L = S.log.filter(l => l.type === "blanc"); return L.length ? `<div class="card"><h3>Tes concours blancs</h3>${L.slice().reverse().map(l => `<p class="small">${new Date(l.date).toLocaleDateString("fr-FR", {day: "numeric", month: "short"})} · <strong>${l.total}/80</strong> (repères ${l.ex1}/20, description ${l.ex2}/20, composition ${l.ex3}/40)</p>`).join("")}</div>` : ""; }
setInterval(() => { const m = S.mock; if (m && m.start && !m.done && $("b-clk")) { const left = Math.max(0, m.start + 3 * 3600000 - Date.now()); $("b-clk").textContent = `${Math.floor(left / 3600000)} h ${String(Math.floor(left % 3600000 / 60000)).padStart(2, "0")}`; if (!left) { m.done = true; save(); renderBlanc(); toast("Les 3 heures sont écoulées : place à la correction."); } } }, 15000);

function eMode(k) { ["desc", "comp", "blanc"].forEach(x => { $("e-" + x).classList.toggle("on", x === k); $("x-" + x).classList.toggle("hide", x !== k); }); if (k === "blanc") renderBlanc(); }
["desc", "comp", "blanc"].forEach(k => $("e-" + k).onclick = () => eMode(k));

/* ---------- CARNET ---------- */
function renderCarnet() {
  const L = S.log.filter(l => ["desc", "comp", "blanc"].includes(l.type)).slice(-15).reverse();
  const label = {desc: "Description", comp: "Composition", blanc: "Concours blanc"};
  $("carnet").innerHTML = L.length ? L.map(l => `<div class="e"><strong>${label[l.type]}</strong> · <span class="tiny mute">${new Date(l.date).toLocaleDateString("fr-FR", {day: "numeric", month: "short"})}</span><br><span class="small">${l.type === "desc" ? esc(l.oeuvre || "") + " · " + (l.paper ? "copie papier" : l.words + " mots") : l.type === "comp" ? esc(l.sujet) + " · " + plural(l.n || 0, "œuvre") + (l.paper ? " · copie papier" : "") : esc(l.sujet) + " · " + l.total + "/80"}${l.note !== undefined && l.note !== "–" ? " · note estimée " + l.note : ""}</span>${l.paper ? `<br><button class="small" data-cp="${l.date}" style="min-height:38px;margin-top:6px">Voir ma copie (${plural(l.pages || 0, "page")})</button>` : l.text ? `<details><summary class="small">Relire</summary><div class="model small">${esc(l.text)}</div></details>` : ""}</div>`).join("") : `<p class="mute small">Tes descriptions, compositions et concours blancs enregistrés apparaîtront ici.</p>`;
}

$("carnet").addEventListener("click", async e => {
  const bt = e.target.closest("[data-cp]"); if (!bt) return;
  const l = S.log.find(x => String(x.date) === bt.dataset.cp); if (!l) return;
  const b = openSheet("Ma copie");
  const ids = l.type === "blanc" ? [["Description", l.pid + "-d"], ["Composition", l.pid + "-c"]] : [["", l.pid]];
  b.innerHTML = `<p class="small mute" style="margin-top:0">${esc(l.type === "desc" ? l.oeuvre : l.sujet)} · ${new Date(l.date).toLocaleDateString("fr-FR", {day: "numeric", month: "long"})}</p><div id="cp-g"></div><div class="stack" style="margin-top:12px" id="cp-a"></div>`;
  const n = await COPIE.gallery($("cp-g"), ids); if (!n) return;
  const acts = l.type === "blanc" ? [["Description", "d"], ["Composition", "c"]] : [[l.type === "desc" ? "Description" : "Composition", ""]];
  $("cp-a").innerHTML = acts.map(([t, s]) => `<button class="b" data-rs="${s}">Renvoyer ${acts.length > 1 ? "la " + t.toLowerCase() + " " : ""}à Claude</button>`).join("") + `<button data-del="1">Supprimer les photos de cette copie</button>`;
  $("cp-a").querySelectorAll("[data-rs]").forEach(x => x.onclick = async () => {
    const s = x.dataset.rs, desc = l.type === "desc" || s === "d", p = await COPIE.get(s ? l.pid + "-" + s : l.pid); if (!p.length) { toast("Pas de photo pour cette partie."); return; }
    if (desc) { const pick = l.ref ? POOL().find(q => q.t === l.ref) : null; const w = await workBlob(pick); sendToClaude(descPrompt("", l.ref || "", {n: p.length, pic: !!w}), [...(w ? [w] : []), ...COPIE.asFiles(p, "description")]); }
    else sendToClaude(compPrompt(l.sujet, worksRef(l.works || []), "", "", "", "", {n: p.length}), COPIE.asFiles(p, "composition"));
  });
  $("cp-a").querySelector("[data-del]").onclick = async () => { if (!confirm("Supprimer les photos de cette copie ? La ligne reste dans le carnet.")) return; for (const [, id] of ids) await COPIE.del(id); l.pages = 0; save(); renderCarnet(); closeSheet(); toast("Photos supprimées."); };
});

/* ---------- VIDÉOS ---------- */
const VLG = {fr: "Français", en: "Anglais", it: "Italien", es: "Espagnol", im: "Images"};
const VCOL = {[P1]: "#8b1e2d", [P2]: "#2b3f9c", [P3]: "#5f3b7d"};
const PLAY = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l14-8z" fill="currentColor"/></svg>`;
const PLAYBIG = `<svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="34" fill="#8b1e2d" stroke="#fff" stroke-width="3"/><path d="M29 21.5v29L53 36z" fill="#fff"/></svg>`;
const nb = s => esc(s).replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0"); /* espaces insécables */
const workOf = id => W.find(w => w.id === id);
const vMin = d => { const h = /^(\d+) h (\d+)/.exec(d); if (h) return h[1] * 60 + +h[2]; const m = /^(\d+) min/.exec(d); if (m) return +m[1]; const p = /^(\d+):(\d+)$/.exec(d); return p ? +p[1] + p[2] / 60 : 0; };
const allV = () => [...CAPS, ...VID, ...(S.myv || []).map(m => ({id: m.id, k: [m.w || "m"], t: m.t, c: "Ajoutée par toi", d: "", l: "", n: "", u: /^https:\/\//.test(m.u) ? m.u : "#videos", my: 1}))];
const isCap = v => v.k[0] === "cap";
const vFor = id => allV().filter(v => v.k.includes(id));
const vSeen = () => allV().filter(v => S.vids[v.id]).length;
const vuBox = v => `<label class="vu"><input type="checkbox" data-vid="${esc(v.id)}" ${S.vids[v.id] ? "checked" : ""}> Vue</label>`;
const capBtn = c => `<button type="button" class="wide cb" data-capopen="${c.id}"><span>▶ ${esc(c.t)}</span><span class="tiny mute">${c.d}</span></button>`;
const capItem = c => `<figure class="cap ${S.vids[c.id] ? "seen" : ""}" data-v1="${c.id}"><div class="vw"><video playsinline preload="none" width="1080" height="1080" poster="${c.f}.jpg" src="${c.f}.mp4" data-cap="${c.id}" aria-label="${esc(c.t)}"></video><button type="button" data-play aria-label="Lire la vidéo : ${esc(c.t)}">${PLAYBIG}</button></div><figcaption><strong class="vt">${esc(c.t)}</strong><p class="tiny mute">${c.d} · voix et sous-titres</p><p class="small">${nb(c.n)}</p><div class="row" style="justify-content:space-between;margin-top:auto">${vuBox(c)}<button type="button" class="b" data-train="${c.q}">M'entraîner</button></div></figcaption></figure>`;
const capHint = bad => { const L = CAPS.filter(c => c.q.split(",").some(k => bad.has(k))); return L.length ? `<p class="small mute" style="margin:16px 0 8px">À revoir en vidéo :</p><div class="stack">${L.map(capBtn).join("")}</div>` : ""; };
function vItem(v, inSheet) {
  if (isCap(v)) return `<div style="padding:10px 0;border-top:1px solid var(--line)">${capBtn(v)}</div>`;
  const w0 = workOf(v.k[0]), ws = inSheet ? [] : v.k.map(workOf).filter(Boolean);
  return `<article class="v ${S.vids[v.id] ? "seen" : ""}" data-v1="${esc(v.id)}"><a class="vp" style="background:${w0 ? VCOL[w0.p] : "#4a3c39"}" href="${esc(v.u)}" target="_blank" rel="noopener" data-yt aria-label="Regarder : ${esc(v.t)}">${PLAY}${v.d ? `<span>${esc(v.d)}</span>` : ""}</a><div><a class="vt" href="${esc(v.u)}" target="_blank" rel="noopener" data-yt>${nb(v.t)}</a><p class="tiny mute">${esc(v.c)}${VLG[v.l] ? " · " + VLG[v.l] : ""}</p>${v.n ? `<p class="small">${nb(v.n)}</p>` : ""}<div class="row">${vuBox(v)}${ws.map(w => `<button type="button" class="lk" data-ow="${w.id}">${w.n}. ${esc(w.t)}</button>`).join("")}${v.my && !inSheet ? `<button type="button" class="lk" data-vdel="${esc(v.id)}">Retirer</button>` : ""}</div></div></article>`;
}
const vGroup = (t, L, open, extra = "") => L.length || extra ? `<details class="card vg" ${open ? "open" : ""}><summary><strong>${esc(t)}</strong> <span class="tiny mute" data-ct></span></summary><div style="margin-top:10px">${L.map(v => vItem(v)).join("")}</div>${extra}</details>` : "";
function vHead() {
  const n = allV().length, s = vSeen(); if ($("v-head")) $("v-head").textContent = `${plural(s, "vue")} sur ${n}`;
  document.querySelectorAll("#v-videos .vg").forEach(d => { const a = d.querySelectorAll("[data-v1]").length, b = d.querySelectorAll(".seen").length; d.querySelector("[data-ct]").textContent = `· ${plural(a, "vidéo")}${b ? `, ${plural(b, "vue")}` : ""}`; });
}
function renderVideos() {
  if (!$("v-groups")) return;
  const cat = $("vf-cat").value, du = $("vf-dur").value, st = $("vf-st").value, fr = $("vf-fr").checked, f = !!(cat || du || st || fr);
  const ok = v => { const m = vMin(v.d); return (!du || (m > 0 && (du === "c" ? m < 5 : du === "m" ? m >= 5 && m <= 15 : m > 15))) && (!st || (st === "vu") === !!S.vids[v.id]) && (!fr || v.l === "fr" || !!v.my); };
  const Y = allV().filter(v => !isCap(v)), A = Y.filter(ok), w = WEEKS[weekIdx()];
  const wk = (w.works.length ? w.works : W.slice().sort((a, b) => lvl(a.id) - lvl(b.id)).slice(0, 3)).map(x => x.id);
  $("v-caps").innerHTML = CAPS.map(capItem).join("");
  $("v-week").innerHTML = vGroup(w.works.length ? "À regarder cette semaine" : "À revoir : tes œuvres les plus fragiles", Y.filter(v => v.k.some(k => wk.includes(k))), true);
  let h = "";
  if (!cat || cat === "m") h += vGroup("Méthode et concours", A.filter(v => !workOf(v.k[0])), f);
  if (!cat || cat === "w") [P1, P2, P3].forEach(p => {
    const none = f ? [] : W.filter(x => x.p === p && !vFor(x.id).length);
    h += vGroup(p, A.filter(v => (workOf(v.k[0]) || {}).p === p), f, none.length ? `<p class="small mute" style="margin:8px 0 0">Pas de vidéo fiable trouvée pour ${none.map(x => `« ${esc(x.t)} »`).join(", ")}. Si tu en repères une, ajoute-la plus bas.</p>` : "");
  });
  $("v-groups").innerHTML = h || `<p class="small mute">Aucune vidéo ne correspond à ces choix.</p>`;
  vHead(); keepStat();
}
["vf-cat", "vf-dur", "vf-st", "vf-fr"].forEach(i => { if ($(i)) $(i).addEventListener("change", renderVideos); });
function vMark(id, on) {
  if (on) S.vids[id] = Date.now(); else delete S.vids[id]; save();
  document.querySelectorAll("[data-v1]").forEach(a => { if (a.dataset.v1 === id) { a.classList.toggle("seen", on); const c = a.querySelector("[data-vid]"); if (c) c.checked = on; } });
  vHead();
}
/* premier appui sur l'image : lecture, puis commandes habituelles du lecteur */
const playCap = b => { const v = b.previousElementSibling; b.remove(); v.controls = true; v.play().catch(() => {}); };
function openCap(id) { const c = CAPS.find(x => x.id === id); if (!c) return; const b = openSheet(c.t); b.innerHTML = capItem(c); playCap(b.querySelector("[data-play]")); }
/* une seule vidéo à la fois ; regardée jusqu'au bout = cochée */
document.addEventListener("play", e => document.querySelectorAll("video").forEach(v => { if (v !== e.target) v.pause(); }), true);
document.addEventListener("ended", e => { const id = e.target.dataset && e.target.dataset.cap; if (id) vMark(id, true); }, true);
document.addEventListener("error", e => { const v = e.target; if (!v.dataset || !v.dataset.cap || v.closest(".cap").querySelector(".bad")) return; v.parentElement.insertAdjacentHTML("afterend", `<p class="small bad">${navigator.onLine ? "Lecture impossible pour l'instant : réessaie dans un moment." : "Il faut du réseau pour cette vidéo, ou l'avoir gardée dans le téléphone."}</p>`); }, true);
document.addEventListener("change", e => { const id = e.target.dataset && e.target.dataset.vid; if (id) vMark(id, e.target.checked); });
document.addEventListener("click", e => {
  const t = e.target.closest ? e.target.closest("[data-play],[data-capopen],[data-train],[data-ow],[data-vdel],a[data-yt]") : null; if (!t) return; const d = t.dataset;
  if (d.play !== undefined) playCap(t);
  else if (d.capopen) openCap(d.capopen);
  else if (d.train) startQuiz(d.train.split(","));
  else if (d.ow) openWork(d.ow);
  else if (d.vdel) { S.myv = S.myv.filter(m => m.id !== d.vdel); delete S.vids[d.vdel]; save(); renderVideos(); toast("Vidéo retirée."); }
  else if (!navigator.onLine) { e.preventDefault(); toast("Il faut du réseau pour regarder cette vidéo."); }
});
/* garder les vidéos de l'application pour le hors-ligne : sw.js les lit dans cette réserve */
const VIDC = "edl-vid-v1", capUrl = c => new URL(c.f + ".mp4", location.href).href;
async function keptCaps() { if (!("caches" in window)) return 0; const c = await caches.open(VIDC); let n = 0; for (const x of CAPS) if (await c.match(capUrl(x))) n++; return n; }
async function keepStat() { const n = await keptCaps().catch(() => 0), all = n === CAPS.length; if (!$("v-keep")) return; $("v-keep").disabled = all; $("v-keep").textContent = all ? "5 vidéos gardées dans le téléphone ✓" : "Garder ces 5 vidéos dans le téléphone (12 Mo)"; }
if ($("v-keep")) $("v-keep").onclick = async () => {
  if (!("caches" in window) || !navigator.onLine) { toast("Il faut du réseau pour télécharger les vidéos."); return; }
  const b = $("v-keep"); b.disabled = true; let fail = 0;
  const c = await caches.open(VIDC);
  for (const [i, x] of CAPS.entries()) { b.textContent = `Téléchargement ${i + 1} sur ${CAPS.length}…`; try { if (!(await c.match(capUrl(x)))) { const r = await fetch(capUrl(x)); if (r.status !== 200) throw 0; await c.put(capUrl(x), r); } } catch (e) { fail++; } }
  await keepStat(); toast(fail ? "Téléchargement incomplet : réessaie avec un meilleur réseau." : "Les 5 vidéos marchent maintenant sans réseau.");
};
if ($("v-add")) {
  $("va-w").innerHTML = `<option value="">Méthode ou culture générale</option>` + W.map(w => `<option value="${w.id}">${w.n}. ${esc(w.t)}</option>`).join("");
  $("v-add").addEventListener("submit", e => {
    e.preventDefault(); let u; try { u = new URL($("va-u").value.trim()); } catch (x) { u = null; }
    if (!u || u.protocol !== "https:") { toast("Colle le lien complet, qui commence par https://"); return; }
    const y = /^(www\.|m\.)?youtube\.com$/.test(u.hostname) ? u.searchParams.get("v") : u.hostname === "youtu.be" ? u.pathname.slice(1) : "";
    const url = /^[\w-]{11}$/.test(y || "") ? "https://www.youtube.com/watch?v=" + y : u.href;
    if (allV().some(v => v.u === url)) { toast("Cette vidéo est déjà dans la liste."); return; }
    S.myv.push({id: "m" + Date.now(), u: url, t: $("va-t").value.trim().slice(0, 160) || u.hostname, w: $("va-w").value}); save();
    $("v-add").reset(); if (document.activeElement) document.activeElement.blur(); renderVideos(); toast("Vidéo ajoutée.");
  });
}
if ($("r-caps")) $("r-caps").innerHTML = CAPS.map(capBtn).join("");
[["mv-desc", ["BsYRu6JySMk", "79bCNQiFI-w"]], ["mv-comp", ["3I262HXDO14", "szfiuuoHdsA"]]].forEach(([el, ids]) => { if ($(el)) $(el).innerHTML = ids.map(id => VID.find(v => v.id === id)).filter(Boolean).map(v => vItem(v, true)).join(""); });

/* ---------- SAUVEGARDE / INSTALLATION ---------- */
$("export").onclick = () => { const blob = new Blob([JSON.stringify(S)], {type: "application/json"}); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `prepa-louvre-${iso(today())}.json`; a.click(); toast("Copie enregistrée dans tes téléchargements."); };
$("import").addEventListener("change", async e => { const f = e.target.files && e.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); if (!d || typeof d !== "object" || !d.cards) throw 0; if (!confirm("Remplacer ta progression actuelle par cette copie ?")) return; S = Object.assign(JSON.parse(JSON.stringify(BASE)), d); save(); location.reload(); } catch (err) { toast("Ce fichier n'est pas une copie de l'application."); } });
$("reset").onclick = () => { if (confirm("Tout effacer ? Ta progression sera perdue (sauf si tu as enregistré une copie).") && confirm("Vraiment tout effacer ?")) { localStorage.removeItem(KEY); COPIE.clear().then(() => location.reload()); } };
let deferred = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; $("install").classList.remove("hide"); });
$("install").onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $("install").classList.add("hide"); };
/* Mise à jour automatique : le téléphone garde souvent l'application ouverte en arrière-plan, donc on cherche
   une nouvelle version à chaque retour. Elle s'affiche tout de suite, sauf si un exercice est commencé. */
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  const sw = navigator.serviceWorker; let ctl = sw.controller, ready = false, touched = false;
  addEventListener("pointerdown", () => { touched = true; }, true); addEventListener("keydown", () => { touched = true; }, true);
  const busy = () => touched || !!picBlob || !$("sheet").classList.contains("hide") || !!(document.activeElement && document.activeElement.matches("textarea,select,input:not([type=checkbox])"));
  const apply = () => { if (ready && !busy()) { ready = false; location.reload(); } };
  sw.addEventListener("controllerchange", () => { const first = !ctl; ctl = sw.controller; if (first) return; ready = true; if (busy()) toast("Nouvelle version prête : elle s'affichera à ta prochaine ouverture."); else apply(); });
  sw.register("sw.js").then(reg => {
    setTimeout(() => cacheImages(false), 1500);
    document.addEventListener("visibilitychange", () => { if (document.hidden) return; touched = false; apply(); reg.update().catch(() => {}); });
  }).catch(() => {});
}

/* ---------- DÉMARRAGE ---------- */
renderScore(); drawQIntro(); drawSujet(); dc(); drawPick(); renderCarnet();
timer("t-desc", "desc", 40); timer("t-comp", "comp", 120);
if (S.mock && S.mock.start && !S.mock.done) { location.hash = "#epreuves"; eMode("blanc"); }
route();
}
