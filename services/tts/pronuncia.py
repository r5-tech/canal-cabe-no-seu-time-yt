"""
Como a voz deve falar. Só afeta o áudio: a legenda e a tela mantêm a grafia real.

PRONUNCIA: nomes que as vozes leem errado, escritos como se falam. A maioria é sílaba tônica:
os modelos jogam a força no fim de nome estrangeiro ("Perottí", "Interr").
Mudar este arquivo muda a VERSAO do TTS, então os áudios em cache são gerados de novo.
"""
from __future__ import annotations

import re

from num2words import num2words

PRONUNCIA: dict[str, str] = {
    # jogadores
    "Crystopher": "Crístofer",  # CRÍS-to-fer, "o" fechado
    "Chrystian": "Crístian",
    "Perotti": "Perótti",
    "Calleri": "Caléri",
    "Boschilia": "Boskília",
    "Mailton": "Máilton",
    "Kaique": "Kaíque",
    "Helo": "Helô",
    "Bianconi": "Biancôni",
    "Denilson": "Denílson",
    "Ronald": "Rônald",
    "Maikon": "Máicon",
    # clubes e competições
    "Corinthians": "Corínthians",
    "Inter": "Ínter",
    "Paysandu": "Paissandu",
    "Monaco": "Mônaco",
    "Standard": "Stândard",
    "Premier League": "Prêmier Lígue",
    "Joinville": "Joinvíli",
    "Saint-Germain": "Sã Jermã",
}
_RE_PRONUNCIA = re.compile(r"\b(" + "|".join(map(re.escape, sorted(PRONUNCIA, key=len, reverse=True))) + r")\b")


def aplicar(texto: str) -> str:
    """Troca os nomes do dicionário pela grafia de como se fala."""
    return _RE_PRONUNCIA.sub(lambda m: PRONUNCIA[m.group(1)], texto)


# ---------------------------------------------------------------------------------------------
# Siglas e números (o Chatterbox lê o texto cru: "CRB" vira "Creby", "G6" vira ruído).
# O Kokoro não precisa disto: o espeak já soletra sigla e lê algarismo.
# ---------------------------------------------------------------------------------------------
LETRAS = {
    "A": "á", "B": "bê", "C": "cê", "D": "dê", "E": "é", "F": "éfe", "G": "gê", "H": "agá", "I": "í",
    "J": "jota", "K": "cá", "L": "éle", "M": "ême", "N": "êne", "O": "ó", "P": "pê", "Q": "quê", "R": "érre",
    "S": "ésse", "T": "tê", "U": "ú", "V": "vê", "W": "dáblio", "X": "xis", "Y": "ípsilon", "Z": "zê",
}
# siglas que se leem como palavra, não letra a letra
SIGLAS_PALAVRA = {"FIFA", "UEFA", "VAR", "TOP", "SUB", "CONMEBOL"}


def _soletrar(sigla: str) -> str:
    return " ".join(LETRAS.get(c, c) for c in sigla)


def _numero(m: re.Match) -> str:
    s = m.group(0)
    if "," in s:  # 1,5 -> um vírgula cinco
        inteiro, dec = s.split(",", 1)
        return f"{num2words(int(inteiro.replace('.', '')), lang='pt_BR')} vírgula {' '.join(num2words(int(d), lang='pt_BR') for d in dec) if dec.startswith('0') else num2words(int(dec), lang='pt_BR')}"
    return num2words(int(s.replace(".", "")), lang="pt_BR")


def para_chatterbox(texto: str) -> str:
    """Pronúncia do dicionário + siglas soletradas + algarismos por extenso."""
    t = aplicar(texto)
    # sigla com número colado: G6 -> gê seis, Sub20 -> sub vinte
    t = re.sub(r"\b([A-Za-z]{1,4})(\d+)\b", lambda m: f"{m.group(1)} {m.group(2)}", t)
    t = re.sub(r"\b[A-Z]{2,5}\b", lambda m: m.group(0).lower() if m.group(0) in SIGLAS_PALAVRA else _soletrar(m.group(0)), t)
    t = re.sub(r"\b(?<![A-Za-zÀ-ÿ])[A-Z]\b(?=\s*\d)", lambda m: LETRAS[m.group(0)], t)  # letra sozinha antes de número
    num = r"\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?"
    t = re.sub(rf"R\$\s*({num})", lambda m: f"{m.group(1)} reais", t)  # R$ 3 -> 3 reais
    t = re.sub(num, _numero, t)
    t = t.replace("%", " por cento")
    return re.sub(r"\s+", " ", t).strip()
