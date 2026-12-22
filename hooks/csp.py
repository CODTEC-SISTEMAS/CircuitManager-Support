"""Política de segurança (CSP) de cada página, numa tag <meta>.

O GitHub Pages não deixa configurar cabeçalhos (o web.config do site antigo, no IIS, não vale lá): a política vai na
própria página. O tema traz alguns scripts embutidos na página; em vez de liberar qualquer script embutido
('unsafe-inline'), este gancho calcula o hash de cada um e libera só esses. Tudo o mais vem do próprio site.
"""
import base64
import hashlib
import re

_SCRIPT_EMBUTIDO = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", re.S | re.I)


def on_post_page(output, page, config, **kwargs):
    hashes = sorted({
        "'sha256-" + base64.b64encode(hashlib.sha256(m.group(1).encode("utf-8")).digest()).decode() + "'"
        for m in _SCRIPT_EMBUTIDO.finditer(output)
    })
    politica = "; ".join([
        "default-src 'self'",
        "script-src 'self' " + " ".join(hashes),
        # O tema usa atributos style (barra de progresso da busca, ícones).
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "media-src 'self'",
        "font-src 'self'",
        "connect-src 'self'",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'none'",
    ])
    meta = f'<meta http-equiv="Content-Security-Policy" content="{politica}">'
    # Antes de qualquer script: logo depois do charset.
    return re.sub(r"(<meta charset=[^>]*>)", r"\1" + meta.replace("\\", "\\\\"), output, count=1)
