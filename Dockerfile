FROM node:22-slim AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web ./
COPY data/results.json /app/data/results.json
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY pyproject.toml README.md ./
COPY nikasha ./nikasha
RUN pip install --no-cache-dir -e . && useradd --system nikasha
COPY data ./data
COPY banks ./banks
COPY --from=web /app/web/dist ./web/dist
USER nikasha
EXPOSE 8000
CMD ["sh", "-c", "exec python -m nikasha serve --host 0.0.0.0 --port ${PORT:-8000}"]
