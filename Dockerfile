FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl tesseract-ocr tesseract-ocr-eng tesseract-ocr-hin espeak-ng && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY server.js accounts.js llm-extract.js ./
COPY public ./public
COPY LICENSE README.md THIRD-PARTY-NOTICES.md SPEECH-SOURCE.md ./
COPY scripts/fetch-browser-assets.sh ./scripts/fetch-browser-assets.sh
RUN sh scripts/fetch-browser-assets.sh && mkdir -p /app/data
# The judging image is local-only. Hosted QA retains its own existing configuration.
RUN printf '%s\n' 'window.BOLKHATA_CLOUD=null;document.getElementById("account-status").textContent="Hosted account config is not set in this local judging image. Use the fictional local demo. Existing private account records are not opened.";' > /app/public/cloud-config.js
VOLUME ["/app/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||8080)+'/',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
CMD ["node", "server.js"]
