// node --test docs-site/testes/guia.test.js
'use strict';
const test = require('node:test'), assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path');
const Guia = require('../app/editor/guia.js');
const raiz = path.join(__dirname, '../docs/guia');
const paginas = fs.readdirSync(raiz, { recursive: true }).filter(f => f.endsWith('.md'))
  .map(f => [f, fs.readFileSync(path.join(raiz, f), 'utf8').replace(/\r\n/g, '\n')]);
const passos = p => p.secoes.find(s => s.tipo === 'passos')?.passos;
const contar = t => (t.split(/^## Passo a passo\s*$/m)[1]?.split(/^## /m)[0].match(/^\s{0,3}\d+\.\s+/gm) || []).length;

test('abrir e gravar sem mudar nada devolve o arquivo idêntico', () => {
  assert.ok(paginas.length >= 23);
  for (const [nome, t] of paginas) {
    const p = Guia.ler(t);
    assert.strictEqual(Guia.escrever(p), t, nome);
    assert.deepStrictEqual(Guia.mudancas(p), [], nome);
    assert.strictEqual(passos(p)?.length || 0, contar(t), nome);
  }
});

test('mudar um passo só mexe nas linhas dele', () => {
  for (const [nome, t] of paginas) {
    const total = passos(Guia.ler(t))?.length || 0;
    for (let i = 0; i < total; i++) {
      const p = Guia.ler(t), alvo = passos(p)[i];
      const bruto = alvo.bruto;
      alvo.texto += ' Frase nova.';
      const novo = Guia.escrever(p), pos = t.indexOf(bruto);
      assert.ok(novo.startsWith(t.slice(0, pos).trimEnd()), `${nome} antes do passo ${i + 1}`);
      assert.ok(novo.trimEnd().endsWith(t.slice(pos + bruto.length).trim()), `${nome} depois do passo ${i + 1}`);
      const relido = passos(Guia.ler(novo));
      assert.strictEqual(relido.length, total);
      assert.strictEqual(relido[i].texto, alvo.texto, nome);
      assert.deepStrictEqual(relido[i].print, alvo.print);
      assert.deepStrictEqual(Guia.mudancas(p), [`Passo ${i + 1}: texto alterado`]);
    }
  }
});

test('acrescentar, mover e remover passos renumera', () => {
  const t = paginas.find(([n]) => n.includes('3.5-'))[1];
  const p = Guia.ler(t), lista = passos(p);
  lista.splice(1, 0, { bruto: null, texto: 'Passo novo.', print: { nome: 'completo/01-inicio.png', zoom: [0.1, 0.2, 0.3, 0.4], descricao: 'Início' } });
  lista.pop();
  const novo = Guia.escrever(p);
  assert.match(novo, /\n2\. Passo novo\.\n\n    !\[Início\]\(\.\.\/\.\.\/imagens\/telas\/completo\/01-inicio\.png "zoom: 0\.10, 0\.20, 0\.30, 0\.40"\)\n\n3\. /);
  assert.deepStrictEqual(Guia.mudancas(p), ['Passo 2: novo, com o print completo/01-inicio.png', '1 passo removido']);
  assert.match(novo, /\n\n## Conclusão\n/);
  const q = Guia.ler(t); passos(q).reverse();
  assert.ok(Guia.mudancas(q).includes('Ordem dos passos alterada'));
  assert.deepStrictEqual(passos(Guia.ler(Guia.escrever(q))).map(x => x.texto), passos(q).map(x => x.texto));
});

test('texto longo quebra sem criar lista nem perder tabelas', () => {
  const t = paginas.find(([n]) => n.includes('3.3-'))[1];
  const p = Guia.ler(t), s = p.secoes.find(x => x.titulo === 'Antes de começar');
  s.texto += '\n\n' + 'palavra '.repeat(14) + '- traço 12. número '.repeat(8);
  const novo = Guia.escrever(p), relido = Guia.ler(novo).secoes.find(x => x.titulo === s.titulo);
  assert.strictEqual(relido.texto, s.texto.trim());
  assert.match(novo, /\n\| \*\*Hourglass\*\* \|.*\|\n/);
});
