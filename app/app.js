// Plataforma de aprendizagem do Circuit Manager. Uma página só: lê dados/curso.json (gerado por gerar.py) e monta as
// telas pelo endereço (#/, #/aula/3.4, #/aula/3.4/texto, #/busca?q=, #/favoritos, #/historico, #/download).
// O progresso fica só neste navegador (localStorage): nada é enviado a servidor nenhum.
'use strict';

const CHAVE = 'cm-aprender-v1';
const VISTO = 0.9;            // fração do vídeo que conta como assistido
const ESPERA_PROXIMO = 8;     // segundos até o próximo vídeo começar sozinho

// ---------------------------------------------------------------------------------------------------------------
// Estado guardado no navegador
// ---------------------------------------------------------------------------------------------------------------
const estado = carregar();
function carregar() {
  let dados = {};
  try { dados = JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch { dados = {}; }
  return {
    aulas: dados.aulas || {},          // numero → { pos, dur, visto, lido, quando }
    favoritos: dados.favoritos || [],
    notas: dados.notas || {},
    prefs: Object.assign({ velocidade: 1, volume: 1, mudo: false, legendas: false, autoplay: true, menu: true }, dados.prefs || {}),
  };
}
let salvarDepois = 0;
function salvar() {
  clearTimeout(salvarDepois);
  salvarDepois = setTimeout(() => {
    try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch { /* navegação privada: segue sem guardar */ }
  }, 250);
}
function aula(numero) { return estado.aulas[numero] || (estado.aulas[numero] = {}); }
function tocar(numero) { aula(numero).quando = Date.now(); salvar(); }
function concluida(numero) { const a = estado.aulas[numero]; return !!(a && (a.visto || a.lido)); }
function fracao(numero) {
  const a = estado.aulas[numero];
  if (!a) return 0;
  if (a.visto) return 1;
  return a.dur ? Math.min(1, (a.pos || 0) / a.dur) : 0;
}

// ---------------------------------------------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------------------------------------------
const $ = (sel, raiz = document) => raiz.querySelector(sel);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function tempo(s) {
  if (!isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), seg = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${seg}` : `${m}:${seg}`;
}
function avisar(texto) {
  const el = $('#aviso');
  el.textContent = texto;
  el.classList.add('mostrar');
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => el.classList.remove('mostrar'), 1800);
}
const ICONES = {
  inicio: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  continuar: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  favorito: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  historico: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 8v4l3 2"/>',
  baixar: '<path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/>',
  privacidade: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/>',
  teclado: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>',
  video: '<rect x="3" y="5" width="14" height="14" rx="2"/><path d="m17 10 4-2v8l-4-2"/>',
  texto: '<path d="M5 4h14M5 9h14M5 14h10M5 19h7"/>',
  ok: '<path d="m5 12 4.5 4.5L19 7"/>',
  aviso: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>',
};
const ico = (nome, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" ${extra}>${ICONES[nome] || ''}</svg>`;

// ---------------------------------------------------------------------------------------------------------------
// Curso
// ---------------------------------------------------------------------------------------------------------------
let curso = { modulos: [], paginas: {} };
let aulas = [];   // todas as seções, na ordem do curso, com o módulo junto
const porNumero = new Map();

async function iniciar() {
  aplicarTema();
  document.body.classList.toggle('menu-fechado', !estado.prefs.menu);
  $('#menu-btn').addEventListener('click', alternarMenu);
  $('#tema-btn').addEventListener('click', alternarTema);
  $('#busca-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('#busca').value.trim();
    location.hash = q ? `#/busca?q=${encodeURIComponent(q)}` : '#/';
  });
  document.addEventListener('keydown', atalhosGerais);
  try {
    const resposta = await fetch('dados/curso.json', { cache: 'no-cache' });
    curso = await resposta.json();
  } catch {
    $('#conteudo').innerHTML = '<p class="vazio">Não foi possível carregar as aulas. Atualize a página.</p>';
    return;
  }
  for (const m of curso.modulos) for (const s of m.secoes) { const a = Object.assign({ modulo: m }, s); aulas.push(a); porNumero.set(s.numero, a); }
  window.addEventListener('hashchange', rotear);
  rotear();
}

function alternarMenu() {
  if (matchMedia('(max-width:860px)').matches) {
    document.body.classList.toggle('menu-aberto');
  } else {
    estado.prefs.menu = !estado.prefs.menu;
    document.body.classList.toggle('menu-fechado', !estado.prefs.menu);
    salvar();
  }
  $('#menu-btn').setAttribute('aria-expanded', String(!document.body.classList.contains('menu-fechado')));
}
function aplicarTema() {
  const escuro = estado.prefs.tema ? estado.prefs.tema === 'escuro' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.tema = escuro ? 'escuro' : 'claro';
}
function alternarTema() {
  estado.prefs.tema = document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro';
  aplicarTema();
  salvar();
}

// ---------------------------------------------------------------------------------------------------------------
// Rotas
// ---------------------------------------------------------------------------------------------------------------
let playerAtual = null;
function rotear(evento) {
  if (playerAtual) { playerAtual.destruir(); playerAtual = null; }
  document.body.classList.remove('menu-aberto', 'teatro');
  const [caminho, consulta = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const partes = caminho.split('/').filter(Boolean);
  const params = new URLSearchParams(consulta);
  const main = $('#conteudo');
  let rota = partes[0] || '';
  if (rota === 'aula' && porNumero.has(partes[1])) {
    paginaAula(main, porNumero.get(partes[1]), partes[2] === 'texto' ? 'texto' : 'video', evento?.type === 'hashchange');
  } else if (rota === 'busca') {
    $('#busca').value = params.get('q') || '';
    paginaBusca(main, params.get('q') || '');
  } else if (rota === 'favoritos') {
    paginaLista(main, 'Favoritos', 'As aulas que você marcou para ver depois.', estado.favoritos.map((n) => porNumero.get(n)).filter(Boolean));
  } else if (rota === 'historico') {
    const vistas = aulas.filter((a) => estado.aulas[a.numero]?.quando).sort((x, y) => estado.aulas[y.numero].quando - estado.aulas[x.numero].quando);
    paginaLista(main, 'Histórico', 'O que você abriu, do mais recente para o mais antigo.', vistas, true);
  } else if ((rota === 'download' || rota === 'privacidade') && curso.paginas[rota]) {
    paginaAvulsa(main, curso.paginas[rota]);
  } else {
    rota = '';
    paginaInicio(main);
  }
  montarLateral(rota === 'aula' ? `aula/${partes[1]}` : rota);
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function montarLateral(atual) {
  const link = (href, icone, texto, chave) => `<a href="${href}" ${atual === chave ? 'aria-current="page"' : ''}>${icone}<span>${texto}</span></a>`;
  const feitos = aulas.filter((a) => concluida(a.numero)).length;
  let h = link('#/', ico('inicio'), 'Início', '')
    + link('#/historico', ico('historico'), 'Histórico', 'historico')
    + link('#/favoritos', ico('favorito'), 'Favoritos', 'favoritos')
    + link('#/download', ico('baixar'), 'Baixar', 'download')
    + '<hr><h2 class="so-largo">Módulos</h2>';
  for (const m of curso.modulos) {
    const total = m.secoes.length, ok = m.secoes.filter((s) => concluida(s.numero)).length;
    const primeira = m.secoes.find((s) => !concluida(s.numero)) || m.secoes[0];
    const ativo = atual.startsWith('aula/') && m.secoes.some((s) => `aula/${s.numero}` === atual);
    h += `<a href="#/aula/${esc(primeira.numero)}" ${ativo ? 'aria-current="page"' : ''} title="${esc(m.titulo)}"><span class="num">${esc(m.numero)}</span><span class="so-largo">${esc(m.titulo)}</span><span class="mod-prog so-largo">${ok}/${total}</span></a>`;
  }
  h += `<hr><a href="#/privacidade" ${atual === 'privacidade' ? 'aria-current="page"' : ''}>${ico('privacidade')}<span>Privacidade</span></a>`
    + `<a href="#" data-atalhos>${ico('teclado')}<span>Atalhos</span></a>`
    + `<p class="so-largo nota-lateral">${feitos} de ${aulas.length} aulas concluídas.<br>O progresso fica só neste navegador.</p>`;
  const nav = $('#lateral');
  nav.innerHTML = h;
  nav.querySelector('[data-atalhos]').addEventListener('click', (e) => { e.preventDefault(); mostrarAtalhos(); });
}

// ---------------------------------------------------------------------------------------------------------------
// Cartões
// ---------------------------------------------------------------------------------------------------------------
function miniatura(a, imagem = a.miniatura) {
  const info = estado.aulas[a.numero] || {};
  const f = fracao(a.numero);
  return `<span class="thumb">${imagem ? `<img src="${esc(imagem)}" alt="" loading="lazy">` : `<span class="sem-video">${esc(a.numero)}</span>`}`
    + (concluida(a.numero) ? `<span class="selo">${ico('ok')}Concluída</span>` : '')
    + (info.dur ? `<span class="dur">${tempo(info.dur)}</span>` : (a.video ? '' : '<span class="dur">Texto</span>'))
    + (f > 0 && f < 1 ? `<span class="visto"><i style="width:${(f * 100).toFixed(1)}%"></i></span>` : '')
    + '</span>';
}
function cartao(a) {
  const destino = a.video ? `#/aula/${a.numero}` : `#/aula/${a.numero}/texto`;
  return `<a class="cartao-aula" href="${destino}">${miniatura(a)}<h3><span class="num">${esc(a.numero)}</span><span>${esc(a.titulo)}</span></h3>`
    + `<p>${esc(a.modulo.titulo)}${a.emConstrucao ? ' · texto em construção' : ''}</p></a>`;
}
// Estilos inline via atributo style são bloqueados pela CSP (style-src 'self'): as larguras vão por JavaScript.
function aplicarLarguras(raiz) {
  raiz.querySelectorAll('[style]').forEach((el) => {
    const m = /width:([\d.]+)%/.exec(el.getAttribute('style'));
    el.removeAttribute('style');
    if (m) el.style.width = `${m[1]}%`;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Início
// ---------------------------------------------------------------------------------------------------------------
function paginaInicio(main) {
  document.title = 'Circuit Manager · Aprender';
  const feitos = aulas.filter((a) => concluida(a.numero)).length;
  const emAndamento = aulas.filter((a) => estado.aulas[a.numero]?.quando && !concluida(a.numero))
    .sort((x, y) => estado.aulas[y.numero].quando - estado.aulas[x.numero].quando);
  const proxima = emAndamento[0] || aulas.find((a) => !concluida(a.numero)) || aulas[0];
  const pct = aulas.length ? Math.round((feitos / aulas.length) * 100) : 0;
  let h = '<p class="sobre">Circuit Manager</p><h1 class="titulo-pag">Aprenda no seu ritmo</h1>'
    + '<p class="sub-pag">Cada aula tem o vídeo e o passo a passo escrito. Escolha o que preferir: o seu progresso fica guardado neste navegador.</p>';
  if (proxima) {
    const comecou = !!estado.aulas[proxima.numero]?.quando;
    h += `<section class="destaque"><a href="#/aula/${esc(proxima.numero)}${proxima.video ? '' : '/texto'}" aria-label="${esc(proxima.titulo)}">${miniatura(proxima, proxima.capa)}</a><div>`
      + `<p class="sobre">${comecou ? 'Continue de onde parou' : feitos ? 'Próxima aula' : 'Comece por aqui'}</p>`
      + `<h2>${esc(proxima.numero)} · ${esc(proxima.titulo)}</h2><p>${esc(proxima.modulo.titulo)}</p>`
      + `<div class="barra-geral" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso no curso"><i style="width:${pct}%"></i></div>`
      + `<p>${feitos} de ${aulas.length} aulas concluídas (${pct}%)</p>`
      + `<div class="pilulas">${proxima.video ? `<a class="btn btn-pri" href="#/aula/${esc(proxima.numero)}">${ico('video')}${comecou ? 'Continuar o vídeo' : 'Assistir'}</a>` : ''}`
      + `<a class="btn btn-sec" href="#/aula/${esc(proxima.numero)}/texto">${ico('texto')}Ler o passo a passo</a></div></div></section>`;
  }
  for (const m of curso.modulos) {
    const ok = m.secoes.filter((s) => concluida(s.numero)).length;
    h += `<section class="modulo"><div class="modulo-cab"><h2>${esc(m.numero)}. ${esc(m.titulo)}</h2><span>${ok} de ${m.secoes.length} concluídas</span></div>`
      + `<div class="grade">${m.secoes.map((s) => cartao(porNumero.get(s.numero))).join('')}</div></section>`;
  }
  main.innerHTML = h;
  aplicarLarguras(main);
}

function paginaLista(main, titulo, sub, lista, comLimpar) {
  document.title = `${titulo} · Circuit Manager`;
  main.innerHTML = `<h1 class="titulo-pag">${esc(titulo)}</h1><p class="sub-pag">${esc(sub)}</p>`
    + (lista.length ? `<div class="grade">${lista.map(cartao).join('')}</div>` : '<p class="vazio">Nada por aqui ainda.</p>')
    + (comLimpar && lista.length ? '<p><button class="btn btn-sec" type="button" data-limpar>Apagar o histórico e o progresso</button></p>' : '');
  aplicarLarguras(main);
  main.querySelector('[data-limpar]')?.addEventListener('click', () => {
    if (!confirm('Apagar o histórico e o progresso de todas as aulas neste navegador?')) return;
    estado.aulas = {};
    salvar();
    rotear();
  });
}

function paginaAvulsa(main, pagina) {
  document.title = `${pagina.titulo} · Circuit Manager`;
  main.innerHTML = `<article class="texto"><h1 class="titulo-pag">${esc(pagina.titulo)}</h1>${pagina.html}</article>`;
  ligarImagens(main);
}

// ---------------------------------------------------------------------------------------------------------------
// Busca
// ---------------------------------------------------------------------------------------------------------------
function normalizar(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
function paginaBusca(main, q) {
  document.title = `${q} · Pesquisa · Circuit Manager`;
  const termos = normalizar(q).split(/\s+/).filter(Boolean);
  const pontuar = (a) => {
    const titulo = normalizar(`${a.numero} ${a.titulo} ${a.modulo.titulo}`), corpo = normalizar(a.texto);
    let p = 0;
    for (const t of termos) {
      if (titulo.includes(t)) p += 5;
      else if (corpo.includes(t)) p += 1;
      else return 0;
    }
    return p;
  };
  const achados = termos.length ? aulas.map((a) => [a, pontuar(a)]).filter(([, p]) => p > 0).sort((x, y) => y[1] - x[1]).map(([a]) => a) : [];
  const trecho = (a) => {
    const plano = a.texto || '', norm = normalizar(plano);
    const i = Math.max(0, norm.indexOf(termos[0] || '') - 60);
    let t = esc(plano.slice(i, i + 220)) + (plano.length > i + 220 ? '…' : '');
    for (const termo of termos) {
      t = t.replace(new RegExp(termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => `<mark>${m}</mark>`);
    }
    return (i > 0 ? '…' : '') + t;
  };
  main.innerHTML = `<h1 class="titulo-pag">Resultados para “${esc(q)}”</h1>`
    + (achados.length
      ? achados.map((a) => `<a class="resultado" href="#/aula/${esc(a.numero)}${a.video ? '' : '/texto'}">${miniatura(a)}<div><h3>${esc(a.numero)} · ${esc(a.titulo)}</h3><p>${esc(a.modulo.titulo)}</p><p>${trecho(a)}</p></div></a>`).join('')
      : '<p class="vazio">Nenhuma aula encontrada. Tente outras palavras.</p>');
  aplicarLarguras(main);
}

// ---------------------------------------------------------------------------------------------------------------
// Aula: vídeo ou passo a passo
// ---------------------------------------------------------------------------------------------------------------
// escolhida: a pessoa chegou aqui por um clique no site (não abriu o endereço direto nem só redesenhou a página).
function paginaAula(main, a, modo, escolhida) {
  if (modo === 'video' && !a.video) modo = 'texto';
  document.title = `${a.numero} ${a.titulo} · Circuit Manager`;
  tocar(a.numero);
  const i = aulas.indexOf(a);
  const seguintes = aulas.slice(i + 1).concat(aulas.slice(0, i));
  const fav = estado.favoritos.includes(a.numero);
  const info = aula(a.numero);
  main.innerHTML = `<div class="assistir"><div class="principal">`
    + `<div class="abas" role="tablist" aria-label="Formato da aula">`
    + `<button type="button" role="tab" aria-selected="${modo === 'video'}" data-modo="video" ${a.video ? '' : 'disabled title="Vídeo ainda não disponível"'}>${ico('video')}Vídeo</button>`
    + `<button type="button" role="tab" aria-selected="${modo === 'texto'}" data-modo="texto">${ico('texto')}Passo a passo</button></div>`
    + `<div id="area"></div>`
    + `<h1 class="aula-titulo">${esc(a.numero)} · ${esc(a.titulo)}</h1>`
    + `<div class="aula-info"><span class="meta">${esc(a.modulo.numero)}. ${esc(a.modulo.titulo)} · aula ${i + 1} de ${aulas.length}</span><div class="pilulas">`
    + `<button class="pilula feito" type="button" aria-pressed="${concluida(a.numero)}" data-concluir>${ico('ok')}<span>${concluida(a.numero) ? 'Concluída' : 'Marcar como concluída'}</span></button>`
    + `<button class="pilula" type="button" aria-pressed="${fav}" data-favorito>${ico('favorito')}<span>${fav ? 'Nos favoritos' : 'Ver depois'}</span></button>`
    + (i > 0 ? `<a class="pilula" href="#/aula/${esc(aulas[i - 1].numero)}${modo === 'texto' ? '/texto' : ''}">‹ Anterior</a>` : '')
    + (i < aulas.length - 1 ? `<a class="pilula" href="#/aula/${esc(aulas[i + 1].numero)}${modo === 'texto' ? '/texto' : ''}">Próxima ›</a>` : '')
    + `</div></div>`
    + (a.capitulos.length ? `<div class="caixa"><h3>Nesta aula</h3><ul class="capitulos">${a.capitulos.map((c) => `<li><a href="#/aula/${esc(a.numero)}/texto" data-ir="${esc(c.id)}">${esc(c.titulo)}</a></li>`).join('')}</ul></div>` : '')
    + `<div class="caixa notas"><h3><label for="nota">Minhas anotações</label></h3><textarea id="nota" placeholder="Escreva aqui o que quiser lembrar desta aula.">${esc(estado.notas[a.numero] || '')}</textarea><small>Ficam só neste navegador.</small></div>`
    + `</div><aside class="a-seguir" aria-label="A seguir"><h2>A seguir</h2>`
    + `<div class="auto"><span id="auto-rot">Reprodução automática</span><button class="chave" type="button" role="switch" aria-labelledby="auto-rot" aria-checked="${estado.prefs.autoplay}" data-auto></button></div>`
    + seguintes.map((s) => `<a class="item-lista" href="#/aula/${esc(s.numero)}${s.video ? '' : '/texto'}">${miniatura(s)}<div><b>${esc(s.numero)} · ${esc(s.titulo)}</b><span>${esc(s.modulo.titulo)}</span></div></a>`).join('')
    + `</aside></div>`;
  aplicarLarguras(main);

  const area = $('#area', main);
  if (modo === 'video') {
    playerAtual = new Player(area, a, seguintes.find((s) => s.video));
    // Se o navegador não deixar tocar com som, o vídeo fica parado com o botão grande.
    if (escolhida && estado.prefs.autoplay) playerAtual.v.play().catch(() => {});
  } else {
    area.innerHTML = (a.emConstrucao ? `<div class="construcao">${ico('aviso')}<div><b>Texto em construção.</b> ${a.video ? 'O vídeo desta aula já mostra o passo a passo completo.' : 'Volte em breve.'}</div></div>` : '')
      + `<article class="texto">${a.html || ''}</article>`
      + `<div class="fim-leitura"><button class="btn btn-pri" type="button" data-lido>${ico('ok')}${info.lido ? 'Lido' : 'Terminei de ler'}</button>`
      + (seguintes[0] ? `<a class="btn btn-sec" href="#/aula/${esc(seguintes[0].numero)}/texto">Próxima aula: ${esc(seguintes[0].titulo)} ›</a>` : '') + '</div>';
    ligarImagens(area);
    area.querySelector('[data-lido]').addEventListener('click', () => { info.lido = true; salvar(); avisar('Aula marcada como lida'); rotear(); });
  }

  main.querySelectorAll('[data-modo]').forEach((b) => b.addEventListener('click', () => {
    location.hash = `#/aula/${a.numero}${b.dataset.modo === 'texto' ? '/texto' : ''}`;
  }));
  main.querySelector('[data-concluir]').addEventListener('click', () => {
    const feito = concluida(a.numero);
    info.visto = !feito; info.lido = !feito;
    if (feito) info.pos = 0;
    salvar();
    avisar(feito ? 'Aula desmarcada' : 'Aula concluída');
    rotear();
  });
  main.querySelector('[data-favorito]').addEventListener('click', (e) => {
    const b = e.currentTarget, lista = estado.favoritos, pos = lista.indexOf(a.numero);
    if (pos >= 0) lista.splice(pos, 1); else lista.push(a.numero);
    salvar();
    const agora = pos < 0;
    b.setAttribute('aria-pressed', String(agora));
    b.querySelector('span').textContent = agora ? 'Nos favoritos' : 'Ver depois';
    avisar(agora ? 'Adicionada aos favoritos' : 'Removida dos favoritos');
  });
  main.querySelector('[data-auto]').addEventListener('click', (e) => {
    estado.prefs.autoplay = !estado.prefs.autoplay;
    e.currentTarget.setAttribute('aria-checked', String(estado.prefs.autoplay));
    salvar();
  });
  main.querySelector('#nota').addEventListener('input', (e) => {
    const t = e.target.value;
    if (t.trim()) estado.notas[a.numero] = t; else delete estado.notas[a.numero];
    salvar();
  });
  main.querySelectorAll('[data-ir]').forEach((l) => l.addEventListener('click', (e) => {
    if (modo !== 'texto') return;
    e.preventDefault();
    document.getElementById(l.dataset.ir)?.scrollIntoView({ behavior: 'smooth' });
  }));
  if (modo === 'texto') {
    // Ao chegar ao fim do texto, a aula conta como lida.
    const fim = area.querySelector('.fim-leitura');
    const obs = new IntersectionObserver((itens) => {
      if (itens.some((x) => x.isIntersecting) && !info.lido && (a.html || '').length > 400) {
        info.lido = true; salvar(); obs.disconnect();
      }
    });
    obs.observe(fim);
  }
}

function ligarImagens(raiz) {
  raiz.querySelectorAll('.texto img').forEach((img) => {
    const area = areaDestacada(img);
    if (!area) { img.addEventListener('click', () => ampliar(img)); return; }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'print';
    b.setAttribute('aria-label', `${img.alt}. Ver a tela inteira`);
    img.replaceWith(b);
    b.append(cenaDestacada(img, area, true));
    b.insertAdjacentHTML('beforeend', '<span class="ver-inteira" aria-hidden="true">Ver a tela inteira</span>');
    b.addEventListener('click', () => ampliar(img, area));
  });
}
function ampliar(img, area) {
  const d = document.createElement('dialog');
  d.className = 'dialogo zoom';
  const copia = document.createElement('img');
  copia.src = img.getAttribute('src');
  copia.alt = img.alt;
  if (area) {
    const p = document.createElement('div');
    p.className = 'print';
    p.append(cenaDestacada(copia, area, false));
    d.append(p);
  } else d.append(copia);
  d.addEventListener('click', () => d.close());
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}
// Área a destacar, do título da imagem ("zoom: x, y, largura, altura", em frações da tela). O título sai: não é uma dica.
function areaDestacada(img) {
  const m = /^\s*zoom\s*:\s*(.+)$/.exec(img.title);
  if (!m) return null;
  img.removeAttribute('title');
  const [x, y, w, h] = m[1].split(/[,; ]+/).filter(Boolean).map(Number);
  return [x, y, w, h].every(Number.isFinite) && w > 0 && h > 0 ? { x, y, w, h } : null;
}
// O print com a moldura na área e, se pedido, aproximado como no fim do passo no vídeo (mesma conta de Gerar-Video.ps1).
function cenaDestacada(img, { x, y, w, h }, aproximar) {
  const cena = document.createElement('span'), moldura = document.createElement('span');
  cena.className = 'cena';
  moldura.className = 'moldura';
  Object.assign(moldura.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
  cena.append(img, moldura);
  const z = aproximar ? Math.max(1, Math.min(2.2, 0.8 / w, 0.8 / h)) : 1;
  const inicio = (centro) => Math.min(1 - 1 / z, Math.max(0, centro - 0.5 / z));
  cena.style.transform = `scale(${z}) translate(${-inicio(x + w / 2) * 100}%, ${-inicio(y + h / 2) * 100}%)`;
  return cena;
}

// ---------------------------------------------------------------------------------------------------------------
// Atalhos
// ---------------------------------------------------------------------------------------------------------------
const LISTA_ATALHOS = [
  ['Espaço ou K', 'Reproduzir / pausar'], ['J / L', 'Voltar / avançar 10 segundos'], ['← / →', 'Voltar / avançar 5 segundos'],
  ['↑ / ↓', 'Volume'], ['M', 'Sem som'], ['F', 'Tela cheia'], ['T', 'Modo cinema'], ['I', 'Imagem sobre imagem'],
  ['C', 'Legendas'], ['< / >', 'Velocidade'], ['0 a 9', 'Ir para 0% a 90% do vídeo'], ['Shift + N / Shift + P', 'Próxima / aula anterior'],
  ['/', 'Pesquisar'], ['?', 'Esta lista de atalhos'],
];
function mostrarAtalhos() {
  const d = document.createElement('dialog');
  d.className = 'dialogo';
  d.innerHTML = `<div class="cab"><h2>Atalhos do teclado</h2><button class="ico-btn" type="button" aria-label="Fechar">✕</button></div><table>${LISTA_ATALHOS.map(([k, t]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(t)}</td></tr>`).join('')}</table>`;
  d.querySelector('button').addEventListener('click', () => d.close());
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}
function atalhosGerais(e) {
  const alvo = e.target;
  if (alvo.closest && alvo.closest('input, textarea, select, [contenteditable]')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); $('#busca').focus(); return; }
  if (e.key === '?') { e.preventDefault(); mostrarAtalhos(); return; }
  const rota = location.hash.match(/^#\/aula\/([^/?]+)/);
  if (rota && e.shiftKey && (e.key === 'N' || e.key === 'P')) {
    const i = aulas.indexOf(porNumero.get(rota[1]));
    const alvoAula = aulas[i + (e.key === 'N' ? 1 : -1)];
    if (alvoAula) location.hash = `#/aula/${alvoAula.numero}`;
    return;
  }
  if (playerAtual) playerAtual.tecla(e);
}

// ---------------------------------------------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------------------------------------------
const SVG_PLAY = '<svg class="cheio" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
const SVG_PAUSA = '<svg class="cheio" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
const SVG = {
  som: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  mudo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9 5 6m0-6-5 6"/></svg>',
  proximo: '<svg class="cheio" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14l9-7zM16 5h2v14h-2z"/></svg>',
  legenda: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 10.5a2 2 0 1 0 0 3M16 10.5a2 2 0 1 0 0 3"/></svg>',
  config: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  pip: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11" width="7" height="6" rx="1"/></svg>',
  teatro: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="7" width="20" height="10" rx="2"/></svg>',
  cheia: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  sair: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
};
const VELOCIDADES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

class Player {
  constructor(area, a, proxima) {
    this.a = a;
    this.proxima = proxima;
    this.info = aula(a.numero);
    area.innerHTML = `<div class="player parado" tabindex="0" aria-label="Vídeo: ${esc(a.titulo)}">`
      + `<video preload="metadata" playsinline ${a.capa ? `poster="${esc(a.capa)}"` : ''}><source src="${esc(a.video)}" type="video/mp4">`
      + (a.legenda ? `<track kind="subtitles" srclang="pt-BR" label="Português" src="${esc(a.legenda)}">` : '') + '</video>'
      + `<button class="grande" type="button" aria-label="Reproduzir">${SVG_PLAY}</button><div class="anuncio" aria-hidden="true"></div>`
      + `<div class="camada"><div class="trilha" role="slider" tabindex="0" aria-label="Posição do vídeo" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">`
      + `<div class="fundo"><div class="carregado"></div><div class="tocado"></div></div><div class="bolinha"></div><div class="dica"></div></div>`
      + `<div class="controles"><button type="button" data-c="tocar" aria-label="Reproduzir (K)">${SVG_PLAY}</button>`
      + (proxima ? `<button type="button" data-c="proximo" aria-label="Próxima aula (Shift+N)">${SVG.proximo}</button>` : '')
      + `<div class="volume"><button type="button" data-c="mudo" aria-label="Sem som (M)">${SVG.som}</button><input type="range" min="0" max="1" step="0.05" aria-label="Volume"></div>`
      + `<span class="tempo">0:00 / 0:00</span><span class="cap-atual"></span><span class="espaco"></span>`
      + (a.legenda ? `<button type="button" data-c="legenda" aria-label="Legendas (C)" aria-pressed="false">${SVG.legenda}</button>` : '')
      + `<button type="button" data-c="config" aria-label="Configurações" aria-haspopup="true">${SVG.config}</button>`
      + (document.pictureInPictureEnabled ? `<button type="button" data-c="pip" aria-label="Imagem sobre imagem (I)">${SVG.pip}</button>` : '')
      + `<button type="button" data-c="teatro" aria-label="Modo cinema (T)">${SVG.teatro}</button>`
      + `<button type="button" data-c="cheia" aria-label="Tela cheia (F)">${SVG.cheia}</button></div></div>`
      + `<div class="menu-player" role="menu"></div>`
      + `<div class="proximo"><div class="caixa-prox"></div></div></div>`;
    this.el = $('.player', area);
    this.v = $('video', this.el);
    this.trilha = $('.trilha', this.el);
    this.menu = $('.menu-player', this.el);
    this.ligar();
  }

  ligar() {
    const v = this.v, p = estado.prefs, el = this.el;
    v.playbackRate = p.velocidade;
    v.volume = p.volume;
    v.muted = p.mudo;
    $('.volume input', el).value = p.mudo ? 0 : p.volume;
    v.addEventListener('loadedmetadata', () => {
      this.info.dur = v.duration;
      salvar();
      if (this.info.pos && this.info.pos < v.duration - 5 && !this.info.visto) {
        v.currentTime = this.info.pos;
        this.anunciar(`Continuando de ${tempo(this.info.pos)}`);
      }
      this.marcarCapitulos();
      this.atualizar();
      if (p.legendas) this.legendas(true);
    });
    v.addEventListener('play', () => { el.classList.remove('parado'); this.icones(); this.esconderDepois(); });
    v.addEventListener('pause', () => { el.classList.add('parado'); this.icones(); this.guardarPosicao(); });
    v.addEventListener('timeupdate', () => { this.atualizar(); if (Math.floor(v.currentTime) % 5 === 0) this.guardarPosicao(); });
    v.addEventListener('progress', () => this.atualizar());
    v.addEventListener('volumechange', () => {
      p.volume = v.volume; p.mudo = v.muted; salvar();
      $('[data-c=mudo]', el).innerHTML = v.muted || v.volume === 0 ? SVG.mudo : SVG.som;
      $('.volume input', el).value = v.muted ? 0 : v.volume;
    });
    v.addEventListener('ended', () => this.terminou());
    v.addEventListener('click', () => this.alternar());
    v.addEventListener('dblclick', () => this.telaCheia());
    $('.grande', el).addEventListener('click', () => this.alternar());
    el.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); this.comando(b.dataset.c); }));
    $('.volume input', el).addEventListener('input', (e) => { v.volume = +e.target.value; v.muted = v.volume === 0; });
    el.addEventListener('mousemove', () => this.mostrarControles());
    el.addEventListener('mouseleave', () => { if (!v.paused) el.classList.remove('ativo'); });
    document.addEventListener('fullscreenchange', this.aoTelaCheia = () => {
      $('[data-c=cheia]', el).innerHTML = document.fullscreenElement === el ? SVG.sair : SVG.cheia;
    });
    // Trilha: clicar, arrastar e ver o tempo ao passar o mouse
    const posicao = (e) => {
      const r = this.trilha.getBoundingClientRect();
      return Math.min(1, Math.max(0, ((e.clientX ?? 0) - r.left) / r.width));
    };
    this.trilha.addEventListener('pointerdown', (e) => {
      this.trilha.setPointerCapture(e.pointerId);
      this.trilha.classList.add('arrastando');
      v.currentTime = posicao(e) * (v.duration || 0);
    });
    this.trilha.addEventListener('pointermove', (e) => {
      const f = posicao(e), dica = $('.dica', this.trilha);
      const cap = this.capituloEm(f * (v.duration || 0));
      dica.textContent = tempo(f * (v.duration || 0)) + (cap ? ` · ${cap.titulo}` : '');
      dica.style.left = `${f * 100}%`;
      if (this.trilha.classList.contains('arrastando')) v.currentTime = f * (v.duration || 0);
    });
    this.trilha.addEventListener('pointerup', () => this.trilha.classList.remove('arrastando'));
    this.trilha.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); this.pular(e.key === 'ArrowLeft' ? -5 : 5); }
    });
    document.addEventListener('click', this.fecharMenu = (e) => { if (!this.menu.contains(e.target)) this.menu.classList.remove('aberto'); });
  }

  // Capítulos do vídeo (cabeçalho "capitulos" da página): marcas na trilha e nome do trecho atual
  marcarCapitulos() {
    const caps = this.a.capitulosVideo || [];
    const fundo = $('.fundo', this.trilha);
    for (const c of caps.slice(1)) {
      const m = document.createElement('span');
      m.className = 'marca-cap';
      m.style.left = `${(c.inicio / this.v.duration) * 100}%`;
      fundo.append(m);
    }
  }
  capituloEm(t) { return (this.a.capitulosVideo || []).filter((c) => c.inicio <= t).pop(); }

  atualizar() {
    const v = this.v, d = v.duration || 0;
    const f = d ? v.currentTime / d : 0;
    $('.tocado', this.trilha).style.width = `${f * 100}%`;
    $('.bolinha', this.trilha).style.left = `${f * 100}%`;
    if (v.buffered.length && d) $('.carregado', this.trilha).style.width = `${(v.buffered.end(v.buffered.length - 1) / d) * 100}%`;
    this.trilha.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    this.trilha.setAttribute('aria-valuetext', `${tempo(v.currentTime)} de ${tempo(d)}`);
    $('.tempo', this.el).textContent = `${tempo(v.currentTime)} / ${tempo(d)}`;
    const cap = this.capituloEm(v.currentTime);
    $('.cap-atual', this.el).textContent = cap ? `· ${cap.titulo}` : '';
    if (d && f >= VISTO && !this.info.visto) {
      this.info.visto = true;
      salvar();
      avisar('Aula concluída');
      const b = document.querySelector('[data-concluir]');
      if (b) { b.setAttribute('aria-pressed', 'true'); b.querySelector('span').textContent = 'Concluída'; }
    }
  }
  guardarPosicao() { this.info.pos = this.v.currentTime; this.info.quando = Date.now(); salvar(); }
  icones() {
    const tocando = !this.v.paused;
    const b = $('[data-c=tocar]', this.el);
    b.innerHTML = tocando ? SVG_PAUSA : SVG_PLAY;
    b.setAttribute('aria-label', tocando ? 'Pausar (K)' : 'Reproduzir (K)');
  }
  mostrarControles() {
    this.el.classList.add('ativo');
    this.el.classList.remove('oculto-cursor');
    this.esconderDepois();
  }
  esconderDepois() {
    clearTimeout(this.tEsconder);
    this.tEsconder = setTimeout(() => {
      if (!this.v.paused && !this.menu.classList.contains('aberto')) { this.el.classList.remove('ativo'); this.el.classList.add('oculto-cursor'); }
    }, 2600);
  }
  anunciar(texto) {
    const el = $('.anuncio', this.el);
    el.textContent = texto;
    el.classList.add('mostrar');
    clearTimeout(this.tAnuncio);
    this.tAnuncio = setTimeout(() => el.classList.remove('mostrar'), 700);
  }
  alternar() {
    if (this.v.paused) this.v.play().catch(() => {}); else this.v.pause();
    this.cancelarProximo();
  }
  pular(s) {
    this.v.currentTime = Math.min(this.v.duration || 0, Math.max(0, this.v.currentTime + s));
    this.anunciar(`${s > 0 ? '+' : '−'}${Math.abs(s)} s`);
    this.mostrarControles();
  }
  velocidade(passo) {
    const i = VELOCIDADES.indexOf(this.v.playbackRate);
    const nova = VELOCIDADES[Math.min(VELOCIDADES.length - 1, Math.max(0, (i < 0 ? 3 : i) + passo))];
    this.definirVelocidade(nova);
  }
  definirVelocidade(nova) {
    this.v.playbackRate = nova;
    estado.prefs.velocidade = nova;
    salvar();
    this.anunciar(`${String(nova).replace('.', ',')}×`);
  }
  legendas(ligar) {
    const t = this.v.textTracks[0];
    if (!t) return;
    t.mode = ligar ? 'showing' : 'hidden';
    estado.prefs.legendas = ligar;
    salvar();
    $('[data-c=legenda]', this.el)?.setAttribute('aria-pressed', String(ligar));
  }
  telaCheia() {
    if (document.fullscreenElement) document.exitFullscreen();
    else this.el.requestFullscreen?.();
  }
  comando(c) {
    const v = this.v;
    if (c === 'tocar') this.alternar();
    else if (c === 'proximo' && this.proxima) location.hash = `#/aula/${this.proxima.numero}`;
    else if (c === 'mudo') v.muted = !v.muted;
    else if (c === 'legenda') this.legendas(!estado.prefs.legendas);
    else if (c === 'pip') (document.pictureInPictureElement ? document.exitPictureInPicture() : v.requestPictureInPicture()).catch(() => {});
    else if (c === 'teatro') {
      const ligado = document.body.classList.toggle('teatro');
      $('[data-c=teatro]', this.el).setAttribute('aria-pressed', String(ligado));
    } else if (c === 'cheia') this.telaCheia();
    else if (c === 'config') this.abrirMenu();
  }
  abrirMenu() {
    if (this.menu.classList.toggle('aberto')) {
      const atual = this.v.playbackRate;
      this.menu.innerHTML = '<h4>Velocidade</h4>' + VELOCIDADES.map((s) => `<button type="button" role="menuitemradio" aria-checked="${s === atual}" data-vel="${s}">${s === 1 ? 'Normal' : String(s).replace('.', ',') + '×'}</button>`).join('')
        + ((this.a.capitulosVideo || []).length ? '<h4>Capítulos</h4>' + this.a.capitulosVideo.map((c) => `<button type="button" role="menuitem" data-ir="${c.inicio}">${esc(c.titulo)}<span>${tempo(c.inicio)}</span></button>`).join('') : '');
      this.menu.querySelectorAll('[data-vel]').forEach((b) => b.addEventListener('click', () => { this.definirVelocidade(+b.dataset.vel); this.menu.classList.remove('aberto'); }));
      this.menu.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => { this.v.currentTime = +b.dataset.ir; this.menu.classList.remove('aberto'); }));
    }
  }
  terminou() {
    this.info.visto = true;
    this.info.pos = 0;
    salvar();
    if (!this.proxima || !estado.prefs.autoplay) return;
    const caixa = $('.proximo', this.el);
    let resta = ESPERA_PROXIMO;
    $('.caixa-prox', caixa).innerHTML = `<small>A seguir em</small><div class="contador">${resta}</div><h3>${esc(this.proxima.numero)} · ${esc(this.proxima.titulo)}</h3>`
      + `<div class="pilulas centro"><button class="btn btn-sec" type="button" data-cancelar>Cancelar</button><a class="btn btn-pri" href="#/aula/${esc(this.proxima.numero)}">Assistir agora</a></div>`;
    caixa.classList.add('mostrar');
    $('[data-cancelar]', caixa).addEventListener('click', () => this.cancelarProximo());
    this.tProximo = setInterval(() => {
      resta -= 1;
      $('.contador', caixa).textContent = String(resta);
      if (resta <= 0) { this.cancelarProximo(); location.hash = `#/aula/${this.proxima.numero}`; }
    }, 1000);
  }
  cancelarProximo() {
    clearInterval(this.tProximo);
    $('.proximo', this.el)?.classList.remove('mostrar');
  }
  tecla(e) {
    const v = this.v, k = e.key;
    const mapa = {
      ' ': () => this.alternar(), k: () => this.alternar(), K: () => this.alternar(),
      j: () => this.pular(-10), J: () => this.pular(-10), l: () => this.pular(10), L: () => this.pular(10),
      ArrowLeft: () => this.pular(-5), ArrowRight: () => this.pular(5),
      ArrowUp: () => { v.muted = false; v.volume = Math.min(1, v.volume + 0.05); this.anunciar(`Volume ${Math.round(v.volume * 100)}%`); },
      ArrowDown: () => { v.volume = Math.max(0, v.volume - 0.05); this.anunciar(`Volume ${Math.round(v.volume * 100)}%`); },
      m: () => this.comando('mudo'), M: () => this.comando('mudo'),
      f: () => this.telaCheia(), F: () => this.telaCheia(),
      t: () => this.comando('teatro'), T: () => this.comando('teatro'),
      i: () => this.comando('pip'), I: () => this.comando('pip'),
      c: () => this.comando('legenda'), C: () => this.comando('legenda'),
      '<': () => this.velocidade(-1), '>': () => this.velocidade(1), ',': () => this.velocidade(-1), '.': () => this.velocidade(1),
      Home: () => { v.currentTime = 0; }, End: () => { v.currentTime = v.duration || 0; },
    };
    if (/^[0-9]$/.test(k)) { e.preventDefault(); v.currentTime = (v.duration || 0) * (+k / 10); this.mostrarControles(); return; }
    if (k in mapa) {
      // Espaço em botões e links continua ativando o próprio botão.
      if (k === ' ' && e.target.closest && e.target.closest('button, a, [role=slider]')) return;
      e.preventDefault();
      mapa[k]();
      this.mostrarControles();
    }
  }
  destruir() {
    this.guardarPosicao();
    this.cancelarProximo();
    clearTimeout(this.tEsconder);
    document.removeEventListener('fullscreenchange', this.aoTelaCheia);
    document.removeEventListener('click', this.fecharMenu);
    if (document.pictureInPictureElement === this.v) document.exitPictureInPicture().catch(() => {});
    this.v.pause();
    this.v.removeAttribute('src');
    this.v.load();
  }
}

iniciar();
