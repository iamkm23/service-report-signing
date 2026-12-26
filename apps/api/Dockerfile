FROM node:20-alpine
WORKDIR /app
# Install deps
COPY apps/api/package.json ./package.json
RUN npm install --omit=dev
# Copy source
COPY apps/api/src ./src
# If you have any top-level config the API reads, copy it (optional)
# COPY .env ./
EXPOSE 3001
ENV NODE_ENV=production
CMD ["node", "src/index.js"]
