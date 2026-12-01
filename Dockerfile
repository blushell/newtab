# newtab — a calm new tab page with Claude usage, served by a tiny Node server.
FROM node:22-alpine

LABEL org.opencontainers.image.title="newtab" \
      org.opencontainers.image.description="A calm new tab page with weather, Claude usage and GitHub activity" \
      org.opencontainers.image.source="https://github.com/blushell/newtab" \
      net.unraid.docker.icon="https://raw.githubusercontent.com/blushell/newtab/main/assets/logo.png" \
      net.unraid.docker.webui="http://[IP]:[PORT:8080]/"

ENV NODE_ENV=production \
    PORT=8080
WORKDIR /app

COPY server/ ./server/
COPY public/ ./public/

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" >/dev/null || exit 1

CMD ["node", "server/server.js"]
