"""Retrato vetorial geométrico (estilo pôster facetado) — Cabe No Seu Time.

Usa o mesmo JSON do sprite (+ campo opcional "fundo").
Uso:  python gerar_retrato.py jogadores/nene.json saida/
Gera: <slug>_retrato.svg e <slug>_retrato.png (1080x1920, formato Short)
"""
import json, sys, os, random, subprocess

W, H = 1080, 1920
CX = 540


def mir(pts):
    """espelha pontos no eixo central do rosto"""
    return [(2 * CX - x, y) for x, y in pts]


def poly(pts, fill, op=1.0, extra=""):
    p = " ".join(f"{x:.0f},{y:.0f}" for x, y in pts)
    o = f' fill-opacity="{op}"' if op < 1 else ""
    return f'<polygon points="{p}" fill="{fill}"{o} {extra}/>'


def mix(a, b, t):
    a, b = a.lstrip("#"), b.lstrip("#")
    ca = [int(a[i:i + 2], 16) for i in (0, 2, 4)]
    cb = [int(b[i:i + 2], 16) for i in (0, 2, 4)]
    return "#" + "".join(f"{int(ca[i] * (1 - t) + cb[i] * t):02x}" for i in range(3))


def fundo(cores, seed):
    base, claro, acento = cores
    rnd = random.Random(seed)
    out = [f'<rect width="{W}" height="{H}" fill="{base}"/>']
    # grande corte diagonal
    out.append(poly([(0, 0), (W, 0), (W, 520), (0, 1150)], mix(base, acento, 0.25)))
    # estilhaços saindo de um ponto fora da tela, à esquerda
    ox, oy = -300, 980
    for i in range(46):
        ang_y = rnd.uniform(-200, H + 200)
        larg = rnd.uniform(6, 60)
        comp = rnd.uniform(0.45, 1.15)
        tx = W * comp + 300
        ty = oy + (ang_y - oy) * comp
        cor = acento if rnd.random() < 0.6 else claro
        op = rnd.uniform(0.25, 0.95)
        out.append(poly([(ox, oy), (tx, ty - larg), (tx + rnd.uniform(-40, 40), ty + larg)], cor, round(op, 2)))
    # vinheta
    out.append(f'<rect width="{W}" height="{H}" fill="url(#vinheta)"/>')
    return "\n".join(out)


def camisa(p):
    k = p["uniforme"]
    l1, l2 = k["listra1"], k["listra2"]
    contorno = [(470, 1085), (300, 1130), (175, 1205), (115, 1360), (95, 1920),
                (985, 1920), (965, 1360), (905, 1205), (780, 1130), (610, 1085)]
    out = [f'<clipPath id="camisa"><polygon points="{" ".join(f"{x},{y}" for x, y in contorno)}"/></clipPath>',
           poly(contorno, l1), '<g clip-path="url(#camisa)">']
    x = 0
    i = 0
    while x < W:
        if i % 2:
            out.append(f'<rect x="{x}" y="1000" width="72" height="1000" fill="{l2}"/>')
        x += 72
        i += 1
    # facetas de dobra e sombra (luz vindo da esquerda)
    out += [
        poly([(610, 1085), (780, 1130), (905, 1205), (965, 1360), (985, 1920), (700, 1920), (660, 1400)], "#000", 0.38),
        poly([(780, 1130), (905, 1205), (965, 1360), (850, 1330)], "#000", 0.25),
        poly([(175, 1205), (300, 1130), (380, 1180), (230, 1330), (115, 1360)], "#fff", 0.12),
        poly([(300, 1500), (420, 1380), (470, 1920), (330, 1920)], "#000", 0.14),
        poly([(560, 1300), (660, 1400), (700, 1920), (600, 1920)], "#000", 0.12),
    ]
    out.append("</g>")
    # gola V
    out.append(poly([(470, 1085), (540, 1190), (610, 1085), (585, 1080), (540, 1150), (495, 1080)], l2))
    # "escudo" abstrato: losango facetado sem desenho
    e = k.get("escudo", "#9e9e9e")
    out.append(poly([(735, 1290), (775, 1270), (805, 1300), (790, 1350), (745, 1345)], e))
    out.append(poly([(775, 1270), (805, 1300), (790, 1350)], "#000", 0.25))
    return "\n".join(out)


def cabeca(p):
    pele, sombra = p["pele"], p["pele_sombra"]
    luz = p.get("pele_luz", mix(pele, "#ffffff", 0.15))
    sombra2 = mix(sombra, "#000000", 0.25)
    cabelo = p["cabelo"]
    barba = p.get("barba_cor", cabelo)
    acento = p.get("fundo", ["#141414", "#f2f2f2", "#c62828"])[2]
    out = []

    # pescoço
    out.append(poly([(468, 940), (612, 940), (625, 1100), (540, 1170), (455, 1100)], sombra))
    out.append(poly([(468, 940), (612, 940), (600, 1030), (540, 1060), (480, 1030)], sombra2))

    # orelhas
    orelha = [(345, 690), (310, 680), (296, 730), (305, 800), (330, 835), (352, 820)]
    out.append(poly(orelha, pele)); out.append(poly(mir(orelha), sombra))
    dentro = [(338, 710), (318, 715), (316, 770), (332, 800)]
    out.append(poly(dentro, sombra)); out.append(poly(mir(dentro), sombra2))

    # contorno do rosto
    meio = [(540, 465), (640, 482), (705, 540), (735, 620), (740, 720), (732, 800), (715, 860),
            (690, 930), (640, 990), (585, 1022), (540, 1028)]
    rosto = meio + mir(meio[1:-1])[::-1]
    out.append(poly(rosto, pele))

    # facetas — luz da esquerda
    out += [
        poly([(560, 470), (640, 482), (705, 540), (735, 620), (740, 720), (732, 800), (715, 860),
              (690, 930), (640, 990), (585, 1022), (570, 960), (612, 880), (628, 790), (612, 700), (590, 600)], sombra),
        poly([(735, 620), (740, 720), (732, 800), (715, 860), (690, 930), (660, 900), (680, 800), (690, 700)], sombra2),
        poly([(420, 515), (505, 488), (525, 600), (430, 630)], luz),
        poly([(372, 770), (448, 752), (472, 835), (398, 870)], luz),
        poly([(380, 880), (470, 850), (490, 930), (440, 985), (392, 930)], mix(pele, sombra, 0.5)),
        poly([(612, 880), (660, 860), (650, 950), (600, 975)], sombra2, 0.6),
        # órbitas
        poly([(400, 705), (455, 690), (515, 700), (505, 745), (450, 752), (405, 740)], mix(pele, sombra, 0.6)),
        poly(mir([(400, 705), (455, 690), (515, 700), (505, 745), (450, 752), (405, 740)]), sombra2, 0.7),
    ]

    # barba rente (por baixo de nariz e boca)
    estilo = p.get("barba_estilo", "rala")
    if estilo != "nenhuma":
        op = {"rala": 0.55, "cheia": 0.92, "cavanhaque": 0.8}.get(estilo, 0.55)
        if estilo == "cheia":
            m = [(540, 880), (590, 884), (640, 868), (690, 830), (722, 760), (738, 660), (740, 720), (732, 800),
                 (715, 860), (690, 930), (640, 990), (585, 1022), (540, 1030)]
            area = m + mir(m[1:-1])[::-1]
        elif estilo == "cavanhaque":
            area = [(470, 905), (540, 895), (610, 905), (600, 990), (540, 1028), (480, 990)]
        else:
            m = [(540, 895), (612, 902), (665, 878), (718, 845), (715, 860), (690, 930), (640, 990), (585, 1022), (540, 1028)]
            area = m + mir(m[1:-1])[::-1]
        out.append(poly(area, barba, op))
        if estilo == "cheia":  # volume/textura da barba
            out += [poly([(400, 880), (450, 900), (470, 960), (430, 960)], "#fff", 0.06),
                    poly([(500, 960), (540, 975), (580, 960), (560, 1010), (520, 1010)], "#fff", 0.05)]
        # sombra da barba do lado escuro
        out.append(poly([(612, 902), (665, 878), (718, 845), (690, 930), (640, 990), (585, 1022), (575, 960)], "#000", 0.18))
        for gx, gy in p.get("grisalho_vet", [(500, 990), (590, 1000), (630, 960)]):
            out.append(poly([(gx, gy), (gx + 14, gy - 4), (gx + 8, gy + 12)], "#9a9a9a", 0.8))

    # cabelo raspado com entradas
    estilo_c = p.get("cabelo_estilo", "raspado")
    if estilo_c == "ondulado":
        cap = [(343, 650), (348, 560), (372, 505), (398, 468), (430, 446), (452, 418), (490, 430), (518, 398),
               (560, 420), (598, 402), (632, 436), (672, 440), (702, 478), (727, 522), (740, 585), (742, 655),
               (716, 612), (682, 566), (632, 552), (582, 566), (540, 556), (494, 566), (446, 550), (396, 570), (362, 615)]
        out.append(poly(cap, cabelo))
        # mechas: luz à esquerda, sombra à direita
        out += [
            poly([(398, 468), (430, 446), (452, 418), (470, 470), (420, 520)], "#fff", 0.10),
            poly([(490, 430), (518, 398), (540, 470), (500, 500)], "#fff", 0.08),
            poly([(560, 420), (598, 402), (610, 480), (575, 500)], "#000", 0.25),
            poly([(632, 436), (672, 440), (702, 478), (727, 522), (740, 585), (742, 655), (716, 612), (682, 566), (660, 500)], "#000", 0.38),
            poly([(372, 505), (398, 468), (410, 540), (362, 615), (348, 560)], "#fff", 0.06),
        ]
    elif estilo_c != "careca":
        tom = mix(pele, cabelo, 0.75) if estilo_c == "raspado" else cabelo
        borda = [(338, 660), (348, 575), (385, 520), (450, 478), (540, 458)]
        if p.get("entradas"):
            linha = [(540, 572), (600, 585), (648, 556), (700, 600), (735, 655)]
        else:
            linha = [(540, 560), (630, 565), (700, 600), (735, 655)]
        # borda esquerda -> topo -> borda direita -> linha do cabelo de volta
        cap = borda + mir(borda[:-1])[::-1] + linha[::-1] + mir(linha)[1:]
        out.append(poly(cap, tom))
        out.append(poly([(540, 458), (630, 478), (695, 520), (732, 575), (742, 660), (700, 600), (648, 556), (600, 585), (560, 575)], "#000", 0.3))
        out.append(poly([(400, 505), (470, 472), (520, 465), (470, 520)], "#fff", 0.1))

    # sobrancelhas
    sob = [(398, 688), (450, 664), (512, 672), (510, 690), (452, 684), (404, 706)]
    if p.get("sobrancelha") == "grossa":
        sob = [(396, 690), (450, 660), (514, 668), (512, 694), (452, 688), (402, 710)]
    out.append(poly(sob, cabelo)); out.append(poly(mir(sob), cabelo))

    # olhos
    olho = [(418, 728), (448, 712), (486, 714), (506, 730), (482, 742), (444, 743)]
    for pts, cx in ((olho, 462), (mir(olho), 2 * CX - 462)):
        out.append(poly(pts, "#f1ece6"))
        out.append(f'<circle cx="{cx}" cy="728" r="14" fill="#1d130e"/>')
        out.append(f'<circle cx="{cx - 5}" cy="723" r="4" fill="#fff"/>')
        out.append(poly(pts[:4] + [(pts[3][0], pts[3][1] - 4), (pts[0][0], pts[0][1] - 4)], "#1d130e", 0.9))

    # nariz facetado
    out += [
        poly([(528, 745), (548, 745), (556, 850), (524, 850)], luz),
        poly([(548, 745), (566, 760), (588, 858), (556, 850)], sombra),
        poly([(492, 862), (524, 850), (556, 850), (588, 858), (575, 885), (540, 895), (505, 885)], mix(pele, sombra, 0.45)),
        poly([(505, 872), (530, 868), (528, 884)], sombra2),
        poly([(575, 872), (552, 868), (554, 884)], sombra2),
    ]

    # boca
    out += [
        poly([(488, 935), (520, 925), (540, 930), (560, 925), (594, 935), (540, 944)], mix(sombra, "#5a2a2a", 0.4)),
        poly([(496, 944), (584, 944), (562, 966), (518, 966)], mix(pele, "#7a3b3b", 0.35)),
        poly([(540, 944), (584, 944), (562, 966)], "#000", 0.15),
    ]

    # luz de contorno (rim light) na cor de acento, lado esquerdo
    out.append(poly([(340, 640), (349, 640), (352, 760), (366, 860), (392, 928), (384, 932), (356, 864), (341, 760)], acento, 0.7))
    sx = {"fino": 0.9, "medio": 1.0, "largo": 1.07}.get(p.get("rosto", "medio"), 1.0)
    return f'<g transform="translate({CX},0) scale({sx},1) translate({-CX},0)">' + "\n".join(out) + "</g>"


def texto(p):
    nome = p.get("nome_curto", p["nome"].split(" (")[0]).upper()
    clube = p.get("clube", "")
    acento = p.get("fundo", ["#141414", "#f2f2f2", "#c62828"])[2]
    return f'''
<polygon points="60,150 620,120 600,190 40,220" fill="{acento}"/>
<text x="70" y="190" font-family="Anton" font-size="56" fill="#fff" letter-spacing="2">{clube.upper()}</text>
<text x="60" y="440" font-family="Anton" font-size="170" fill="#fff" letter-spacing="4">{nome}</text>
'''


def main():
    cfg, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    p = json.load(open(cfg, encoding="utf-8"))
    cores = p.get("fundo", ["#141414", "#f2f2f2", "#c62828"])
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<defs><radialGradient id="vinheta" cx="0.5" cy="0.45" r="0.75">
<stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.7"/></radialGradient></defs>
{fundo(cores, p["slug"])}
{camisa(p)}
{cabeca(p)}
{texto(p)}
</svg>'''
    svg_path = os.path.join(out, f'{p["slug"]}_retrato.svg')
    open(svg_path, "w", encoding="utf-8").write(svg)
    subprocess.run(["rsvg-convert", svg_path, "-o", svg_path.replace(".svg", ".png")], check=True)
    print("ok:", svg_path)


if __name__ == "__main__":
    main()
