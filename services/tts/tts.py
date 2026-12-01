"""
Escolhe o motor de voz (TTS_MOTOR): "chatterbox" (padrão, voz clonada) ou "kokoro" (reserva, sem referência).
Os dois devolvem o mesmo formato: wav em `saida` + {duracao, palavras[{palavra, inicio, fim}], motor}.
"""
from __future__ import annotations

import os
from pathlib import Path

MOTOR = os.environ.get("TTS_MOTOR", "chatterbox").lower()
if MOTOR == "kokoro":
    import motor_kokoro as _motor
else:
    MOTOR = "chatterbox"
    import motor_chatterbox as _motor


def modelo():
    return _motor.modelo()


def assinatura() -> str:
    """O que, além do código, muda o áudio gerado (entra na VERSAO)."""
    return f"{MOTOR}:{_motor.assinatura_vozes()}" if MOTOR == "chatterbox" else MOTOR


def sintetizar(texto: str, saida: Path, voz: str, velocidade: float) -> dict:
    return _motor.sintetizar(texto, saida, voz, velocidade)
