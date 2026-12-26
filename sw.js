/* Hors ligne : l'application et les images restent dans le téléphone.
   À CHAQUE mise en ligne : augmenter le numéro de SHELL (sinon les téléphones ne voient pas la mise à jour) et changer VERSION dans app.js. */
const SHELL = "edl-shell-v14", IMGC = "edl-img-v1", VIDC = "edl-vid-v1";
const FILES = ["./", "index.html", "app.js", "livre.js", "copie.js", "data.js", "videos.js", "descriptions.js", "compositions.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "img/w17.jpg", "img/w4-coupe.jpg", "img/w10-tombeau.jpg", "capsules/plan-eglise.jpg", "capsules/temples.jpg", "capsules/dater.jpg", "capsules/frise.jpg", "capsules/carte.jpg"];
self.addEventListener("install", e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, {cache: "reload"})))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL && k !== IMGC && k !== VIDC).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
/* une vidéo gardée dans le téléphone est rendue par morceaux, comme le lecteur le demande */
async function part(r, res) {
  const h = /bytes=(\d*)-(\d*)/.exec(r.headers.get("range") || ""); if (!h || (!h[1] && !h[2])) return res;
  const b = await res.blob(), n = b.size, a = h[1] ? +h[1] : Math.max(0, n - +h[2]), z = h[1] && h[2] ? Math.min(+h[2], n - 1) : n - 1;
  if (a > z) return new Response(null, {status: 416, headers: {"Content-Range": `bytes */${n}`}});
  return new Response(b.slice(a, z + 1, "video/mp4"), {status: 206, headers: {"Content-Type": "video/mp4", "Content-Length": String(z - a + 1), "Content-Range": `bytes ${a}-${z}/${n}`, "Accept-Ranges": "bytes"}});
}
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.hostname.endsWith("wikimedia.org")) {
    e.respondWith(caches.open(IMGC).then(async c => { const hit = await c.match(r.url); if (hit && !(hit.type === "opaque" && r.mode === "cors")) return hit; return fetch(r).then(res => { c.put(r.url, res.clone()); return res; }); }));
    return;
  }
  if (u.origin !== location.origin) return;
  if (u.pathname.endsWith(".mp4")) { /* vidéos : la copie du téléphone si elle existe, sinon le réseau, sans rien garder */
    e.respondWith(caches.open(VIDC).then(c => c.match(u.href)).then(hit => hit ? part(r, hit) : fetch(r)));
    return;
  }
  if (u.pathname.endsWith(".enc.json")) { /* contenu privé : réseau d'abord, copie en secours hors ligne */
    e.respondWith(caches.open(SHELL).then(c => fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(async () => (await c.match(r, {ignoreSearch: true})) || Response.error())));
    return;
  }
  e.respondWith(caches.open(SHELL).then(async c => {
    const hit = await c.match(r, {ignoreSearch: true}) || (r.mode === "navigate" ? await c.match("index.html") : null);
    const net = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
