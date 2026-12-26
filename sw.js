// Only top-level app navigation. Leave API traffic, user data and assets to the browser.
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.mode !== 'navigate' || request.method !== 'GET') return;
  const target = new URL(request.url);
  target.search = '';
  target.hash = '';
  const home = self.registration.scope;
  if (target.href !== home && target.href !== home + 'index.html') return;
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Ветки</title><body style="margin:12% 8%;font:18px system-ui;color:#142e2b"><h1>Ветки</h1><p>Не удалось загрузить карту. Проверь подключение к интернету.</p><a href="./">Попробовать снова</a></body></html>',
    {status: 503, headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}}
  )));
});
