// SplitEzy service worker: shows notifications sent through Firebase Cloud Messaging and opens the
// right group when one is tapped. It does no caching, so the app always loads fresh.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let p = {};
  try { p = event.data ? event.data.json() : {}; } catch { p = {}; }
  const d = p.data || {};
  const n = p.notification || {};
  const title = d.title || n.title || 'SplitEzy';
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || n.body || '',
    icon: './icon.svg',
    badge: './icon.svg',
    tag: d.tag || undefined,
    data: { link: d.link || './' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.link || './', self.registration.scope).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (new URL(w.url).origin === new URL(url).origin && 'focus' in w) {
        await w.focus();
        if ('navigate' in w) await w.navigate(url).catch(() => {});
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
