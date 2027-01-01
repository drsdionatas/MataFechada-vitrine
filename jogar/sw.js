// guarda o jogo no aparelho: depois da primeira vez ele abre sem internet. Gerado por web.py, com a lista de arquivos desta versão
const COFRE = 'mata-fechada-dc9b7a7b', LISTA = ["./","jogo.webmanifest","icone-192.png","foto-manha.webp","foto-manha-pe.webp","foto-madrugada.webp","foto-madrugada-pe.webp","j/dc9b7a7b/css/fontes.css","j/dc9b7a7b/css/jogo.css","j/dc9b7a7b/fontes/CaveatBrush-Regular.woff","j/dc9b7a7b/fontes/SairaCondensed-Bold.ttf","j/dc9b7a7b/fontes/SairaCondensed-ExtraBold.ttf","j/dc9b7a7b/fontes/SairaCondensed-Medium.ttf","j/dc9b7a7b/fontes/SairaCondensed-Regular.ttf","j/dc9b7a7b/fontes/SairaCondensed-SemiBold.ttf","j/dc9b7a7b/fontes/SairaStencilOne-Regular.woff","j/dc9b7a7b/img/pesado_c.webp","j/dc9b7a7b/img/pesado_m.webp","j/dc9b7a7b/img/pesado_n.webp","j/dc9b7a7b/img/soldado_c.webp","j/dc9b7a7b/img/soldado_m.webp","j/dc9b7a7b/img/soldado_n.webp","j/dc9b7a7b/img/vigia2_c.webp","j/dc9b7a7b/img/vigia_c.webp","j/dc9b7a7b/img/vigia_m.webp","j/dc9b7a7b/img/vigia_n.webp","j/dc9b7a7b/js/audio.js","j/dc9b7a7b/js/characters.js","j/dc9b7a7b/js/cobertura.js","j/dc9b7a7b/js/data.js","j/dc9b7a7b/js/fluido.js","j/dc9b7a7b/js/game.js","j/dc9b7a7b/js/gear.js","j/dc9b7a7b/js/gl.js","j/dc9b7a7b/js/input.js","j/dc9b7a7b/js/landmarks.js","j/dc9b7a7b/js/layout.js","j/dc9b7a7b/js/main.js","j/dc9b7a7b/js/math.js","j/dc9b7a7b/js/mesh.js","j/dc9b7a7b/js/mesh_inimigos.js","j/dc9b7a7b/js/mesh_santa.js","j/dc9b7a7b/js/mesh_soldado.js","j/dc9b7a7b/js/objetos.js","j/dc9b7a7b/js/passos.js","j/dc9b7a7b/js/render.js","j/dc9b7a7b/js/scene.js","j/dc9b7a7b/js/shaders.js","j/dc9b7a7b/js/textures.js","j/dc9b7a7b/js/trees.js","j/dc9b7a7b/js/ui.js","j/dc9b7a7b/js/vigias.js"];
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
