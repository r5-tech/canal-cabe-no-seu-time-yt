"""
Motor Gemini TTS (API do Google), para validar contra o Chatterbox: TTS_MOTOR=gemini troca a produção inteira,
ou o painel pede uma cena com {"motor": "gemini"} para comparar lado a lado.

A voz: GEMINI_VOZ com o ID de uma voz sua criada no Google AI Studio (replicação de voz: uma gravação de
referência e a gravação de consentimento, as duas na sua voz) — algo como "voice_xxx" —, ou o nome de uma voz
pronta ("Orus", "Kore"...) só para testar o caminho. O modelo: GEMINI_TTS_MODELO.

Cada cena vai numa chamada só (a entonação sai mais natural que frase a frase). O estilo de narração (GEMINI_TTS_ESTILO) vai
como instrução de sistema, nunca junto do texto: junto, o modelo lia a instrução em voz alta. A API não devolve
o tempo das palavras: o Whisper transcreve o áudio e casa com o texto, como no Chatterbox, e a mesma
conferência pega corte, alucinação ou instrução lida (tenta de novo; a última tentativa vai sem estilo).
"""
from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
import re
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np

import pronuncia
from comum import SR, cortar_silencio, distribuir, gravar, limpar, silencio

log = logging.getLogger("tts.gemini")

def _env(nome: str, padrao: str) -> str:
    """Variável vazia no .env (GEMINI_TTS_MODELO=) vale o padrão."""
    return (os.environ.get(nome) or "").strip() or padrao


API = _env("GEMINI_API_URL", "https://generativelanguage.googleapis.com/v1beta").rstrip("/")
MODELO = _env("GEMINI_TTS_MODELO", "gemini-3.8-flash-tts")
VOZ = _env("GEMINI_VOZ", "")
VOZ_TESTE = "Orus"  # voz pronta, enquanto GEMINI_VOZ não tem a sua
ESTILO = _env(
    "GEMINI_TTS_ESTILO",
    "Você é o narrador de um canal de futebol no YouTube, em português do Brasil: animado, ritmo ágil, "
    "frases bem marcadas, pergunta com entonação de pergunta. Fale exatamente o texto recebido, sem acrescentar nada.",
)
VELOCIDADE = float(_env("GEMINI_VELOCIDADE", "1.0").replace(",", "."))
TENTATIVAS = int(_env("GEMINI_TENTATIVAS", "3"))
ERRO_MAX = 0.15


def chave() -> str:
    k = os.environ.get("GEMINI_API_KEY", "").strip()
    if not k:
        raise FileNotFoundError("falta a GEMINI_API_KEY no serviço de voz (services/worker/.env, depois: docker compose up -d tts)")
    return k


def voz() -> str:
    return VOZ or VOZ_TESTE


def configurado() -> dict:
    return {"chave": bool(os.environ.get("GEMINI_API_KEY", "").strip()), "modelo": MODELO, "voz": voz(), "vozPropria": bool(VOZ)}


def assinatura() -> str:
    """Entra na VERSAO quando o Gemini é o motor da produção: trocar modelo, voz, estilo ou velocidade refaz os áudios."""
    return hashlib.sha1(f"{MODELO}|{voz()}|{ESTILO}|{VELOCIDADE}".encode()).hexdigest()[:10]


def modelo():
    """Nada a carregar: o Whisper (tempos das palavras) sobe na primeira cena."""
    return None


# ------------------------------------------------------------------ API
_sem_sistema = False  # o modelo recusou a instrução de sistema: o estilo deixa de ir


def _pedir(texto: str, com_estilo: bool = True) -> tuple[bytes, str]:
    """O texto vai sozinho no conteúdo; o estilo vai como instrução de sistema (no conteúdo, o modelo lia em voz alta)."""
    global _sem_sistema
    corpo = {
        "contents": [{"role": "user", "parts": [{"text": texto}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"languageCode": "pt-BR", "voiceConfig": {"voice": voz()}},
        },
    }
    if com_estilo and ESTILO and not _sem_sistema:
        corpo["systemInstruction"] = {"parts": [{"text": ESTILO}]}
    req = urllib.request.Request(
        f"{API}/models/{MODELO}:generateContent",
        data=json.dumps(corpo).encode(),
        headers={"content-type": "application/json", "x-goog-api-key": chave()},
        method="POST",
    )
    for tentativa in range(5):
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                j = json.load(r)
            break
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors="replace")[:500]
            if e.code in (429, 500, 502, 503, 504) and tentativa < 4:
                log.warning("Gemini %s, tentando de novo: %s", e.code, msg[:200])
                time.sleep(5 * 2**tentativa)
                continue
            if e.code == 400 and "systemInstruction" in corpo and re.search(r"system", msg, re.I):
                log.warning("o modelo não aceita instrução de sistema: seguindo sem o estilo (%s)", msg[:200])
                _sem_sistema = True
                return _pedir(texto, com_estilo=False)
            raise RuntimeError(f"Gemini TTS respondeu {e.code}: {msg}") from None
    for parte in (j.get("candidates") or [{}])[0].get("content", {}).get("parts", []):
        dados = parte.get("inlineData") or parte.get("inline_data")
        if dados and dados.get("data"):
            return base64.b64decode(dados["data"]), dados.get("mimeType") or dados.get("mime_type") or ""
    raise RuntimeError(f"Gemini TTS não devolveu áudio: {json.dumps(j)[:400]}")


def _decodificar(dados: bytes, mime: str) -> np.ndarray:
    """PCM 16 bits (audio/L16;rate=...) ou qualquer formato que o ffmpeg leia, em float32 mono a SR."""
    m = re.search(r"rate=(\d+)", mime)
    if "l16" in mime.lower() or "pcm" in mime.lower():
        entrada = ["-f", "s16le", "-ar", m.group(1) if m else "24000", "-ac", "1"]
    else:
        entrada = []
    r = subprocess.run(
        ["ffmpeg", "-loglevel", "error", *entrada, "-i", "-", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
        input=dados, capture_output=True, check=True,
    )
    return np.frombuffer(r.stdout, np.float32).copy()


# ------------------------------------------------------------------ síntese
def sintetizar(texto: str, saida: Path, voz_: str = "", velocidade: float = 1.0) -> dict:
    import motor_chatterbox as cb  # Whisper, conferência e tempos das palavras (sem carregar o Chatterbox)

    texto = limpar(texto)
    falar = pronuncia.aplicar(texto)  # só o dicionário de nomes: número e sigla o Gemini lê sozinho
    cands = []
    n = max(2, TENTATIVAS)
    for i in range(n):
        # a última tentativa vai sem estilo: se o modelo insistir em ler a instrução, o texto puro resolve
        audio = _decodificar(*_pedir(falar, com_estilo=i < n - 1))
        audio, _ = cortar_silencio(audio, limiar=0.03, relativo=True, margem=0.04)
        asr = cb.transcrever(audio)
        erro = cb.erro_transcricao(texto, asr)
        cands.append((erro, audio, asr))
        if erro <= ERRO_MAX:
            break
    erro, audio, asr = min(cands, key=lambda c: c[0])
    avisos = [f"conferência fraca no Gemini ({erro:.0%} de palavras diferentes): {texto}"] if erro > ERRO_MAX else []
    for a in avisos:
        log.warning(a)
    dur = len(audio) / SR
    palavras = cb.tempos(texto, asr, dur) if asr else distribuir(texto.split(), 0.0, dur)
    if abs(VELOCIDADE - 1.0) >= 0.01:
        audio = cb.acelerar(audio, VELOCIDADE)
        palavras = [type(p)(p.palavra, round(p.inicio / VELOCIDADE, 3), round(p.fim / VELOCIDADE, 3)) for p in palavras]
    t = 0.12
    palavras = [type(p)(p.palavra, round(p.inicio + t, 3), round(p.fim + t, 3)) for p in palavras]
    return gravar([silencio(t), audio, silencio(0.3)], palavras, saida, {"motor": "gemini", "voz": voz(), "modelo": MODELO, "avisos": avisos})
