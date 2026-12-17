# Blackwing Station 2 — Production Cloud Run Dockerfile (Node 22 Native TS)
# Preserves PORT=3000, Rule 001, Firebase Auth, Firestore persistence, and $0 spend lock.
FROM node:22-slim AS builder

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM node:22-slim AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV ALLOW_PAID_FALLBACK=false

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/server ./server
COPY --from=builder /app/compiler_tools ./compiler_tools
COPY --from=builder /app/blocker_doctor ./blocker_doctor
COPY --from=builder /app/gemini_agent ./gemini_agent
COPY --from=builder /app/config ./config
COPY --from=builder /app/docs ./docs
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/firebase-applet-config.json ./firebase-applet-config.json
COPY --from=builder /app/firebase-blueprint.json ./firebase-blueprint.json
COPY --from=builder /app/firestore.rules ./firestore.rules
COPY --from=builder /app/metadata.json ./metadata.json

RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 3000
CMD ["node", "server.ts"]
