"""Arte "quadrinho" do jogador redesenhada por IA (Gemini / Nano Banana).

Diferente do quadrinho.py (filtro), aqui a foto serve só de REFERÊNCIA DE ROSTO:
a IA desenha uma cena nova na pose padrão do canal (busto de frente, braços cruzados),
com camisa lisa na cor da série, sem escudo nem patrocinador. Depois o fundo cinza sai com o Pillow (sem rembg).

Uso (na VPS, com GEMINI_API_KEY no ambiente):
  python3 tools/arte/quadrinho_ia.py foto1.jpg [foto2.jpg ...] -o saida.png --cor "#FF8A3D" [--estilo-ref estilo.png]
--estilo-ref: uma ilustração no estilo desejado (fica só na VPS, ex. data/arte/estilo.png). A IA copia o traço
dela, não a pessoa nem a roupa.
Modelo: GEMINI_IMAGE_MODEL (padrão gemini-2.5-flash-image; troque pelo id do Nano Banana mais novo).
Saída: PNG transparente para o campo `arte` da ficha. Código 2 = o modelo recusou ou não devolveu
imagem (o pipeline cai na pixel art).
"""
import argparse
import base64
import json
import mimetypes
import os
import sys
import urllib.error
import urllib.request

API = "https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent"

PROMPT = """Redraw the person in the reference photo(s) as an ORIGINAL comic-book illustration.
Use the photos ONLY to capture the person's likeness, and keep it faithful:
- face shape, eyes, nose, mouth, skin tone, tattoos that show on the neck or face
- the EXACT hairstyle: same length, texture, volume, direction it is combed and color (do not make it curlier, shorter or neater)
- the same beard and mustache shape
- facial expression: {expressao}
Do NOT copy the photo's pose, angle, framing, lighting, clothes or background.

New scene, always the same for this channel:
- head-and-shoulders bust down to mid-chest, facing the camera straight on, arms crossed, with the expression described above
- plain football jersey in solid color {cor} with a simple V collar; NO crest, NO logo, NO sponsor, NO text, NO numbers, NO stripes
- bold black ink outlines, flat cel shading with 2-3 tones, saturated colors, modern sports comic style
- flat solid light gray background (#DDDDDD), nothing else in the background
- the whole head and shoulders inside the frame, centered
"""

PROMPT_ESTILO = """
The LAST image is a STYLE REFERENCE only: match its art style exactly (line weight, cartoon proportions,
shading, color treatment, level of detail). Do NOT copy anything else from it: not the face, hair, skin tone,
clothes or background of the person in it. The face must be the person from the reference photo(s).
"""


def gerar(fotos: list[str], cor: str, modelo: str, chave: str, estilo_ref: str | None = None, expressao: str = "serious, closed mouth") -> bytes:
    partes = [{"text": PROMPT.format(cor=cor, expressao=expressao) + (PROMPT_ESTILO if estilo_ref else "")}]
    for f in fotos + ([estilo_ref] if estilo_ref else []):
        mime = mimetypes.guess_type(f)[0] or "image/jpeg"
        with open(f, "rb") as fh:
            partes.append({"inline_data": {"mime_type": mime, "data": base64.b64encode(fh.read()).decode()}})
    corpo = {
        "contents": [{"parts": partes}],
        "generationConfig": {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": "3:4"}},
    }
    req = urllib.request.Request(
        API.format(modelo=modelo),
        data=json.dumps(corpo).encode(),
        headers={"Content-Type": "application/json", "x-goog-api-key": chave},
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            resp = json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f"erro da API ({e.code}): {e.read().decode()[:500]}")
    for cand in resp.get("candidates", []):
        for p in cand.get("content", {}).get("parts", []):
            dado = p.get("inlineData") or p.get("inline_data")
            if dado:
                return base64.b64decode(dado["data"])
    motivo = json.dumps(resp.get("promptFeedback") or [c.get("finishReason") for c in resp.get("candidates", [])])
    print(f"o modelo não devolveu imagem: {motivo}", file=sys.stderr)
    sys.exit(2)


def tirar_fundo(png: bytes, tolerancia: int = 28) -> bytes:
    """Tira o fundo cinza chapado que o prompt pede: preenche a partir das bordas e vira transparência.
    Só precisa do Pillow (apt install python3-pil), sem rembg nem modelo de recorte."""
    import io

    from PIL import Image, ImageDraw, ImageFilter

    im = Image.open(io.BytesIO(png)).convert("RGB")
    w, h = im.size
    marca = (255, 0, 255)
    m = im.copy()
    for x, y in [(0, 0), (w - 1, 0), (0, h // 2), (w - 1, h // 2), (w // 2, 0)]:
        if m.getpixel((x, y)) != marca:
            ImageDraw.floodfill(m, (x, y), marca, thresh=tolerancia)
    # máscara: 0 onde virou fundo; encolhe 1 px a borda e suaviza
    alfa = Image.frombytes("L", (w, h), bytes(0 if px == marca else 255 for px in m.getdata()))
    alfa = alfa.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
    out = im.convert("RGBA")
    out.putalpha(alfa)
    buf = io.BytesIO()
    out.save(buf, "PNG")
    return buf.getvalue()


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("fotos", nargs="+", help="1 a 3 fotos do jogador (só como referência de rosto)")
    ap.add_argument("-o", "--saida", required=True)
    ap.add_argument("--cor", default="#FF8A3D", help="cor da camisa (o acento da série)")
    ap.add_argument("--estilo-ref", help="ilustração de referência do traço (vai por último, só como estilo)")
    ap.add_argument("--expressao", default="serious, closed mouth", help='expressão do rosto (padrão: séria, como na maioria das fotos de apresentação). Ex.: "confident half smile"')
    ap.add_argument("--bruto", help="salva também a imagem crua da IA (com fundo), para revisar")
    a = ap.parse_args()

    chave = os.environ.get("GEMINI_API_KEY") or sys.exit("defina GEMINI_API_KEY")
    modelo = os.environ.get("GEMINI_IMAGE_MODEL", "gemini-2.5-flash-image")
    png = gerar(a.fotos, a.cor, modelo, chave, a.estilo_ref, a.expressao)
    if a.bruto:
        open(a.bruto, "wb").write(png)

    open(a.saida, "wb").write(tirar_fundo(png))
    print(a.saida)
