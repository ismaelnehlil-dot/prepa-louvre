/* Copies sur papier : photos des pages, gardées dans le téléphone (IndexedDB), jamais mises en ligne */
"use strict";
window.COPIE = (() => {
  const DB = "edl-copies", ST = "pages", MAX = 2000, Q = 0.8;
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((ok, ko) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }));
  const tx = async (mode, f) => { const d = await db(); return new Promise((ok, ko) => { const t = d.transaction(ST, mode); const res = f(t.objectStore(ST)); t.oncomplete = () => ok(res && "result" in res ? res.result : undefined); t.onerror = () => ko(t.error); }); };
  const get = async id => { try { return (await tx("readonly", s => s.get(id))) || []; } catch (e) { return []; } };
  const set = (id, pages) => tx("readwrite", s => pages.length ? s.put(pages, id) : s.delete(id));
  const del = id => tx("readwrite", s => s.delete(id)).catch(() => {});
  const move = async (from, to) => { const p = await get(from); if (p.length) { await set(to, p); await del(from); } return p.length; };
  const clear = () => new Promise(ok => { const r = indexedDB.deleteDatabase(DB); r.onsuccess = r.onerror = r.onblocked = () => ok(); });

  /* Réduit la photo : assez nette pour lire l'écriture, assez légère pour l'envoi */
  function shrink(file) {
    return new Promise(ok => {
      const u = URL.createObjectURL(file), im = new Image();
      im.onload = () => {
        const k = Math.min(1, MAX / Math.max(im.naturalWidth, im.naturalHeight));
        const c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
        c.toBlob(b => ok(b || file), "image/jpeg", Q);
      };
      im.onerror = () => { URL.revokeObjectURL(u); ok(null); };
      im.src = u;
    });
  }
  const asFiles = (pages, base) => pages.map((b, i) => new File([b], `${base}-page-${i + 1}.jpg`, {type: "image/jpeg"}));

  /* Le bloc « ma copie papier » : prendre, voir, remettre dans l'ordre, retirer */
  function widget(el, id, onChange) {
    const urls = [];
    async function draw() {
      const pages = await get(id);
      urls.splice(0).forEach(u => URL.revokeObjectURL(u));
      el.innerHTML = `<div class="paper">
        <ol class="small" style="padding-left:18px;margin:0 0 10px"><li>Écris sur une copie double, au stylo, comme le jour J.</li><li>À la fin, pose chaque page à plat, bien éclairée, sans ombre, et cadre la feuille entière.</li><li>Une photo par page, dans l'ordre.</li></ol>
        <div class="row"><label class="btn p" for="${id}-cam">Photographier une page</label><input type="file" id="${id}-cam" accept="image/*" capture="environment" class="hide"><label class="btn" for="${id}-gal">Depuis la galerie</label><input type="file" id="${id}-gal" accept="image/*" multiple class="hide"></div>
        <p class="small mute" style="margin:10px 0 6px">${pages.length ? pages.length + (pages.length > 1 ? " pages photographiées" : " page photographiée") : "Aucune page pour l'instant."}</p>
        <div class="thumbs">${pages.map((b, i) => { const u = URL.createObjectURL(b); urls.push(u); return `<figure><img src="${u}" alt="Page ${i + 1}" data-v="${i}"><figcaption>Page ${i + 1}</figcaption><div class="tb"><button data-up="${i}" ${i ? "" : "disabled"} aria-label="Avancer la page ${i + 1}">◀</button><button data-dn="${i}" ${i < pages.length - 1 ? "" : "disabled"} aria-label="Reculer la page ${i + 1}">▶</button><button data-rm="${i}" aria-label="Retirer la page ${i + 1}">✕</button></div></figure>`; }).join("")}</div></div>`;
      const add = async e => {
        const fs = [...(e.target.files || [])]; if (!fs.length) return;
        el.querySelector(".small.mute").textContent = "Préparation de la photo…";
        const cur = await get(id);
        for (const f of fs) { const b = await shrink(f); if (b) cur.push(b); }
        try { await set(id, cur); } catch (err) { alert("Le téléphone n'a plus assez de place pour garder cette photo."); }
        draw(); onChange && onChange(cur.length);
      };
      el.querySelector(`#${id}-cam`).addEventListener("change", add);
      el.querySelector(`#${id}-gal`).addEventListener("change", add);
      el.querySelectorAll("[data-up],[data-dn],[data-rm]").forEach(b => b.onclick = async () => {
        const p = await get(id), i = +(b.dataset.up ?? b.dataset.dn ?? b.dataset.rm);
        if (b.dataset.rm !== undefined) { if (!confirm(`Retirer la page ${i + 1} ?`)) return; p.splice(i, 1); }
        else { const j = b.dataset.up !== undefined ? i - 1 : i + 1; [p[i], p[j]] = [p[j], p[i]]; }
        await set(id, p); draw(); onChange && onChange(p.length);
      });
      el.querySelectorAll("[data-v]").forEach(im => im.onclick = () => window.open(im.src, "_blank"));
    }
    draw();
    return draw;
  }

  /* Galerie en lecture seule (carnet) */
  async function gallery(el, ids) {
    let n = 0, h = "";
    for (const [label, id] of ids) { const p = await get(id); if (!p.length) continue; n += p.length; h += (label ? `<p class="small" style="margin:10px 0 4px"><strong>${label}</strong></p>` : "") + `<div class="thumbs big">${p.map((b, i) => `<figure><img src="${URL.createObjectURL(b)}" alt="Page ${i + 1}"><figcaption>Page ${i + 1}</figcaption></figure>`).join("")}</div>`; }
    el.innerHTML = n ? h : `<p class="small mute">Les photos de cette copie ne sont plus dans le téléphone.</p>`;
    return n;
  }

  return {get, set, del, move, clear, widget, gallery, asFiles};
})();
