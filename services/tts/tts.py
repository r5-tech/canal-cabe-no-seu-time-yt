"""
Escolhe o motor de voz (TTS_MOTOR): "chatterbox" (padrão, voz clonada), "gemini" (API do Google, voz criada no
AI Studio) ou "kokoro" (reserva, sem referência). Uma chamada pode pedir outro motor para comparar.
Os dois devolvem o mesmo formato: wav em `saida` + {duracao, palavras[{palavra, inicio, fim}], motor}.
"""
from __future__ import annotations

import os
from pathlib import Path

import motor_gemini

MOTOR = os.environ.get("TTS_MOTOR", "chatterbox").lower()
if MOTOR == "kokoro":
    import motor_kokoro as _motor
elif MOTOR == "gemini":
    _motor = motor_gemini
else:
    MOTOR = "chatterbox"
    import motor_chatterbox as _motor

MOTORES = ("chatterbox", "kokoro", "gemini")


def modelo():
    return _motor.modelo()


def assinatura() -> str:
    """O que, além do código, muda o áudio gerado (entra na VERSAO)."""
    if MOTOR == "chatterbox":
        return f"{MOTOR}:{_motor.assinatura_vozes()}"
    if MOTOR == "gemini":
        return f"{MOTOR}:{motor_gemini.assinatura()}"
    return MOTOR


def sintetizar(texto: str, saida: Path, voz: str, velocidade: float, motor: str | None = None) -> dict:
    """`motor`: outro motor só nesta chamada (o painel compara vozes); None = o da produção."""
    if not motor or motor == MOTOR:
        return _motor.sintetizar(texto, saida, voz, velocidade)
    if motor == "gemini":
        return motor_gemini.sintetizar(texto, saida, voz, velocidade)
    if motor == "kokoro":
        import motor_kokoro

        return motor_kokoro.sintetizar(texto, saida, "pm_alex", velocidade)
    import motor_chatterbox

    return motor_chatterbox.sintetizar(texto, saida, voz, velocidade)
