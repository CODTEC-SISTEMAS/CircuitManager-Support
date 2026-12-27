// Tela do editor de sugestões. As aulas vêm de aulas.json (gerar.py); a leitura e a escrita do Markdown, de guia.js.
'use strict';
const $ = id => document.getElementById(id);
const CHAVE = 'cm-sugestoes-v1';
const LIMITE_URL = 7500;                                 // o GitHub recusa endereços com mais de ~8 mil caracteres
let config = null, aula = null, pagina = null, passoDoPrint = null;

const rascunhos = (() => { try { return JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch { return {}; } })();
function el(tag, props = {}, ...filhos) { const e = Object.assign(document.createElement(tag), props); e.append(...filhos); return e; }

/* ---------- lista de aulas ---------- */
function mostrarAulas() {
  $('aulas').replaceChildren();
  let modulo = null;
  for (const a of config.aulas) {
    if (a.modulo !== modulo) $('aulas').append(el('h2', { textContent: modulo = a.modulo }));
    const b = el('button', { type: 'button', textContent: `${a.numero}  ${a.titulo}`, className: rascunhos[a.numero] ? 'rascunho' : '', onclick: () => abrir(a) });
    if (rascunhos[a.numero]) b.title = 'Tem mudanças ainda não enviadas';
    b.setAttribute('aria-current', a === aula);
    $('aulas').append(b);
  }
}

function abrir(a) {
  aula = a;
  const r = rascunhos[a.numero];
  // O rascunho guarda o texto de onde partiu: se o site mudou depois, quem junta as duas versões é o workflow.
  pagina = Guia.ler(r?.original ?? a.texto);
  if (r) pagina.secoes = r.secoes;
  location.hash = a.numero;
  mostrarPagina(); mostrarAulas();
  $('pagina').scrollTop = 0;
}

/* ---------- página ---------- */
function campo(valor, rotulo, aoMudar) {
  const t = el('textarea', { value: valor, spellcheck: true });
  t.setAttribute('aria-label', rotulo);
  t.oninput = () => { aoMudar(t.value); guardar(); };
  t.onkeydown = e => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'b' || t.selectionStart === t.selectionEnd) return;
    e.preventDefault();
    t.setRangeText(`**${t.value.slice(t.selectionStart, t.selectionEnd)}**`, t.selectionStart, t.selectionEnd, 'select');
    t.oninput();
  };
  return t;
}

function miniatura(print) {
  if (!print) return el('button', { type: 'button', className: 'print sem', textContent: 'Sem print. Clique para escolher.' });
  const b = el('button', { type: 'button', className: 'print', title: print.descricao }, el('img', { src: '../imagens/telas/' + print.nome, alt: print.descricao, loading: 'lazy' }));
  if (print.zoom) {
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), r = document.createElementNS(ns, 'rect');
    ['x', 'y', 'width', 'height'].forEach((n, i) => r.setAttribute(n, print.zoom[i] * 100 + '%'));
    svg.append(r); b.append(svg);
  }
  return b;
}

function mostrarPagina() {
  const m = $('pagina');
  m.replaceChildren(el('h2', { textContent: `${aula.numero}  ${aula.titulo}` }));
  for (const s of pagina.secoes) {
    m.append(el('h3', { textContent: s.titulo }));
    if (s.tipo === 'texto') { m.append(campo(s.texto, s.titulo, v => { s.texto = v; })); continue; }
    const inserir = i => el('button', { type: 'button', className: 'inserir', textContent: '+ Acrescentar passo aqui', onclick: () => {
      s.passos.splice(i, 0, { bruto: null, texto: '', print: null }); redesenhar(i);
    } });
    const mover = (i, d) => { const [p] = s.passos.splice(i, 1); s.passos.splice(i + d, 0, p); redesenhar(i + d); };
    m.append(inserir(0));
    s.passos.forEach((p, i) => {
      const botao = (textContent, onclick, disabled = false) => el('button', { type: 'button', textContent, onclick, disabled });
      const foto = miniatura(p.print);
      foto.onclick = () => escolherPrint(p, i);
      const cartao = el('section', { className: 'passo' }, el('b', { textContent: i + 1 }),
        el('div', {}, campo(p.texto, `Texto do passo ${i + 1}`, v => { p.texto = v; }),
          el('div', { className: 'acoes' }, botao('↑ Subir', () => mover(i, -1), i === 0), botao('↓ Descer', () => mover(i, 1), i === s.passos.length - 1),
            botao('Remover passo', () => { s.passos.splice(i, 1); redesenhar(Math.max(0, i - 1)); }, s.passos.length === 1))),
        el('div', { className: 'lado' }, foto, el('div', { className: 'acoes' }, botao(p.print ? 'Trocar print ou área' : 'Escolher print', () => escolherPrint(p, i)),
          ...(p.print ? [botao('Tirar print', () => { p.print = null; redesenhar(i); })] : []))));
      cartao.passo = p;
      m.append(cartao, inserir(i + 1));
    });
  }
  atualizar();
}

function redesenhar(foco) {
  const topo = $('pagina').scrollTop;
  guardar(); mostrarPagina();
  $('pagina').scrollTop = topo;
  document.querySelectorAll('.passo')[foco]?.querySelector('textarea').focus({ preventScroll: true });
}

function guardar() {
  if (Guia.mudancas(pagina).length) rascunhos[aula.numero] = { original: pagina.original, blob: rascunhos[aula.numero]?.blob || aula.blob, secoes: pagina.secoes };
  else delete rascunhos[aula.numero];
  try { localStorage.setItem(CHAVE, JSON.stringify(rascunhos)); $('salvo').textContent = rascunhos[aula.numero] ? 'Guardado neste navegador' : ''; }
  catch { $('salvo').textContent = 'Não foi possível guardar: envie antes de fechar'; }
  atualizar();
}

function atualizar() {
  const n = Guia.mudancas(pagina).length;
  $('rodape').hidden = false;
  $('contagem').textContent = n === 0 ? 'Nenhuma mudança nesta aula' : n === 1 ? '1 mudança nesta aula' : `${n} mudanças nesta aula`;
  $('revisar').disabled = $('desfazer').disabled = n === 0;
  document.querySelectorAll('.passo').forEach(c => c.classList.toggle('mudou', Guia.passoMudou(c.passo)));
  [...$('aulas').querySelectorAll('button')].forEach((b, i) => { b.className = rascunhos[config.aulas[i].numero] ? 'rascunho' : ''; });
}

let confirmar = null;
$('desfazer').onclick = () => {
  if (!confirmar) {
    $('desfazer').textContent = 'Clique de novo para descartar';
    confirmar = setTimeout(() => { confirmar = null; $('desfazer').textContent = 'Descartar mudanças'; }, 4000);
    return;
  }
  clearTimeout(confirmar); confirmar = null; $('desfazer').textContent = 'Descartar mudanças';
  descartar();
};
function descartar() {
  delete rascunhos[aula.numero];
  localStorage.setItem(CHAVE, JSON.stringify(rascunhos));
  $('salvo').textContent = '';
  abrir(aula);
}

/* ---------- prints: o Destacar-Print.html dentro de uma janela ---------- */
function escolherPrint(p, i) {
  passoDoPrint = { p, i };
  const linha = p.print ? Guia.escreverPrint(p.print) : '';
  $('quadroPrints').src = 'Destacar-Print.html?' + new URLSearchParams({ linha, passo: i + 1, t: Date.now() });
  $('prints').showModal();
}
window.addEventListener('message', e => {
  if (e.origin !== location.origin || e.source !== $('quadroPrints').contentWindow || e.data?.tipo !== 'print' || !passoDoPrint) return;
  const print = Guia.lerPrint(e.data.codigo);
  if (!print) return;
  passoDoPrint.p.print = print;
  $('prints').close();
  redesenhar(passoDoPrint.i);
});
$('fecharPrints').onclick = () => $('prints').close();
$('prints').onclose = () => { $('quadroPrints').src = 'about:blank'; };

/* ---------- envio ---------- */
async function compactar(texto) {
  const fluxo = new Blob([texto]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await new Response(fluxo).arrayBuffer());
  return btoa(Array.from(bytes, b => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

$('revisar').onclick = () => {
  const vazio = pagina.secoes.flatMap(s => s.passos || []).findIndex(p => !p.texto.trim());
  if (vazio >= 0) {
    $('contagem').textContent = `O passo ${vazio + 1} está sem texto. Escreva o texto ou remova o passo.`;
    document.querySelectorAll('.passo')[vazio].querySelector('textarea').focus();
    return;
  }
  $('lista').replaceChildren(...Guia.mudancas(pagina).map(textContent => el('li', { textContent })));
  $('colarAviso').hidden = $('depois').hidden = true;
  $('envio').showModal();
};

$('enviar').onclick = async () => {
  const dados = 'CMGUIA1:' + await compactar(JSON.stringify({ aula: aula.numero, base: rascunhos[aula.numero].blob, texto: Guia.escrever(pagina) }));
  const campos = { template: '4-sugestao-guia.yml', title: `[Guia] ${aula.numero} ${aula.titulo}`,
    mudancas: Guia.mudancas(pagina).map(m => '- ' + m).join('\n'), motivo: $('motivo').value.trim(), dados };
  const endereco = () => `https://github.com/${config.repositorio}/issues/new?` + new URLSearchParams(campos);
  let url = endereco();
  if (url.length > LIMITE_URL) {
    try { await navigator.clipboard.writeText(dados); }
    catch { $('colarAviso').textContent = 'Não consegui copiar os dados. Clique em Enviar de novo.'; $('colarAviso').hidden = false; return; }
    campos.dados = ''; url = endereco();
    $('colarAviso').hidden = false;
  }
  window.open(url, '_blank', 'noopener');
  $('depois').hidden = false;
};
$('enviado').onclick = () => { $('envio').close(); $('motivo').value = ''; descartar(); $('salvo').textContent = 'Sugestão enviada. Obrigado!'; };
$('fechar').onclick = () => $('envio').close();
$('ajudaBtn').onclick = () => $('ajuda').showModal();

/* ---------- início ---------- */
fetch('aulas.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(c => {
  config = c;
  mostrarAulas();
  const a = c.aulas.find(x => x.numero === location.hash.slice(1));
  if (a) abrir(a);
  if (!localStorage.getItem(CHAVE)) { localStorage.setItem(CHAVE, '{}'); $('ajuda').showModal(); }
}).catch(() => { $('pagina').textContent = 'Não foi possível carregar as aulas. Atualize a página.'; });
