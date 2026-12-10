"""Arte "quadrinho" do jogador a partir de uma foto AUTORIZADA (veja tecnico/pedido-de-fotos-clubes.md).

Sem IA: recorta o fundo (rembg), suaviza a pele mantendo as bordas, reduz a paleta
(posterização por k-means) e desenha o contorno preto de nanquim. Roda na VPS, sem GPU.

Uso:  python3 tools/arte/quadrinho.py foto.jpg saida.png [--cores 7] [--traco 2]
Saída: PNG transparente, pronto para o campo `arte` da ficha (capa hero).
"""
import argparse

import cv2
import numpy as np
from rembg import new_session, remove

# modelo leve (~170 MB) feito para pessoas: o padrão do rembg tem 1 GB e não cabe folgado na VPS
SESSAO = None


def pele(bgr: np.ndarray) -> np.ndarray:
    """Máscara de pele (YCrCb), limpa e com buracos fechados."""
    ycc = cv2.cvtColor(bgr, cv2.COLOR_BGR2YCrCb)
    m = cv2.inRange(ycc, (40, 135, 85), (255, 180, 135))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    return cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8)) > 0


def uniforme_generico(chapado, bgr, mascara, gola, cor_hex):
    """Regra do canal: sem escudo nem patrocinador. Abaixo da gola, o que não é pele vira
    uma camisa lisa na cor da série, com duas tintas (luz e sombra) tiradas do brilho original."""
    h = chapado.shape[0]
    abaixo = np.zeros_like(mascara)
    abaixo[int(h * gola):] = True
    camisa = mascara & abaixo & ~pele(bgr)
    # fecha os buracos dos logos brancos que a detecção de pele deixou
    camisa = cv2.morphologyEx(camisa.astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8)) > 0
    camisa &= mascara & abaixo
    r, g, b = (int(cor_hex[i : i + 2], 16) for i in (1, 3, 5))
    luz = np.array([b, g, r], np.uint8)
    sombra = (luz * 0.62).astype(np.uint8)
    brilho = cv2.GaussianBlur(cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY), (0, 0), 25)
    limiar = np.median(brilho[camisa]) if camisa.any() else 128
    chapado[camisa & (brilho >= limiar * 0.8)] = luz
    chapado[camisa & (brilho < limiar * 0.8)] = sombra
    return camisa


def quadrinho(img_bgr: np.ndarray, cores: int, traco: int, gola: float | None = None, cor: str = "#FF8A3D") -> np.ndarray:
    # 1. recorte: o rembg devolve RGBA com o fundo transparente
    global SESSAO
    SESSAO = SESSAO or new_session("u2net_human_seg")
    rgba = remove(cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGBA), session=SESSAO)
    alfa = rgba[:, :, 3]
    bgr = cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGR)

    # trabalha numa largura fixa: o traço fica igual para qualquer foto
    escala = 1000 / bgr.shape[1]
    bgr = cv2.resize(bgr, None, fx=escala, fy=escala, interpolation=cv2.INTER_AREA)
    alfa = cv2.resize(alfa, None, fx=escala, fy=escala, interpolation=cv2.INTER_AREA)

    # 2. pele lisa, bordas mantidas (bilateral repetido = "pintura")
    liso = bgr
    for _ in range(5):
        liso = cv2.bilateralFilter(liso, 9, 40, 9)

    # 3. poucas cores chapadas (k-means só nos pixels do jogador)
    mascara = alfa > 128
    px = liso[mascara].reshape(-1, 3).astype(np.float32)
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 1.0)
    _, rot, centros = cv2.kmeans(px, cores, None, crit, 3, cv2.KMEANS_PP_CENTERS)
    centros = centros.astype(np.uint8)
    # cores mais vivas, como tinta de quadrinho
    hsv = cv2.cvtColor(centros.reshape(-1, 1, 3), cv2.COLOR_BGR2HSV)
    hsv[:, :, 1] = np.clip(hsv[:, :, 1].astype(int) * 13 // 10, 0, 255)
    centros = cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR).reshape(-1, 3)
    chapado = np.zeros_like(liso)
    chapado[mascara] = centros[rot.flatten()]

    # 4. nanquim: bordas do original + contorno da silhueta
    cinza = cv2.medianBlur(cv2.cvtColor(liso, cv2.COLOR_BGR2GRAY), 7)
    bordas = cv2.adaptiveThreshold(cinza, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY, 15, 8)
    bordas = cv2.bitwise_not(bordas)
    # tira os pontinhos soltos (poros, barba rala): fica só traço de verdade
    n, rot_b, est, _ = cv2.connectedComponentsWithStats(bordas, 8)
    bordas = np.isin(rot_b, [i for i in range(1, n) if est[i, cv2.CC_STAT_AREA] >= 60]).astype(np.uint8) * 255
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (traco, traco))
    bordas = cv2.morphologyEx(bordas, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    bordas = cv2.dilate(bordas, k)
    silhueta = cv2.morphologyEx((mascara * 255).astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((traco * 3, traco * 3), np.uint8))
    if gola is not None:
        camisa = uniforme_generico(chapado, bgr, mascara, gola, cor)
        # apaga o traço das listras e dos logos dentro da camisa (fica só o contorno dela)
        miolo = cv2.erode(camisa.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
        bordas[miolo] = 0
        bordas = cv2.bitwise_or(bordas, cv2.morphologyEx(camisa.astype(np.uint8) * 255, cv2.MORPH_GRADIENT, k))
    tinta = cv2.bitwise_or(bordas, silhueta)
    chapado[tinta > 0] = (20, 15, 15)

    alfa_final = cv2.bitwise_or(alfa, silhueta)
    return np.dstack([chapado, alfa_final])


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("foto")
    ap.add_argument("saida")
    ap.add_argument("--cores", type=int, default=7)
    ap.add_argument("--traco", type=int, default=2)
    ap.add_argument("--gola", type=float, help="altura da gola (0 a 1): abaixo dela, a camisa vira lisa, sem escudo nem patrocinador")
    ap.add_argument("--cor", default="#FF8A3D", help="cor da camisa genérica (o acento da série)")
    a = ap.parse_args()
    img = cv2.imread(a.foto)
    if img is None:
        raise SystemExit(f"não consegui abrir {a.foto}")
    cv2.imwrite(a.saida, quadrinho(img, a.cores, a.traco, a.gola, a.cor))
    print(a.saida)
