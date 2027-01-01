'use strict';
// Files and version are produced from the exact assets by build.py.
const CACHE='gbc-desktop-__CACHE_VERSION__';
const FILES=__ASSETS__;
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES))));
self.addEventListener('activate',event=>event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('gbc-desktop-')&&k!==CACHE).map(k=>caches.delete(k)))),self.clients.claim()])));
self.addEventListener('fetch',event=>{
  const u=new URL(event.request.url);
  if(event.request.method!=='GET'||u.origin!==self.location.origin||!FILES.includes(u.pathname))return;
  event.respondWith(caches.open(CACHE).then(async cache=>{
    const saved=await cache.match(u.pathname);
    if(saved)return saved;
    const response=await fetch(event.request);
    if(response.ok)await cache.put(u.pathname,response.clone());
    return response;
  }));
});
