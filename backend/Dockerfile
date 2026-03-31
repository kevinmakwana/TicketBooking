# Build from repository root: docker compose build backend
FROM node:20-alpine AS runner
WORKDIR /app

COPY package.json package-lock.json ./
COPY scripts/postinstall.cjs ./scripts/postinstall.cjs
COPY backend ./backend

# Fail the image build if app .ts/.tsx (outside src/generated) uses executeRaw.
# BusyBox grep has no --exclude-dir; use find -prune + xargs -r (skip if no files).
RUN sh -c '! find /app/backend/src \( -path "*/generated/*" -o -path "*/generated" \) -prune -o -type f \( -name "*.ts" -o -name "*.tsx" \) -print0 | xargs -0 -r grep -lE "executeRaw" 2>/dev/null | head -1 | grep -q .'

RUN npm ci -w backend

WORKDIR /app/backend
RUN npx prisma generate
RUN npm run build

EXPOSE 4000
ENV NODE_ENV=production
ENV PORT=4000

# Apply migrations then start API (DATABASE_URL comes from compose)
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
