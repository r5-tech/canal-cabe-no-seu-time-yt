"""Gerador de sprites 64x64 parametrizado — Cabe No Seu Time.

Uso:  python gerar_sprite.py jogadores/nene.json saida/
Gera: <slug>_parado.png, <slug>_comemorando.png, <slug>_chutando.png (64x64, fundo transparente)
      <slug>_folha.png (as 3 poses ampliadas 8x, para revisão)
"""
import json, sys, os
from PIL import Image, ImageDraw, ImageFont

W = H = 64
OUTLINE = (12, 12, 14, 255)


def hexc(c):
    c = c.lstrip("#")
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4)) + (255,)


class Sprite:
    def __init__(self, p):
        self.p = p
        self.img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img)
        k = p["uniforme"]
        self.c = {
            "pele": hexc(p["pele"]), "pele_sombra": hexc(p["pele_sombra"]),
            "pele_luz": hexc(p.get("pele_luz", p["pele"])),
            "cabelo": hexc(p["cabelo"]), "barba": hexc(p.get("barba_cor", p["cabelo"])),
            "listra1": hexc(k["listra1"]), "listra2": hexc(k["listra2"]),
            "calcao": hexc(k["calcao"]), "meiao": hexc(k["meiao"]),
            "chuteira": hexc(k.get("chuteira", "#222222")),
            "escudo": hexc(k.get("escudo", "#c9a227")),
            "olho": (25, 18, 14, 255), "branco": (245, 245, 245, 255),
            "boca": (90, 30, 30, 255),
        }

    def mix(self, a, b, t):
        return tuple(int(a[i] * (1 - t) + b[i] * t) for i in range(3)) + (255,)

    def px(self, x, y, col):
        if 0 <= x < W and 0 <= y < H:
            self.img.putpixel((x, y), col)

    def get(self, x, y):
        return self.img.getpixel((x, y))

    def rect(self, x0, y0, x1, y1, col):
        self.d.rectangle([x0, y0, x1, y1], fill=col)

    # ---------- corpo ----------
    def camisa(self):
        c = self.c
        # tronco com ombros arredondados
        self.rect(21, 30, 42, 45, c["listra1"])
        for x in (21, 42):
            self.px(x, 30, (0, 0, 0, 0))
        # listras verticais de 3 px
        for x in range(21, 43):
            if ((x - 21) // 3) % 2 == 1:
                for y in range(30, 46):
                    if self.get(x, y)[3]:
                        self.px(x, y, c["listra2"])
        # gola em V
        for i in range(4):
            self.px(30 + i // 2 - 0, 30 + i, c["pele_sombra"]) if False else None
        for y, (a, b) in enumerate([(29, 34), (30, 33), (31, 32)], start=30):
            for x in range(a, b + 1):
                self.px(x, y, c["pele_sombra"])
        # "escudo" abstrato: borrão 3x3 no peito
        for x in range(36, 39):
            for y in range(33, 36):
                self.px(x, y, c["escudo"])
        # sombra lateral
        for y in range(31, 46):
            col = self.get(42, y)
            if col[3]:
                self.px(42, y, tuple(int(v * 0.75) for v in col[:3]) + (255,))

    def calcao(self):
        self.rect(22, 46, 41, 51, self.c["calcao"])
        self.rect(31, 50, 32, 51, (0, 0, 0, 0))

    def perna(self, x0, y_top=52, frente=0):
        """perna em pé; frente desloca a chuteira"""
        c = self.c
        self.rect(x0, y_top, x0 + 5, y_top + 2, c["pele"])
        self.rect(x0, y_top + 3, x0 + 5, y_top + 8, c["meiao"])
        self.rect(x0 + frente, y_top + 9, x0 + 6 + frente, y_top + 11, c["chuteira"])

    def braco_baixo(self, lado):
        c = self.c
        x0 = 17 if lado == "e" else 43
        self.rect(x0, 31, x0 + 3, 36, c["listra2"])
        self.rect(x0, 37, x0 + 3, 43, c["pele"])
        self.rect(x0, 44, x0 + 3, 46, c["pele_sombra"])

    def braco_linha(self, ombro, mao, w=4):
        """braço em diagonal: metade manga, metade pele, mão no fim"""
        c = self.c
        mx = (ombro[0] + mao[0]) // 2
        my = (ombro[1] + mao[1]) // 2
        self.d.line([ombro, (mx, my)], fill=c["listra2"], width=w)
        self.d.line([(mx, my), mao], fill=c["pele"], width=w - 1)
        self.d.ellipse([mao[0] - 2, mao[1] - 2, mao[0] + 2, mao[1] + 2], fill=c["pele_sombra"])

    # ---------- cabeça ----------
    def cabeca(self, boca="fechada"):
        c, p = self.c, self.p
        # pescoço
        self.rect(28, 26, 35, 30, c["pele_sombra"])
        # orelhas
        self.rect(18, 14, 20, 19, c["pele_sombra"])
        self.rect(43, 14, 45, 19, c["pele_sombra"])
        # crânio / rosto
        self.d.ellipse([19, 2, 44, 28], fill=c["pele"])
        # sombra lado direito
        for y in range(2, 29):
            for x in range(39, 45):
                if self.get(x, y) == c["pele"]:
                    self.px(x, y, c["pele_sombra"])
        # brilho testa
        for x, y in [(25, 8), (26, 8), (26, 7)]:
            self.px(x, y, c["pele_luz"])

        self.cabelo(p.get("cabelo_estilo", "raspado"))
        self.barba(p.get("barba_estilo", "rala"))

        # sobrancelhas
        for x in list(range(24, 29)) + list(range(35, 40)):
            self.px(x, 13, c["cabelo"])
        # olhos 2x3 com brilho
        for ex in (25, 36):
            self.rect(ex, 15, ex + 2, 17, c["olho"])
            self.px(ex, 15, c["branco"])
        # nariz
        self.px(31, 19, c["pele_sombra"]); self.px(32, 20, c["pele_sombra"])
        self.px(30, 20, c["pele_sombra"])
        # boca
        if boca == "aberta":
            self.rect(29, 22, 34, 25, c["boca"])
            for x in range(30, 34):
                self.px(x, 22, c["branco"])
        else:
            for x in range(29, 35):
                self.px(x, 23, c["boca"])

    def cabelo(self, estilo):
        c = self.c
        if estilo == "careca":
            return
        if estilo == "ondulado":
            estilo = "alto"
        topo = {"raspado": 9, "curto": 10, "alto": 8}[estilo]
        for y in range(0, topo + 1):
            for x in range(17, 47):
                if self.get(x, y)[3]:
                    col = c["cabelo"]
                    if estilo == "raspado" and y > 3:
                        col = self.mix(c["pele"], c["cabelo"], 0.72)  # cabelo de máquina
                    if estilo == "raspado" and (x * 7 + y * 3) % 11 == 0:
                        col = c["cabelo"]
                    self.px(x, y, col)
        if estilo == "alto":
            self.d.ellipse([20, 0, 43, 9], fill=c["cabelo"])
        # costeletas
        for y in range(topo, 16):
            for x in (19, 20, 21, 42, 43, 44):
                if self.get(x, y)[3] and self.get(x, y) != c["pele_sombra"] or x in (21, 42):
                    if self.get(x, y)[3]:
                        self.px(x, y, self.mix(c["pele"], c["cabelo"], 0.72) if estilo == "raspado" else c["cabelo"])
        # entradas (calvície frontal) opcional
        if self.p.get("entradas"):
            for x, y in [(24, topo), (25, topo), (24, topo - 1), (38, topo), (39, topo), (39, topo - 1)]:
                self.px(x, y, c["pele"])

    def barba(self, estilo):
        c = self.c
        if estilo == "nenhuma":
            return
        for y in range(19, 29):
            for x in range(19, 45):
                col = self.get(x, y)
                if col not in (c["pele"], c["pele_sombra"]):
                    continue
                if y < 21 and not (x < 24 or x > 39):
                    continue  # bochechas livres no alto
                if 28 <= x <= 35 and 22 <= y <= 24 and estilo != "cheia":
                    continue  # em volta da boca
                if estilo == "rala":
                    self.px(x, y, self.mix(col, c["barba"], 0.55))
                    continue
                if estilo == "cavanhaque" and not (27 <= x <= 36):
                    continue
                self.px(x, y, c["barba"])
        # bigode
        if estilo in ("cheia", "cavanhaque", "rala"):
            for x in range(29, 35):
                self.px(x, 21, c["barba"] if estilo != "rala" else self.mix(c["pele"], c["barba"], 0.7))
        # fios grisalhos
        for (x, y) in self.p.get("grisalho_px", []):
            self.px(x, y, (150, 150, 150, 255))

    # ---------- acabamento ----------
    def contorno(self):
        src = self.img.copy()
        for y in range(H):
            for x in range(W):
                if src.getpixel((x, y))[3]:
                    continue
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < W and 0 <= ny < H and src.getpixel((nx, ny))[3]:
                        self.img.putpixel((x, y), OUTLINE)
                        break


def bola(s, cx, cy):
    s.d.ellipse([cx - 4, cy - 4, cx + 4, cy + 4], fill=(245, 245, 245, 255))
    for x, y in [(cx, cy), (cx - 1, cy), (cx, cy - 1), (cx - 1, cy - 1), (cx + 3, cy - 2), (cx - 3, cy + 2), (cx + 2, cy + 3)]:
        s.px(x, y, (30, 30, 30, 255))


def pose_parado(p):
    s = Sprite(p)
    s.perna(24); s.perna(34, frente=1)
    s.calcao(); s.camisa()
    s.braco_baixo("e"); s.braco_baixo("d")
    s.cabeca()
    s.contorno()
    return s.img


def pose_comemorando(p):
    s = Sprite(p)
    s.perna(24); s.perna(34, frente=1)
    s.calcao(); s.camisa()
    s.braco_linha((21, 32), (7, 12))
    s.braco_linha((42, 32), (56, 12))
    s.cabeca(boca="aberta")
    s.contorno()
    return s.img


def pose_chutando(p):
    s = Sprite(p)
    c = s.c
    s.perna(23, frente=-1)  # perna de apoio
    # perna de chute estendida para a frente
    s.d.line([(37, 51), (44, 54)], fill=c["pele"], width=5)
    s.d.line([(44, 54), (51, 57)], fill=c["meiao"], width=5)
    s.d.line([(51, 58), (55, 59)], fill=c["chuteira"], width=4)
    s.calcao(); s.camisa()
    s.braco_linha((21, 32), (9, 26))   # braço de equilíbrio para trás
    s.braco_linha((42, 33), (52, 40))  # braço à frente
    s.cabeca()
    bola(s, 58, 54)
    s.contorno()
    return s.img


POSES = {"parado": pose_parado, "comemorando": pose_comemorando, "chutando": pose_chutando}


def folha(imgs, nome, escala=8):
    pad = 24
    w = len(imgs) * (W * escala + pad) + pad
    h = H * escala + pad * 2 + 40
    sheet = Image.new("RGBA", (w, h), (46, 125, 50, 255))
    d = ImageDraw.Draw(sheet)
    # gramado listrado
    for i in range(0, w, 64):
        if (i // 64) % 2:
            d.rectangle([i, 0, i + 63, h], fill=(56, 142, 60, 255))
    try:
        f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 22)
    except OSError:
        f = ImageFont.load_default()
    for i, (pose, im) in enumerate(imgs):
        x = pad + i * (W * escala + pad)
        sheet.alpha_composite(im.resize((W * escala, H * escala), Image.NEAREST), (x, pad))
        d.text((x, pad + H * escala + 8), f"{nome} — {pose}", fill="white", font=f)
    return sheet


def main():
    cfg_path, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    p = json.load(open(cfg_path, encoding="utf-8"))
    slug = p["slug"]
    imgs = []
    for nome, fn in POSES.items():
        im = fn(p)
        im.save(os.path.join(out, f"{slug}_{nome}.png"))
        imgs.append((nome, im))
    folha(imgs, p["nome"]).save(os.path.join(out, f"{slug}_folha.png"))
    print("ok:", out)


if __name__ == "__main__":
    main()
