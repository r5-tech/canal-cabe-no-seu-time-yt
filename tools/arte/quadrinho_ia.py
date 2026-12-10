"""Arte "quadrinho" do jogador redesenhada por IA (Gemini / Nano Banana).

Diferente do quadrinho.py (filtro), aqui a foto serve só de REFERÊNCIA DE ROSTO:
a IA desenha uma cena nova na pose padrão do canal (busto de frente, braços cruzados),
com camisa lisa na cor da série, sem escudo nem patrocinador. Depois o fundo verde chapado sai com o Pillow (sem rembg).

Uso (na VPS, com GEMINI_API_KEY no ambiente):
  python3 tools/arte/quadrinho_ia.py foto1.jpg [foto2.jpg ...] -o saida.png --cor "#FF8A3D" [--estilo-ref estilo.png]
--estilo-ref: uma ilustração no estilo desejado (fica só na VPS, ex. data/arte/estilo.png). A IA copia o traço
dela, não a pessoa nem a roupa.
Modelo: GEMINI_IMAGE_MODEL (padrão gemini-nano-banana-3, o que deu o melhor resultado no teste; `--modelos` lista os ids).
Saída: PNG transparente para o campo `arte` da ficha. Código 3 = o modelo recusou ou não devolveu
imagem (o pipeline cai na pixel art).
"""
import argparse
import base64
import json
import mimetypes
import os
import sys
import http.client
import time
import urllib.error
import urllib.request

API = "https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent"
TENTATIVAS = 3
RECUSOU = 3  # código de saída quando a IA não devolve imagem (o 2 é do argparse)


def listar_modelos(chave: str) -> None:
    """Imprime os modelos da API que geram imagem (para achar o id certo do Nano Banana)."""
    url = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000"
    with urllib.request.urlopen(urllib.request.Request(url, headers={"x-goog-api-key": chave}), timeout=60) as r:
        for m in json.load(r).get("models", []):
            nome = m["name"].removeprefix("models/")
            if "image" in nome or "banana" in nome or "image" in m.get("description", "").lower():
                print(f"{nome}  ·  {m.get('displayName', '')}")

PROMPT = """Redraw the person in the reference photo(s) as an ORIGINAL stylized cartoon portrait.
Use the photos ONLY to capture the person's likeness, and keep it faithful:
- face shape, eyes, nose, mouth, skin tone, tattoos that show on the neck or face
- the EXACT hairstyle: same length, texture, volume, direction it is combed and color (do not make it curlier, shorter or neater)
- the same beard and mustache shape
- facial expression: {expressao}
Do NOT copy the photo's pose, angle, framing, lighting, clothes or background.

Composition, always the same for this channel:
- {pose}
- plain crew-neck football shirt in solid color {cor}; NO crest, NO logo, NO sponsor, NO text, NO numbers, NO stripes
- background: ONE flat solid color {fundo}, perfectly even, no gradient, no shadow, no shapes; it will be removed
- the whole head and shoulders inside the frame, centered
{estilo}"""

def fundo_para(cor: str) -> str:
    """Cor do fundo a recortar: verde de chroma, ou magenta quando a camisa é esverdeada (série verde)."""
    r, g, b = (int(cor.lstrip("#")[i : i + 2], 16) for i in (0, 2, 4))
    return "#FF00FF" if g > r and g > b else "#00B140"


POSES = {
    "busto": "head-and-shoulders portrait, cropped at the upper chest, head slightly turned 3/4 and seen a little from below, chin up, confident",
    "bracos": "bust down to mid-chest, facing the camera straight on, arms crossed",
}

# Estilo da referência do canal descrito em texto: sozinho já aproxima; com --estilo-ref, a imagem manda.
ESTILO_TEXTO = """
Art style (very important, this is what the channel looks like):
- modern vector cartoon portrait, like a polished digital caricature / animated series character
- bold, clean, dark outlines with varying thickness
- STRONG cel shading with hard-edged shadow shapes (not soft, not flat): deep shadows under the brow, nose, cheekbones and jaw
- dramatic colored lighting: warm orange key light from one side and a magenta/purple rim light on the other edge of the face, hair and shoulders
- rich, saturated colors, high contrast; slightly stylized proportions (defined jawline, strong brows, expressive eyes)
- NOT a coloring-book line drawing, NOT pale or washed-out colors, NOT realistic
"""

PROMPT_ESTILO = """
The LAST image is the STYLE REFERENCE: copy its art style as closely as possible (line weight, hard cel-shading shapes,
the colored orange/purple lighting on the skin, saturation, proportions, level of detail). Do NOT copy anything else
from it: not the face, hair, skin tone, clothes or background of the person in it.
The face must be the person from the reference photo(s).
"""


def recortar_rosto(foto: str, destino: str) -> str:
    """Corta a foto no rosto e na gola (sem o peito, onde ficam escudo e patrocinadores).
    Usa o detector de rostos do OpenCV; sem rosto detectado (ou sem OpenCV), devolve a foto inteira."""
    try:
        import cv2
    except ImportError:
        print("aviso: OpenCV não instalado; a foto vai inteira", file=sys.stderr)
        return foto
    img = cv2.imread(foto)
    if img is None:
        return foto
    cinza = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    detector = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    rostos = detector.detectMultiScale(cinza, scaleFactor=1.1, minNeighbors=6, minSize=(60, 60))
    if len(rostos) == 0:
        print("aviso: nenhum rosto detectado; a foto vai inteira", file=sys.stderr)
        return foto
    x, y, w, h = max(rostos, key=lambda r: r[2] * r[3])  # o maior rosto é o do jogador
    H, W = img.shape[:2]
    x0, x1 = max(0, int(x - 0.7 * w)), min(W, int(x + 1.7 * w))
    y0, y1 = max(0, int(y - 0.85 * h)), min(H, int(y + 1.45 * h))
    cv2.imwrite(destino, img[y0:y1, x0:x1], [cv2.IMWRITE_JPEG_QUALITY, 95])
    return destino


def gerar(fotos: list[str], cor: str, modelo: str, chave: str, estilo_ref: str | None = None, expressao: str = "serious, closed mouth", pose: str = "busto") -> bytes:
    texto = PROMPT.format(cor=cor, fundo=fundo_para(cor), expressao=expressao, pose=POSES[pose], estilo=ESTILO_TEXTO + (PROMPT_ESTILO if estilo_ref else ""))
    partes = [{"text": texto}]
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
    resp = None
    for tentativa in range(1, TENTATIVAS + 1):
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                resp = json.load(r)
            break
        except urllib.error.HTTPError as e:
            corpo_erro = e.read().decode()[:500]
            if e.code == 404:
                sys.exit(f"modelo '{modelo}' não existe nesta API (404). Veja os ids válidos com:\n  python3 {sys.argv[0]} --modelos")
            if e.code not in (429, 500, 502, 503, 504) or tentativa == TENTATIVAS:
                sys.exit(f"erro da API ({e.code}): {corpo_erro}")
            erro = f"HTTP {e.code}"
        except (ConnectionError, TimeoutError, urllib.error.URLError, http.client.HTTPException) as e:
            if tentativa == TENTATIVAS:
                sys.exit(f"a conexão com a API caiu {TENTATIVAS}x ({e!r}); tente de novo mais tarde")
            erro = repr(e)
        espera = 10 * tentativa
        print(f"tentativa {tentativa} falhou ({erro}); de novo em {espera} s", file=sys.stderr)
        time.sleep(espera)
    for cand in resp.get("candidates", []):
        for p in cand.get("content", {}).get("parts", []):
            dado = p.get("inlineData") or p.get("inline_data")
            if dado:
                return base64.b64decode(dado["data"])
    motivo = json.dumps(resp.get("promptFeedback") or [c.get("finishReason") for c in resp.get("candidates", [])])
    print(f"o modelo não devolveu imagem: {motivo}", file=sys.stderr)
    sys.exit(RECUSOU)


def tirar_fundo(png: bytes, tolerancia: int = 60) -> bytes:
    """Tira o fundo verde chapado que o prompt pede: preenche a partir das bordas e vira transparência.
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
    # tira o reflexo da cor do fundo que sobra no contorno (só numa faixa de poucos px na borda)
    fr, fg, fb = im.getpixel((0, 0))
    borda = alfa.filter(ImageFilter.MaxFilter(9)).load()
    dentro = alfa.filter(ImageFilter.MinFilter(9)).load()
    out = im.copy()
    px = out.load()
    verde = fg > fr and fg > fb
    for y in range(h):
        for x in range(w):
            if borda[x, y] and dentro[x, y] < 255:
                r, g, b = px[x, y]
                if verde and g > max(r, b):
                    px[x, y] = (r, max(r, b), b)
                elif not verde and min(r, b) > g:
                    px[x, y] = (min(r, g + (r - g) // 3), g, min(b, g + (b - g) // 3))
    out = out.convert("RGBA")
    out.putalpha(alfa)
    buf = io.BytesIO()
    out.save(buf, "PNG")
    return buf.getvalue()


if __name__ == "__main__":
    if "--modelos" in sys.argv:
        listar_modelos(os.environ.get("GEMINI_API_KEY") or sys.exit("defina GEMINI_API_KEY"))
        sys.exit(0)
    ap = argparse.ArgumentParser()
    ap.add_argument("fotos", nargs="+", help="1 a 3 fotos do jogador (só como referência de rosto)")
    ap.add_argument("-o", "--saida", required=True)
    ap.add_argument("--cor", default="#FF8A3D", help="cor da camisa (o acento da série)")
    ap.add_argument("--estilo-ref", help="ilustração de referência do traço (vai por último, só como estilo)")
    ap.add_argument("--expressao", default="serious, closed mouth", help='expressão do rosto (padrão: séria, como na maioria das fotos de apresentação). Ex.: "confident half smile"')
    ap.add_argument("--pose", choices=sorted(POSES), default="busto", help="busto (como a referência) ou bracos (braços cruzados)")
    ap.add_argument("--variacoes", type=int, default=1, help="quantas versões gerar (cada uma é uma chamada, ~US$ 0,04)")
    ap.add_argument("--recortar", action="store_true", help="corta cada foto no rosto e na gola antes de mandar (tira escudo e patrocínio)")
    ap.add_argument("--bruto", help="salva também a imagem crua da IA (com fundo), para revisar")
    a = ap.parse_args()

    chave = os.environ.get("GEMINI_API_KEY") or sys.exit("defina GEMINI_API_KEY")
    modelo = os.environ.get("GEMINI_IMAGE_MODEL") or "gemini-nano-banana-3"
    os.makedirs(os.path.dirname(os.path.abspath(a.saida)), exist_ok=True)
    if a.recortar:
        a.fotos = [recortar_rosto(f, f"{os.path.splitext(a.saida)[0]}.ref{i}.jpg") for i, f in enumerate(a.fotos, 1)]
    base, ext = os.path.splitext(a.saida)
    for i in range(1, a.variacoes + 1):
        sufixo = f"-{i}" if a.variacoes > 1 else ""
        png = gerar(a.fotos, a.cor, modelo, chave, a.estilo_ref, a.expressao, a.pose)
        if a.bruto:
            b, e = os.path.splitext(a.bruto)
            open(f"{b}{sufixo}{e}", "wb").write(png)
        open(f"{base}{sufixo}{ext}", "wb").write(tirar_fundo(png))
        print(f"{base}{sufixo}{ext}")
