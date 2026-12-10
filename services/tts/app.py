"""API de voz. POST /sintetizar -> grava o wav em DATA_DIR e devolve duração + palavras."""
import hashlib
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from typing import Literal

from pydantic import BaseModel, Field

import pronuncia
import tts

DATA_DIR = Path(os.environ.get("DATA_DIR", "/data/public")).resolve()
AQUI = Path(__file__).parent


def versao() -> str:
    """Muda quando o código, o motor ou a voz de referência mudam: o preparar refaz os áudios em cache."""
    h = hashlib.sha1()
    for p in sorted(AQUI.glob("*.py")):
        h.update(p.read_bytes())
    h.update(tts.assinatura().encode())
    return h.hexdigest()[:10]


# Sem a telemetria OpenTelemetry embutida no FastAPI: alguma dependência do Chatterbox registra
# um provedor de logs de outra versão, e a chamada do FastAPI quebra com 500 em toda rota.
app = FastAPI(title="cabe-tts", telemetry={"tracing": False, "metrics": False, "logs": False, "operation_spans": False})


class Pedido(BaseModel):
    texto: str = Field(min_length=1)
    arquivo: str = Field(description="caminho relativo dentro de DATA_DIR, ex: audio/ep-001/cena-01.wav")
    voz: str = "narrador"
    velocidade: float = Field(1.15, ge=0.7, le=1.5)
    motor: Literal["chatterbox", "kokoro", "gemini"] | None = Field(None, description="outro motor só nesta chamada (comparar vozes no painel)")


@app.on_event("startup")
def carregar():
    tts.modelo()


@app.get("/saude")
def saude():
    return {"ok": True, "versao": versao(), "motor": tts.MOTOR, "gemini": tts.motor_gemini.configurado()}


@app.get("/pronuncia")
def get_pronuncia():
    """O dicionário que a voz está usando agora (o voz.mjs põe no cache de cada cena as entradas que ela usa)."""
    return {"nomes": pronuncia.dicionario()}


@app.post("/sintetizar")
def post_sintetizar(p: Pedido):
    destino = (DATA_DIR / p.arquivo).resolve()
    if DATA_DIR not in destino.parents:
        raise HTTPException(400, "caminho fora de DATA_DIR")
    try:
        r = tts.sintetizar(p.texto, destino, p.voz, p.velocidade, p.motor)
    except FileNotFoundError as e:
        raise HTTPException(503, str(e))
    except RuntimeError as e:  # erro da API do Gemini: a mensagem dela vai para o painel
        raise HTTPException(502, str(e))
    return {"arquivo": p.arquivo, "versao": versao(), **r}
