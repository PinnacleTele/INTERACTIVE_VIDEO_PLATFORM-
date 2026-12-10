FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl
COPY package*.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
# ffmpeg/ffprobe: read real video duration and convert uploads to 1080p / 720p
RUN apk add --no-cache openssl ffmpeg
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY package.json ./
RUN mkdir -p /data/uploads
EXPOSE 4000
# Apply migrations, then start (the server seeds a demo org on an empty database).
# TMPDIR on the uploads volume: finished uploads are moved into place instead of copied.
CMD ["sh", "-c", "mkdir -p \"${TMPDIR:-/tmp}\" && npx prisma migrate deploy && node dist/index.js"]
