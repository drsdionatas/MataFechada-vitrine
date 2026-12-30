// guarda o jogo no aparelho: depois da primeira vez ele abre sem internet. Gerado por web.py, com a lista de arquivos desta versão
const COFRE = 'mata-fechada-026dd013', LISTA = ["./","jogo.webmanifest","icone-192.png","foto-manha.webp","foto-manha-pe.webp","foto-madrugada.webp","foto-madrugada-pe.webp","j/026dd013/css/fontes.css","j/026dd013/css/jogo.css","j/026dd013/fontes/CaveatBrush-Regular.woff","j/026dd013/fontes/SairaCondensed-Bold.ttf","j/026dd013/fontes/SairaCondensed-ExtraBold.ttf","j/026dd013/fontes/SairaCondensed-Medium.ttf","j/026dd013/fontes/SairaCondensed-Regular.ttf","j/026dd013/fontes/SairaCondensed-SemiBold.ttf","j/026dd013/fontes/SairaStencilOne-Regular.woff","j/026dd013/img/pesado_c.webp","j/026dd013/img/pesado_m.webp","j/026dd013/img/pesado_n.webp","j/026dd013/img/soldado_c.webp","j/026dd013/img/soldado_m.webp","j/026dd013/img/soldado_n.webp","j/026dd013/img/vigia2_c.webp","j/026dd013/img/vigia_c.webp","j/026dd013/img/vigia_m.webp","j/026dd013/img/vigia_n.webp","j/026dd013/js/audio.js","j/026dd013/js/characters.js","j/026dd013/js/cobertura.js","j/026dd013/js/data.js","j/026dd013/js/fluido.js","j/026dd013/js/game.js","j/026dd013/js/gear.js","j/026dd013/js/gl.js","j/026dd013/js/input.js","j/026dd013/js/landmarks.js","j/026dd013/js/layout.js","j/026dd013/js/main.js","j/026dd013/js/math.js","j/026dd013/js/mesh.js","j/026dd013/js/mesh_inimigos.js","j/026dd013/js/mesh_santa.js","j/026dd013/js/mesh_soldado.js","j/026dd013/js/objetos.js","j/026dd013/js/passos.js","j/026dd013/js/render.js","j/026dd013/js/scene.js","j/026dd013/js/shaders.js","j/026dd013/js/textures.js","j/026dd013/js/trees.js","j/026dd013/js/ui.js","j/026dd013/js/vigias.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(COFRE).then(c => c.addAll(LISTA)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('mata-fechada-') && k !== COFRE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const q = e.request; if (q.method !== 'GET' || new URL(q.url).origin !== location.origin) return;
  e.respondWith(q.mode === 'navigate' ? pagina(q) : caches.match(q, { ignoreSearch: true }).then(r => r || fetch(q)));
});
// a página vem da internet para chegar versão nova; sem internet, ou se ela travar por 4 segundos, vem do aparelho
async function pagina(q) {
  const guardada = await caches.match('./', { cacheName: COFRE }); if (!guardada) return fetch(q);
  const rede = fetch(q.url, { cache: 'no-cache' }).then(r => (r.ok && !r.redirected ? r : guardada.clone())).catch(() => guardada.clone());
  return Promise.race([rede, new Promise(r => setTimeout(() => r(guardada.clone()), 4000))]);
}
