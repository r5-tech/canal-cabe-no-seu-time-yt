"""
Como a voz deve falar. Só afeta o áudio: a legenda e a tela mantêm a grafia real.

Os nomes que as vozes leem errado ficam em cerebro/pronuncia.json (PRONUNCIA_PATH), editado pelo painel
(página Pronúncia, ou "🗣 Ajustar pronúncia" no Aprovar) ou à mão. A maioria é sílaba tônica: os modelos
jogam a força no fim de nome estrangeiro ("Perottí", "Interr"). O arquivo é relido quando muda, sem
reiniciar o serviço. Ele NÃO entra na VERSAO do TTS: quem prepara o vídeo (packages/video/scripts/voz.mjs)
põe no cache de cada cena só as entradas que aparecem nela, então mudar um nome refaz só as cenas com ele.
"""
from __future__ import annotations

import json
import logging
import os
import re
from pathlib import Path

from num2words import num2words

log = logging.getLogger("tts.pronuncia")
def _arquivo_padrao() -> Path:
    """Sem PRONUNCIA_PATH: cerebro/pronuncia.json do repositório (rodando fora do Docker). No container o
    código fica em /app, sem as pastas de cima: aí é o caminho do volume do compose."""
    for pasta in Path(__file__).resolve().parents:
        if (pasta / "cerebro" / "pronuncia.json").is_file():
            return pasta / "cerebro" / "pronuncia.json"
    return Path("/repo/cerebro/pronuncia.json")


ARQUIVO = Path(os.environ.get("PRONUNCIA_PATH") or _arquivo_padrao())

_cache: dict = {"mtime": None, "dic": {}, "re": None}


def dicionario() -> dict[str, str]:
    """grafia -> como se fala, relido do arquivo quando ele muda (se o JSON quebrar, fica o último bom)."""
    try:
        mtime = ARQUIVO.stat().st_mtime_ns
    except FileNotFoundError:
        if _cache["mtime"] != "ausente":
            log.warning("sem dicionário de pronúncia em %s", ARQUIVO)
            _cache.update(mtime="ausente", dic={}, re=None)
        return _cache["dic"]
    if mtime != _cache["mtime"]:
        try:
            dados = json.loads(ARQUIVO.read_text(encoding="utf-8"))
            dic = {str(n["grafia"]).strip(): str(n["fala"]).strip() for n in dados.get("nomes", []) if str(n.get("grafia", "")).strip() and str(n.get("fala", "")).strip()}
        except (ValueError, KeyError, TypeError, AttributeError) as e:
            log.error("pronuncia.json inválido (%s): mantendo o dicionário anterior", e)
            _cache["mtime"] = mtime
            return _cache["dic"]
        # mesma regra de palavra inteira do voz.mjs: não colado em letra, número ou "_"
        padrao = r"(?<!\w)(" + "|".join(map(re.escape, sorted(dic, key=len, reverse=True))) + r")(?!\w)" if dic else None
        _cache.update(mtime=mtime, dic=dic, re=re.compile(padrao) if padrao else None)
        log.info("dicionário de pronúncia: %d nomes", len(dic))
    return _cache["dic"]


def aplicar(texto: str) -> str:
    """Troca os nomes do dicionário pela grafia de como se fala."""
    dic = dicionario()
    rx = _cache["re"]
    return rx.sub(lambda m: dic[m.group(1)], texto) if rx else texto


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
