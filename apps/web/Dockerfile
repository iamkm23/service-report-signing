FROM node:20-alpine AS builder
WORKDIR /app
COPY apps/web/package.json ./package.json
RUN npm install
COPY apps/web ./
# Build arg: internal API URL for Next.js rewrites (no NEXT_PUBLIC needed — browser uses relative /api)
ARG API_URL=http://api:3001
ENV API_URL=$API_URL
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/next.config.mjs ./next.config.mjs
# public is optional — Next.js works without it
RUN mkdir -p ./public
EXPOSE 3000
CMD ["npm", "start"]
