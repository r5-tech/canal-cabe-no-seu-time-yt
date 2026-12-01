"""Peças comuns aos dois motores de voz: frases, pausas, silêncio, tempo das palavras e gravação."""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np
import soundfile as sf

SR = 24000

# pausa depois de cada pontuação (s); as reticências seguram o suspense
PAUSAS = {",": 0.16, ";": 0.22, ":": 0.26, ".": 0.34, "!": 0.34, "?": 0.42, "…": 0.55}
VOGAIS = re.compile(r"[aeiouáéíóúâêôãõà]+", re.IGNORECASE)


@dataclass
class Palavra:
    palavra: str
    inicio: float
    fim: float


def limpar(texto: str) -> str:
    return re.sub(r"\.\.\.", "…", texto.strip())


def trechos(texto: str, separadores: str) -> list[tuple[str, float]]:
    """Quebra o texto em trechos terminados por um dos `separadores` e devolve (trecho, pausa_depois)."""
    sep = re.escape(separadores)
    out = []
    for p in re.findall(rf"[^{sep}]+[{sep}]*", limpar(texto)):
        p = p.strip()
        if p:
            out.append((p, PAUSAS.get(p[-1], 0.12)))
    return out


def cortar_silencio(audio: np.ndarray, limiar: float = 0.012, relativo: bool = False, margem: float = 0.02) -> tuple[np.ndarray, float]:
    """Corta o silêncio das pontas. Devolve (áudio, segundos cortados no início)."""
    energia = np.abs(audio)
    if relativo:
        limiar = limiar * (float(energia.max()) or 1.0)
    idx = np.where(energia > limiar)[0]
    if len(idx) == 0:
        return audio, 0.0
    m = int(margem * SR)
    ini = max(idx[0] - m, 0)
    return audio[ini : min(idx[-1] + m, len(audio))], ini / SR


def peso(palavra: str) -> float:
    return (len(VOGAIS.findall(palavra)) or 1) + 0.3


def distribuir(ws: list[str], inicio: float, fim: float) -> list[Palavra]:
    """Distribui as palavras entre inicio e fim pelo número aproximado de sílabas."""
    pesos = [peso(w) for w in ws]
    total = sum(pesos) or 1.0
    out, acc = [], 0.0
    for w, p in zip(ws, pesos):
        ini = inicio + (fim - inicio) * acc / total
        acc += p
        out.append(Palavra(w, round(ini, 3), round(inicio + (fim - inicio) * acc / total, 3)))
    return out


def silencio(seg: float) -> np.ndarray:
    return np.zeros(int(seg * SR), dtype=np.float32)


def gravar(blocos: list[np.ndarray], palavras: list[Palavra], saida: Path, extra: dict | None = None) -> dict:
    final = np.concatenate(blocos).astype(np.float32)
    pico = float(np.max(np.abs(final))) or 1.0
    final = final / pico * 0.89  # normaliza em ~-1 dBFS
    saida.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(saida), final, SR, subtype="PCM_16")
    return {"duracao": round(len(final) / SR, 3), "palavras": [asdict(p) for p in palavras], **(extra or {})}
