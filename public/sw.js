/* Service worker dell'Agenda di Classe.
 *
 * Strategia offline volutamente limitata:
 *  - l'interfaccia (index.html + asset con hash) viene messa in cache per aprirsi anche senza rete;
 *  - i dati (Supabase) NON vengono mai messi in cache: offline l'app mostra un avviso invece di
 *    dati vecchi spacciati per attuali.
 */
const BUILD_ID = '__BUILD_ID__';
const CACHE = `agenda-shell-${BUILD_ID}`;
const SCOPE = self.registration.scope; // es. https://utente.github.io/agenda/
const INDEX_URL = new URL('index.html', SCOPE).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([INDEX_URL, new URL('manifest.webmanifest', SCOPE).href, new URL('icons/icon-192.png', SCOPE).href]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('agenda-shell-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Solo risorse dell'app (stessa origine e dentro lo scope): mai API, Storage o Realtime.
  if (url.origin !== self.location.origin || !req.url.startsWith(SCOPE)) return;

  if (req.mode === 'navigate') {
    // Rete prima; se offline, la shell dell'app (le route sono gestite lato client).
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(INDEX_URL, copy));
          }
          return res;
        })
        .catch(() => caches.match(INDEX_URL).then((r) => r || Response.error())),
    );
    return;
  }

  if (url.pathname.includes('/assets/') || url.pathname.includes('/icons/')) {
    // File con hash nel nome: immutabili, quindi cache-first.
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Agenda di Classe', body: event.data ? event.data.text() : '' };
  }
  const urgent = data.priority === 'urgent';
  const title = data.title || 'Agenda di Classe';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: new URL('icons/icon-192.png', SCOPE).href,
      badge: new URL('icons/badge-96.png', SCOPE).href,
      tag: data.id || undefined,
      renotify: Boolean(data.id),
      requireInteraction: urgent,
      data: { url: data.url || '/notifiche', id: data.id || null },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = String(event.notification.data?.url || '/').replace(/^\/+/, '');
  const target = new URL(path, SCOPE).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (w.url.startsWith(SCOPE) && 'focus' in w) {
          w.navigate(target).catch(() => {});
          return w.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});

// Se il browser rinnova la sottoscrizione, l'app la registrerà di nuovo alla prossima apertura
// (la registrazione richiede la sessione dell'utente, non disponibile qui).
self.addEventListener('pushsubscriptionchange', () => {});
