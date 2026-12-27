// Lê uma página do guia (Markdown) em partes editáveis e a escreve de volta. O que não foi alterado sai idêntico,
// byte a byte: a revisão mostra só o que a pessoa mudou. Sem DOM, para poder ser testado no Node
// (node --test docs-site/testes/guia.test.js).
'use strict';
const Guia = (() => {
  const PASTA = '../../imagens/telas/';
  const LARGURA = 120;
  const PASSO = /^\s{0,3}\d+\.\s+/;                     // o mesmo critério do Gerar-Video.ps1
  const IMAGEM = /!\[([^\]]*)\]\(\s*([^)\s]*imagens\/telas\/([^)\s]+))(?:\s+"([^"]*)")?\s*\)/;

  /* ---------- parágrafos: uma linha só na tela, quebrados em 120 colunas no arquivo ---------- */
  const especial = l => /^\s*([|#>]|!!!|\?\?\?|===|```|<|!\[)/.test(l) || /^\s{4,}/.test(l);
  const item = l => /^\s*([-*+]|\d+\.)\s/.test(l);

  function juntar(texto) {
    const saida = [];
    for (const l of texto.split('\n')) {
      const antes = saida.at(-1);
      const continua = antes?.trim() && l.trim() && !especial(l) && !item(l) && !especial(antes) && !/ {2}$/.test(antes);
      if (continua) saida[saida.length - 1] = antes.trimEnd() + ' ' + l.trim();
      else saida.push(l);
    }
    return saida.join('\n');
  }

  function quebrar(texto, largura = LARGURA) {
    return texto.split('\n').flatMap(l => {
      if (l.length <= largura || especial(l)) return [l];
      const recuo = ' '.repeat(l.match(/^\s*(?:(?:[-*+]|\d+\.)\s+)?/)[0].length);
      const fim = / {2}$/.test(l) ? '  ' : '';
      const linhas = [];
      let atual = l.match(/^\s*/)[0];
      for (const p of l.trim().split(/\s+/)) {
        // Uma linha não pode começar com "-", "1." ou "#": viraria lista ou título.
        const perigosa = /^([-*+>|]|\d+\.|#+)$/.test(p) || /^(!!!|\?\?\?|===|```|<|!\[|\||>)/.test(p);
        if (atual.trim() && atual.length + 1 + p.length > largura && !perigosa) { linhas.push(atual); atual = recuo + p; }
        else atual += (atual.trim() ? ' ' : '') + p;
      }
      linhas.push(atual + fim);
      return linhas;
    }).join('\n');
  }

  /* ---------- prints ---------- */
  function lerPrint(linha) {
    const m = linha.match(IMAGEM);
    if (!m) return null;
    const v = (m[4] || '').replace(/^\s*zoom\s*:/, '').split(/[,; ]+/).filter(Boolean).map(Number);
    const zoom = /^\s*zoom\s*:/.test(m[4] || '') && v.length === 4 && v.every(Number.isFinite) ? v : null;
    return { nome: m[3], zoom, descricao: m[1] };
  }
  const numero = v => (Math.round(v * 1000) / 1000).toFixed(3).replace(/0$/, '');
  const escreverPrint = p => `![${p.descricao.replace(/[\[\]\n]/g, '').trim() || 'Print da tela'}](${PASTA}${p.nome}${p.zoom ? ` "zoom: ${p.zoom.map(numero).join(', ')}"` : ''})`;

  /* ---------- passos ---------- */
  function lerPasso(bruto) {
    const linhas = bruto.replace(/\s+$/, '').split('\n');
    linhas[0] = linhas[0].replace(PASSO, '');
    let print = null;
    const texto = [];
    for (let l of linhas.map((x, i) => i ? x.replace(/^ {1,4}/, '') : x)) {
      const p = !print && lerPrint(l);
      if (p) { print = p; l = l.replace(IMAGEM, '').trimEnd(); if (!l.trim()) continue; }
      texto.push(l);
    }
    return { bruto, texto: juntar(texto.join('\n')).replace(/\n{3,}/g, '\n\n').trim(), print };
  }
  const iguais = (a, b) => a.texto.trim() === b.texto.trim() && JSON.stringify(a.print) === JSON.stringify(b.print);
  const mudou = p => !p.bruto || !iguais(p, lerPasso(p.bruto));

  function escreverPasso(p, n) {
    if (!mudou(p)) return p.bruto.replace(/^(\s{0,3})\d+\./, `$1${n}.`);
    const linhas = quebrar(p.texto.trim(), LARGURA - 4).split('\n');
    let s = `${n}. ` + linhas.map((l, i) => i && l.trim() ? '    ' + l : l.trimStart()).join('\n');
    if (p.print) s += `\n\n    ${escreverPrint(p.print)}`;
    return s + '\n\n';
  }

  /* ---------- página ---------- */
  function ler(original) {
    const pedacos = original.split(/^(?=## )/m);
    const topo = original.startsWith('## ') ? '' : pedacos.shift();   // cabeçalho, título e o que vier antes da primeira seção
    const secoes = pedacos.map(bruto => {
      const fim = bruto.indexOf('\n') + 1 || bruto.length;
      const titulo = bruto.slice(3, fim).trim(), corpo = bruto.slice(fim);
      if (!/^passo a passo$/i.test(titulo)) return { tipo: 'texto', titulo, bruto, texto: juntar(corpo.trim()) };
      const linhas = corpo.split(/(?<=\n)/);
      const ultimo = linhas.findLastIndex(l => PASSO.test(l));
      const inicio = linhas.findIndex(l => PASSO.test(l));
      if (inicio < 0) return { tipo: 'texto', titulo, bruto, texto: juntar(corpo.trim()) };
      const brutos = [];
      let depois = linhas.length;
      for (let i = inicio; i < linhas.length; i++) {
        // Depois do último passo, um parágrafo sem recuo já não faz parte dele.
        if (i > ultimo && /^\S/.test(linhas[i]) && !linhas[i - 1].trim()) { depois = i; break; }
        if (PASSO.test(linhas[i])) brutos.push(linhas[i]); else brutos[brutos.length - 1] += linhas[i];
      }
      return { tipo: 'passos', titulo, bruto, antes: linhas.slice(0, inicio).join(''),
        passos: brutos.map(lerPasso), depois: linhas.slice(depois).join('') };
    });
    return { original, topo, secoes };
  }

  function secaoMudou(s) {
    if (s.tipo === 'texto') return s.texto.trim() !== juntar(s.bruto.slice(s.bruto.indexOf('\n') + 1 || s.bruto.length).trim());
    const antes = ler(s.bruto).secoes[0].passos;
    return antes.length !== s.passos.length || s.passos.some((p, i) => mudou(p) || p.bruto !== antes[i].bruto);
  }

  function escrever(pagina) {
    const partes = pagina.secoes.map(s => {
      if (!secaoMudou(s)) return s.bruto;
      const corpo = s.tipo === 'texto' ? quebrar(s.texto.trim())
        : (s.antes.trim() ? s.antes.trim() + '\n\n' : '') + s.passos.map((p, i) => escreverPasso(p, i + 1)).map(x => /\n$/.test(x) ? x : x + '\n').join('').trimEnd()
          + (s.depois.trim() ? '\n\n' + s.depois.trim() : '');
      // O espaço no fim da seção fica como estava: não aparece como mudança na revisão.
      return `## ${s.titulo}\n\n${corpo}${s.bruto.match(/\s*$/)[0] || '\n\n'}`;
    });
    const texto = pagina.topo + partes.join('');
    return texto === pagina.original ? texto : texto.trimEnd() + '\n';
  }

  /* ---------- resumo do que mudou, em português ---------- */
  function mudancas(pagina) {
    const lista = [];
    for (const s of pagina.secoes) {
      if (!secaoMudou(s)) continue;
      if (s.tipo === 'texto') { lista.push(`Texto de “${s.titulo}” alterado`); continue; }
      const antes = ler(s.bruto).secoes[0].passos;
      s.passos.forEach((p, i) => {
        const n = i + 1;
        if (!p.bruto) { lista.push(`Passo ${n}: novo${p.print ? `, com o print ${p.print.nome}` : ''}`); return; }
        const velho = lerPasso(p.bruto);
        if (p.texto.trim() !== velho.texto) lista.push(`Passo ${n}: texto alterado`);
        if (JSON.stringify(p.print) !== JSON.stringify(velho.print)) {
          lista.push(`Passo ${n}: ` + (!p.print ? 'print retirado' : !velho.print ? `print novo (${p.print.nome})`
            : p.print.nome !== velho.print.nome ? `print trocado por ${p.print.nome}`
            : JSON.stringify(p.print.zoom) !== JSON.stringify(velho.print.zoom) ? 'área destacada alterada' : 'descrição do print alterada'));
        }
      });
      const restantes = s.passos.filter(p => p.bruto).map(p => p.bruto);
      const saiu = antes.filter(a => !restantes.includes(a.bruto)).length;
      if (saiu) lista.push(saiu === 1 ? '1 passo removido' : `${saiu} passos removidos`);
      const ordem = antes.map(a => a.bruto).filter(b => restantes.includes(b));
      if (ordem.some((b, i) => b !== restantes[i])) lista.push('Ordem dos passos alterada');
    }
    return lista;
  }

  return { ler, escrever, mudancas, passoMudou: mudou, lerPrint, escreverPrint, PASTA };
})();
if (typeof module !== 'undefined') module.exports = Guia;
