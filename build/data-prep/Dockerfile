FROM python:3.12-slim
WORKDIR /app

RUN pip install --no-cache-dir pillow requests

COPY --from=project scripts ./scripts
CMD ["sh", "-c", "python3 scripts/prepare_data.py && python3 scripts/fetch_textures.py"]
