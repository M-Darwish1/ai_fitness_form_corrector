FROM python:3.11-slim-bookworm

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app

RUN apt-get update \
    && apt-get install --no-install-recommends -y libgl1 libglib2.0-0 libgomp1 libportaudio2 \
    && rm -rf /var/lib/apt/lists/*

COPY Website/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY Website/ .
COPY Android/assetlinks.json /app/android-assetlinks.json

EXPOSE 8000
CMD ["uvicorn", "deployment:app", "--host", "0.0.0.0", "--port", "8000"]
