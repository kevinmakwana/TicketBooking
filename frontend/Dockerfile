# Build from repository root: docker compose build frontend
# If `npm run test` is missing in the container, rebuild so COPY picks up latest frontend/package.json.
FROM node:20-alpine AS runner
WORKDIR /app

COPY package.json package-lock.json ./
COPY scripts/postinstall.cjs ./scripts/postinstall.cjs
COPY frontend ./frontend

RUN npm ci -w frontend

WORKDIR /app/frontend

ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

# Server-side fetches (RSC) use Docker service name; browser uses NEXT_PUBLIC_* above
ENV INTERNAL_API_URL=http://backend:4000

ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

EXPOSE 3000
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

CMD ["npm", "run", "start"]
