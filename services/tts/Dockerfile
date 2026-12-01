FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends libsndfile1 ffmpeg curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# PyTorch só de CPU (a VPS não tem GPU): ~10x menor que o pacote padrão
RUN pip install --no-cache-dir torch==2.6.0 torchaudio==2.6.0 --index-url https://download.pytorch.org/whl/cpu
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# Kokoro (motor reserva): o pacote pede numpy 2, o Chatterbox fixa numpy 1.26, e o Kokoro funciona com ele
RUN pip install --no-cache-dir --no-deps kokoro-onnx==0.6.1 && \
    pip install --no-cache-dir espeakng-loader==0.2.4 onnxruntime==1.32.0 phonemizer==3.6.0
# Kokoro (motor reserva), ~120 MB. Os modelos do Chatterbox e do Whisper baixam no 1º start para /cache (volume).
RUN mkdir /models && \
    curl -sSL -o /models/kokoro-v1.0.int8.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.int8.onnx && \
    curl -sSL -o /models/voices-v1.0.bin https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
COPY *.py ./
ENV KOKORO_MODEL_DIR=/models DATA_DIR=/data/public VOZES_DIR=/vozes HF_HOME=/cache/hf \
    TTS_MOTOR=chatterbox PYTHONWARNINGS=ignore
EXPOSE 8000
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
