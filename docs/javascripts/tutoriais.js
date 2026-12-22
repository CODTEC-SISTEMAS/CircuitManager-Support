// Tutoriais em vídeo: o mesmo player do site antigo (Web/Support/script.js). Monta o índice a partir de
// tutoriais.json, toca ./videos/<seção>.mp4 e liga cada vídeo à página do guia. Só age na página de tutoriais.
"use strict";

(function () {
  const raiz = document.getElementById("tutoriais");
  if (!raiz) return;

  const CHAVE_ULTIMA_SECAO = "circuitManager.tutorial.ultimaSecao";
  const indice = document.getElementById("indice-tutoriais");
  const video = document.getElementById("video-tutorial");
  const titulo = document.getElementById("titulo-video");
  const linkGuia = document.getElementById("link-guia");
  const aviso = document.getElementById("aviso-tutoriais");
  // A página fica em /tutoriais/: vídeos, imagens e guia ficam um nível acima.
  const base = "../";

  function selecionar(secao, botao, tocar) {
    video.src = `${base}videos/${encodeURIComponent(secao.numero)}.mp4`;
    video.poster = `${base}imagens/miniaturas/${encodeURIComponent(secao.numero)}.png`;
    titulo.textContent = `${secao.numero} — ${secao.titulo}`;
    if (secao.pagina) {
      linkGuia.href = base + secao.pagina;
      linkGuia.hidden = false;
    }
    localStorage.setItem(CHAVE_ULTIMA_SECAO, secao.numero);
    indice.querySelectorAll(".secao[aria-current]").forEach((b) => b.removeAttribute("aria-current"));
    botao.setAttribute("aria-current", "true");
    if (tocar) video.play().catch(() => { /* o navegador pode exigir um clique no player */ });
  }

  function criarSecao(secao) {
    const item = document.createElement("li");
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "secao";
    botao.dataset.numero = secao.numero;
    const miniatura = document.createElement("img");
    miniatura.src = `${base}imagens/miniaturas/${encodeURIComponent(secao.numero)}.png`;
    miniatura.alt = "";
    miniatura.loading = "lazy";
    const texto = document.createElement("span");
    texto.textContent = `${secao.numero} ${secao.titulo}`;
    botao.append(miniatura, texto);
    botao.addEventListener("click", () => selecionar(secao, botao, true));
    item.append(botao);
    return item;
  }

  function criarModulo(modulo) {
    const item = document.createElement("li");
    item.className = "modulo";
    const nome = document.createElement("h3");
    nome.textContent = modulo.titulo;
    const secoes = document.createElement("ol");
    modulo.secoes.forEach((secao) => secoes.append(criarSecao(secao)));
    item.append(nome, secoes);
    return item;
  }

  fetch(`${base}tutoriais.json`, { cache: "no-cache" })
    .then((resposta) => {
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
      return resposta.json();
    })
    .then((dados) => {
      indice.replaceChildren(...dados.modulos.map(criarModulo));
      const ultima = localStorage.getItem(CHAVE_ULTIMA_SECAO);
      const botao = ultima && indice.querySelector(`.secao[data-numero="${CSS.escape(ultima)}"]`);
      if (botao) {
        const secao = dados.modulos.flatMap((m) => m.secoes).find((s) => s.numero === ultima);
        selecionar(secao, botao, false);
      }
    })
    .catch((erro) => {
      aviso.textContent = "Não foi possível carregar a lista de tutoriais. Atualize a página.";
      aviso.hidden = false;
      console.error(erro);
    });
})();
