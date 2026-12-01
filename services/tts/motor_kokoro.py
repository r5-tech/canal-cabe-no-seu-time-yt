"""
Motor antigo: Kokoro-82M (ONNX, CPU). Rápido, mas com sotaque. Fica como reserva (TTS_MOTOR=kokoro).

O modelo ONNX não devolve duração por fonema, então a frase é sintetizada em trechos (quebrando na
pontuação). Cada trecho tem o silêncio das pontas cortado; dentro dele as palavras são distribuídas
pelo número de sílabas aproximado.
"""
from __future__ import annotations

import os
import re
from pathlib import Path

import numpy as np

import pronuncia
from comum import SR, cortar_silencio, distribuir, gravar, silencio, trechos

MODEL_DIR = Path(os.environ.get("KOKORO_MODEL_DIR", "/models"))
VOZES = {"pm_santa", "pm_alex", "pf_dora"}
_kokoro = None


def modelo():
    global _kokoro
    if _kokoro is None:
        from kokoro_onnx import Kokoro

        _kokoro = Kokoro(str(MODEL_DIR / "kokoro-v1.0.int8.onnx"), str(MODEL_DIR / "voices-v1.0.bin"))
    return _kokoro


def _falar(trecho: str) -> str:
    t = re.sub(r"\bpro\b", "pru", trecho, flags=re.IGNORECASE)  # o espeak lê "prô"
    return pronuncia.aplicar(t)


def sintetizar(texto: str, saida: Path, voz: str = "pm_alex", velocidade: float = 1.15) -> dict:
    if voz not in VOZES:
        voz = "pm_alex"
    k = modelo()
    t = 0.12  # pequena respiração inicial
    blocos, palavras = [silencio(t)], []
    for trecho, pausa in trechos(texto, ",;:.!?…"):
        audio, sr = k.create(_falar(trecho), voice=voz, speed=velocidade, lang="pt-br")
        assert sr == SR
        audio, _ = cortar_silencio(audio.astype(np.float32))
        dur = len(audio) / SR
        palavras += distribuir(trecho.split(), t, t + dur)
        blocos += [audio, silencio(pausa)]
        t += dur + pausa
    return gravar(blocos, palavras, saida, {"motor": "kokoro"})
