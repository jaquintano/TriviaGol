// Pantalla de acceso. El contenido (app.bin) está cifrado con AES-256-GCM; la contraseña
// no está en ningún archivo: solo sirve para abrir la clave de contenido (acceso.json).
(() => {
  const T = {
    who: ['Cette application a été développée pour mon neveu Víctor.', 'Esta aplicación se ha desarrollado para mi sobrino Víctor.'],
    auth: ['Elle ne peut être utilisée qu’avec autorisation. Si tu en as une, saisis le mot de passe pour télécharger l’application.', 'Solo puede usarse con autorización. Si la tienes, escribe la contraseña para descargar la aplicación.'],
    pw: ['Mot de passe', 'Contraseña'], show: ['Voir', 'Ver'], hide: ['Cacher', 'Ocultar'], go: ['Entrer', 'Entrar'],
    nc: ['Application privée, sans but commercial.', 'Aplicación privada, sin fines comerciales.'],
    bad: ['Mot de passe incorrect.', 'Contraseña incorrecta.'], wait: ['Vérification…', 'Comprobando…'], load: ['Téléchargement…', 'Descargando…'],
    net: ['Téléchargement impossible. Vérifie ta connexion et réessaie.', 'No se ha podido descargar. Comprueba tu conexión e inténtalo de nuevo.'],
  };
  const $ = s => document.querySelector(s), gate = $('#gate'), pw = $('#pw'), go = $('.go'), err = $('.e');
  let lang = 'fr', msg = '';
  try { lang = JSON.parse(localStorage.triviagol).lang || 'fr'; } catch { /* primera visita */ }
  const t = k => T[k][lang === 'es' ? 1 : 0];
  const say = k => { msg = k; err.textContent = k ? t(k) : ''; };
  function paint() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
    document.querySelectorAll('[data-l]').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === lang));
    $('.v').textContent = 'v' + self.APP_VERSION; say(msg);
  }

  /* La clave abierta se guarda en este dispositivo como CryptoKey no exportable. */
  const db = fn => new Promise((ok, ko) => {
    const o = indexedDB.open('triviagol-acceso', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('k');
    o.onerror = () => ko(o.error);
    o.onsuccess = () => { const r = fn(o.result.transaction('k', 'readwrite').objectStore('k')); r.onsuccess = () => { ok(r.result); o.result.close(); }; r.onerror = () => ko(r.error); };
  });
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error('net'); return r; };

  async function unlock(text) {
    const a = await (await get('acceso.json?v=' + self.APP_VERSION)).json();
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(text.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    const kek = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(a.salt), iterations: a.iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    let raw; try { raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(a.iv) }, kek, bytes(a.key)); } catch { return null; }
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  }

  async function open(key) {
    const box = new Uint8Array(await (await get('app.bin?v=' + self.APP_VERSION)).arrayBuffer());
    let buf; try { buf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.subarray(0, 12) }, key, box.subarray(12)); } catch { throw new Error('key'); }
    const n = new DataView(buf).getUint32(0), index = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
    const url = {}, text = {}; let at = 4 + n;
    for (const [path, len, type] of index) {
      const part = new Uint8Array(buf, at, len); at += len;
      if (/\.(js|css)$/.test(path)) text[path] = new TextDecoder().decode(part);
      else url[path] = URL.createObjectURL(new Blob([part], { type }));
    }
    const js = s => URL.createObjectURL(new Blob([s], { type: 'text/javascript' }));
    self.ASSETS = url;
    const css = document.createElement('style'); css.textContent = text['css/style.css'].replaceAll('../assets/', 'assets/');
    const man = Object.assign(document.createElement('link'), { rel: 'manifest', href: 'manifest.webmanifest' });
    $('#gate-css').remove(); document.head.append(css, man);
    document.body.innerHTML = '<main id="app"></main><div id="overlay" aria-hidden="true"></div><div id="live" class="sr" aria-live="assertive"></div><dialog id="dlg"></dialog>';
    await import(js(text['js/app.js'].replace('./data.js', js(text['js/data.js'])).replace('./art.js', js(text['js/art.js']))));
  }

  const busy = b => { go.disabled = pw.readOnly = b; };
  gate.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.l) {
      lang = b.dataset.l; paint();
      try { localStorage.triviagol = JSON.stringify({ ...JSON.parse(localStorage.triviagol || '{}'), lang }); } catch { /* modo privado */ }
    }
    if (b.id === 'eye') { const on = pw.type === 'password'; pw.type = on ? 'text' : 'password'; b.dataset.t = on ? 'hide' : 'show'; b.textContent = t(b.dataset.t); pw.focus(); }
  });
  gate.addEventListener('submit', async e => {
    e.preventDefault(); busy(true); say('wait');
    try {
      const key = await unlock(pw.value.trim());
      if (!key) { say('bad'); busy(false); pw.select(); return; }
      say('load'); await db(s => s.put(key, 'clave')).catch(() => {});
      navigator.storage?.persist?.().catch(() => {});
      await open(key);
    } catch (x) { console.error(x); say('net'); busy(false); }
  });

  (async () => {
    paint();
    const key = await db(s => s.get('clave')).catch(() => null);
    if (key) {
      try { return await open(key); } catch (x) {
        if (x.message === 'key') await db(s => s.delete('clave')).catch(() => {}); else say('net');
      }
    }
    gate.hidden = false;
  })();
})();
