const CACHE='peach-japanese-v9-debug-wordbook-final-20260902';
const APP=[
  './',
  './index.html',
  './style.css?v=9-debug',
  './data.js?v=9-debug',
  './app.js?v=9-debug',
  './wordbook.css?v=2',
  './wordbook-data.js?v=2',
  './wordbook.js?v=2',
  './kanji-integrated.json',
  './favicon.svg',
  './manifest.webmanifest',
  './DATA-LICENSE.md'
];

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(APP)));
  self.skipWaiting();
});
self.addEventListener('activate',event=>{
  event.waitUntil(
    caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('peach-japanese-')&&key!==CACHE).map(key=>caches.delete(key))))
      .then(()=>self.clients.claim())
  );
});
async function networkFirst(request){
  const cache=await caches.open(CACHE);
  try{
    const fresh=await fetch(request,{cache:'no-store'});
    if(fresh && fresh.ok) cache.put(request,fresh.clone());
    return fresh;
  }catch(err){
    return (await cache.match(request)) || (request.mode==='navigate' ? await cache.match('./index.html') : Response.error());
  }
}
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET') return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin) return;
  if(request.mode==='navigate' || /\.(?:js|css|html|webmanifest)$/.test(url.pathname)){
    event.respondWith(networkFirst(request));
    return;
  }
  event.respondWith(caches.match(request).then(hit=>hit||fetch(request).then(res=>{
    if(res && res.ok){const copy=res.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));}
    return res;
  })));
});
