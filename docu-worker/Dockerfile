# 여백과 결 일대기 다큐드라마 AI · FFmpeg 렌더링 워커 (Google Cloud Run)
FROM python:3.11-slim

# FFmpeg 및 한국어 자막용 Noto Sans CJK 폰트 설치
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    fonts-noto-cjk \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -U -r requirements.txt

COPY app ./app

ENV PORT=8080
ENV PYTHONUNBUFFERED=1

EXPOSE 8080
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
