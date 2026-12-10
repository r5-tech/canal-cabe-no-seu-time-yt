"""
Motor principal: Chatterbox Multilingual (MIT), clonando a voz de uma gravação de referência.

Por frase (quebra em . ! ? …; as vírgulas ficam dentro da frase, que soa mais natural):
1. gera a fala e corta o silêncio que o modelo deixa nas pontas;
2. confere com o Whisper: se aparecer palavra a mais ou faltando (alucinação), gera de novo;
3. pergunta é gerada TENTATIVAS vezes e fica a que mais sobe no fim (entonação de pergunta);
   se nenhuma subir o bastante, o tom do fim é levantado no Praat (rede de segurança);
4. o tempo de cada palavra vem do próprio Whisper (legenda sincronizada de verdade).

A voz de referência fica em VOZES_DIR/<voz>.wav (ou narrador.wav); nunca no repositório.
"""
from __future__ import annotations

import difflib
import hashlib
import logging
import os
import re
import subprocess
import threading
from pathlib import Path

import numpy as np

import pronuncia
from comum import SR, Palavra, cortar_silencio, distribuir, gravar, silencio, trechos

log = logging.getLogger("tts.chatterbox")

VOZES_DIR = Path(os.environ.get("VOZES_DIR", "/vozes"))
VOZ_PADRAO = os.environ.get("VOZ_PADRAO", "narrador")
TENTATIVAS = int(os.environ.get("CB_TENTATIVAS", "3"))
EXAGERO = float(os.environ.get("CB_EXAGERO", "0.55"))
CFG = float(os.environ.get("CB_CFG", "0.5"))
VELOCIDADE = float(os.environ.get("CB_VELOCIDADE", "1.15"))  # acelera sem mudar o tom; a `velocidade` da ficha é do Kokoro
WHISPER_MODELO = os.environ.get("WHISPER_MODELO", "small")
SUBIDA_MIN = 4.0  # semitons que uma pergunta precisa subir no fim
ERRO_MAX = 0.15  # palavras a mais + faltando, sobre o total da frase

_lock = threading.RLock()  # reentrante: sintetizar() segura a trava e chama modelo()
_lock_asr = threading.Lock()
_tts = None
_asr = None
_conds: dict[str, object] = {}


# ------------------------------------------------------------------ modelos e referência
def modelo():
    global _tts, _asr
    with _lock:
        if _tts is None:
            import torch
            from chatterbox.mtl_tts import ChatterboxMultilingualTTS

            torch.set_num_threads(int(os.environ.get("TTS_THREADS", os.cpu_count() or 2)))
            _tts = ChatterboxMultilingualTTS.from_pretrained(device="cpu")
        _whisper()
    return _tts


def _whisper():
    """Só o Whisper (o motor Gemini usa para os tempos das palavras, sem carregar o Chatterbox)."""
    global _asr
    with _lock_asr:
        if _asr is None:
            from faster_whisper import WhisperModel

            _asr = WhisperModel(WHISPER_MODELO, device="cpu", compute_type="int8")
    return _asr


def arquivo_referencia(voz: str) -> Path:
    for nome in (voz, VOZ_PADRAO):
        p = VOZES_DIR / f"{nome}.wav"
        if p.exists():
            return p
    raise FileNotFoundError(f"sem voz de referência: grave {VOZES_DIR / (VOZ_PADRAO + '.wav')} (veja services/tts/README)")


def assinatura_vozes() -> str:
    """Entra na VERSAO do TTS: trocar a gravação de referência regenera os áudios."""
    h = hashlib.sha1()
    for p in sorted(VOZES_DIR.glob("*.wav")) if VOZES_DIR.exists() else []:
        h.update(p.name.encode() + p.read_bytes())
    return h.hexdigest()[:10]


def _preparar_voz(voz: str):
    """Limpa a referência (graves, ruído, volume) uma vez e prepara o condicionamento do modelo."""
    ref = arquivo_referencia(voz)
    chave = f"{ref}:{ref.stat().st_mtime}"
    if chave not in _conds:
        limpa = Path("/tmp") / f"ref-{hashlib.sha1(chave.encode()).hexdigest()[:10]}.wav"
        subprocess.run(
            ["ffmpeg", "-loglevel", "error", "-y", "-i", str(ref), "-af",
             "highpass=f=70,afftdn=nf=-30,loudnorm=I=-18:TP=-1.5:LRA=11", "-ac", "1", "-ar", str(SR), str(limpa)],
            check=True,
        )
        modelo().prepare_conditionals(str(limpa), exaggeration=EXAGERO)
        _conds.clear()
        _conds[chave] = _tts.conds
    _tts.conds = _conds[chave]


# ------------------------------------------------------------------ conferência
def _norm(s: str) -> list[str]:
    """Mesma conversão do áudio (números, %, R$, siglas) nos dois lados: "R$ 3.657" do Whisper == "três mil… reais"."""
    return re.sub(r"[^\w\s]|_", " ", pronuncia.para_chatterbox(s).lower()).split()


def _transcrever(audio: np.ndarray) -> list[tuple[str, float, float]]:
    import torch
    import torchaudio

    x = torchaudio.functional.resample(torch.from_numpy(audio).unsqueeze(0), SR, 16000)[0].numpy()
    segs, _ = _whisper().transcribe(x, language="pt", beam_size=1, word_timestamps=True, condition_on_previous_text=False)
    # a palavra vem com o espaço da frente: "3" + ".657" junta de volta em "3.657"
    return [(w.word, w.start, w.end) for s in segs for w in (s.words or [])]


def _erro(frase: str, palavras_asr: list[tuple[str, float, float]]) -> float:
    """Palavras a mais ou faltando (alucinação/corte). Grafia diferente de nome não conta."""
    ref = _norm(frase)
    hyp = _norm("".join(w for w, _, _ in palavras_asr))
    if not ref:
        return 0.0
    ops = difflib.SequenceMatcher(None, ref, hyp, autojunk=False).get_opcodes()
    sobra = sum((j2 - j1) - (i2 - i1) for op, i1, i2, j1, j2 in ops if op == "replace" and (j2 - j1) > (i2 - i1))
    falta = sum((i2 - i1) - (j2 - j1) for op, i1, i2, j1, j2 in ops if op == "replace" and (i2 - i1) > (j2 - j1))
    sobra += sum(j2 - j1 for op, i1, i2, j1, j2 in ops if op == "insert")
    falta += sum(i2 - i1 for op, i1, i2, j1, j2 in ops if op == "delete")
    return (sobra + falta) / len(ref)


def _subida(audio: np.ndarray) -> float:
    """Quantos semitons o fim da frase sobe em relação ao começo (pergunta natural: +5 a +8)."""
    import parselmouth

    f = parselmouth.Sound(audio.astype(np.float64), SR).to_pitch(time_step=0.01, pitch_floor=70, pitch_ceiling=350).selected_array["frequency"]
    v = np.where(f > 0)[0]
    if len(v) < 10:
        return 0.0
    f = f[v[0] : v[-1] + 1]
    ini, fim = f[: int(len(f) * 0.6)], f[int(len(f) * 0.6) :]
    ini, fim = ini[ini > 0], fim[fim > 0]
    return float(12 * np.log2(fim.max() / np.median(ini))) if len(ini) and len(fim) else 0.0


def _subir_final(audio: np.ndarray, st: float) -> np.ndarray:
    """Levanta o tom no último terço (sobe até +st e cai um pouco no fim), sem mudar a duração."""
    import parselmouth
    from parselmouth.praat import call

    snd = parselmouth.Sound(audio.astype(np.float64), SR)
    man = call(snd, "To Manipulation", 0.01, 70, 350)
    pt = call(man, "Extract pitch tier")
    d = snd.duration
    t0, tp = d * 0.62, d * 0.86
    call(pt, "Formula", f"if x < {t0} then self else if x < {tp} then self * 2^({st}*(x-{t0})/({tp}-{t0})/12) "
                        f"else self * 2^(({st}-2.5*(x-{tp})/({d}-{tp}))/12) fi fi")
    call([pt, man], "Replace pitch tier")
    return call(man, "Get resynthesis (overlap-add)").values[0].astype(np.float32)


def _acelerar(audio: np.ndarray, fator: float) -> np.ndarray:
    if abs(fator - 1.0) < 0.01:
        return audio
    r = subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", f"atempo={fator}", "-f", "f32le", "-"],
        input=audio.astype(np.float32).tobytes(), capture_output=True, check=True,
    )
    return np.frombuffer(r.stdout, np.float32).copy()


# ------------------------------------------------------------------ tempo das palavras
def _tempos(frase: str, asr: list[tuple[str, float, float]], dur: float) -> list[Palavra]:
    """Tempo de cada palavra da frase original a partir das palavras do Whisper (casadas por texto)."""
    ws = frase.split()
    dono, orig = [], []  # subtokens da frase original e a palavra a que pertencem
    for i, w in enumerate(ws):
        for t in _norm(w) or [w.lower()]:
            dono.append(i)
            orig.append(t)
    hyp, tempo = [], []  # subtokens do Whisper, com o tempo dividido entre eles
    for w, a, b in asr:
        toks = _norm(w) or [w.lower()]
        for k, t in enumerate(toks):
            hyp.append(t)
            tempo.append((a + (b - a) * k / len(toks), a + (b - a) * (k + 1) / len(toks)))
    ini: dict[int, float] = {}
    fim: dict[int, float] = {}
    casados = 0
    for bloco in difflib.SequenceMatcher(None, orig, hyp, autojunk=False).get_matching_blocks():
        for k in range(bloco.size):
            i, (a, b) = dono[bloco.a + k], tempo[bloco.b + k]
            ini[i] = min(ini.get(i, a), a)
            fim[i] = max(fim.get(i, b), b)
            casados += 1
    if casados < 0.5 * len(orig):
        return distribuir(ws, 0.0, dur)
    # palavras sem par (nome com grafia diferente etc.): distribui no buraco entre as vizinhas
    out: list[Palavra] = []
    i = 0
    while i < len(ws):
        if i in ini:
            out.append(Palavra(ws[i], round(ini[i], 3), round(min(fim[i], dur), 3)))
            i += 1
            continue
        j = i
        while j < len(ws) and j not in ini:
            j += 1
        a = out[-1].fim if out else 0.0
        b = ini[j] if j < len(ws) else dur
        out += distribuir(ws[i:j], a, max(b, a + 0.05 * (j - i)))
        i = j
    return out


# peças que o motor Gemini reaproveita
transcrever = _transcrever
erro_transcricao = _erro
tempos = _tempos
acelerar = _acelerar


# ------------------------------------------------------------------ síntese
def _frase(frase: str) -> tuple[np.ndarray, list[Palavra], str | None]:
    import torch

    falar = pronuncia.para_chatterbox(frase)
    pergunta = frase.rstrip().endswith("?")
    cands = []
    for s in range(TENTATIVAS):
        torch.manual_seed(s)
        audio = _tts.generate(falar, language_id="pt", exaggeration=EXAGERO, cfg_weight=CFG)[0].numpy()
        audio, _ = cortar_silencio(audio, limiar=0.03, relativo=True, margem=0.04)
        asr = _transcrever(audio)
        erro = _erro(frase, asr)
        cands.append({"audio": audio, "asr": asr, "erro": erro, "subida": _subida(audio) if pergunta else 0.0})
        if erro <= ERRO_MAX and (not pergunta or cands[-1]["subida"] >= SUBIDA_MIN):
            break  # boa de primeira: não gasta CPU com outras versões
    bons = [c for c in cands if c["erro"] <= ERRO_MAX]
    aviso = None
    if not bons:
        bons = [min(cands, key=lambda c: c["erro"])]
        aviso = f"conferência fraca ({bons[0]['erro']:.0%} de palavras diferentes): {frase}"
    c = max(bons, key=lambda c: c["subida"]) if pergunta else bons[0]
    audio = c["audio"]
    if pergunta and c["subida"] < SUBIDA_MIN:
        audio = _subir_final(audio, SUBIDA_MIN + 1 - max(c["subida"], 0))
    dur = len(audio) / SR
    palavras = _tempos(frase, c["asr"], dur)
    if VELOCIDADE != 1.0:
        audio = _acelerar(audio, VELOCIDADE)
        palavras = [Palavra(p.palavra, round(p.inicio / VELOCIDADE, 3), round(p.fim / VELOCIDADE, 3)) for p in palavras]
    return audio, palavras, aviso


def sintetizar(texto: str, saida: Path, voz: str = VOZ_PADRAO, velocidade: float = 1.0) -> dict:
    modelo()
    with _lock:
        _preparar_voz(voz)
        t = 0.12
        blocos, palavras, avisos = [silencio(t)], [], []
        for frase, pausa in trechos(re.sub(r"(?<=\d)\.(?=\d)", "§", texto), ".!?…"):  # 3.657 não é fim de frase
            frase = frase.replace("§", ".")
            audio, ps, aviso = _frase(frase)
            palavras += [Palavra(p.palavra, round(p.inicio + t, 3), round(p.fim + t, 3)) for p in ps]
            blocos += [audio, silencio(pausa)]
            t += len(audio) / SR + pausa
            if aviso:
                log.warning(aviso)
                avisos.append(aviso)
        return gravar(blocos, palavras, saida, {"motor": "chatterbox", "avisos": avisos})
