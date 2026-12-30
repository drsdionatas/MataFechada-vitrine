// guarda o jogo no aparelho: depois da primeira vez ele abre sem internet. Gerado por web.py, com a lista de arquivos desta versão
const COFRE = 'mata-fechada-e67e849a', LISTA = ["./","jogo.webmanifest","icone-192.png","foto-manha.webp","foto-manha-pe.webp","foto-madrugada.webp","foto-madrugada-pe.webp","j/e67e849a/css/fontes.css","j/e67e849a/css/jogo.css","j/e67e849a/fontes/CaveatBrush-Regular.woff","j/e67e849a/fontes/SairaCondensed-Bold.ttf","j/e67e849a/fontes/SairaCondensed-ExtraBold.ttf","j/e67e849a/fontes/SairaCondensed-Medium.ttf","j/e67e849a/fontes/SairaCondensed-Regular.ttf","j/e67e849a/fontes/SairaCondensed-SemiBold.ttf","j/e67e849a/fontes/SairaStencilOne-Regular.woff","j/e67e849a/img/pesado_c.webp","j/e67e849a/img/pesado_m.webp","j/e67e849a/img/pesado_n.webp","j/e67e849a/img/soldado_c.webp","j/e67e849a/img/soldado_m.webp","j/e67e849a/img/soldado_n.webp","j/e67e849a/img/vigia2_c.webp","j/e67e849a/img/vigia_c.webp","j/e67e849a/img/vigia_m.webp","j/e67e849a/img/vigia_n.webp","j/e67e849a/js/audio.js","j/e67e849a/js/characters.js","j/e67e849a/js/cobertura.js","j/e67e849a/js/data.js","j/e67e849a/js/fluido.js","j/e67e849a/js/game.js","j/e67e849a/js/gear.js","j/e67e849a/js/gl.js","j/e67e849a/js/input.js","j/e67e849a/js/landmarks.js","j/e67e849a/js/layout.js","j/e67e849a/js/main.js","j/e67e849a/js/math.js","j/e67e849a/js/mesh.js","j/e67e849a/js/mesh_inimigos.js","j/e67e849a/js/mesh_santa.js","j/e67e849a/js/mesh_soldado.js","j/e67e849a/js/objetos.js","j/e67e849a/js/passos.js","j/e67e849a/js/render.js","j/e67e849a/js/scene.js","j/e67e849a/js/shaders.js","j/e67e849a/js/textures.js","j/e67e849a/js/trees.js","j/e67e849a/js/ui.js","j/e67e849a/js/vigias.js"];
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
