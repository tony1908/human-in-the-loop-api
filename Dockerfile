FROM node:20-slim AS base

# --- Stage 1: Install & Build ---
FROM base AS build

WORKDIR /build

# Copy x402-sui dependency (local package)
COPY x402-sui/package.json x402-sui/
COPY x402-sui/dist/ x402-sui/dist/

# Copy API package manifests and install all deps (including devDeps for tsc)
COPY human-in-the-loop-api/package.json human-in-the-loop-api/
COPY human-in-the-loop-api/tsconfig.json human-in-the-loop-api/
COPY human-in-the-loop-api/tsconfig.build.json human-in-the-loop-api/

WORKDIR /build/human-in-the-loop-api
RUN npm install

# Copy source and build (excluding tests via tsconfig.build.json)
COPY human-in-the-loop-api/src/ src/
RUN npx tsc -p tsconfig.build.json

# Prune devDependencies for production image
RUN npm prune --omit=dev

# Replace symlink with actual copy so x402-sui resolves deps from node_modules
RUN rm -rf node_modules/x402-sui && \
    cp -r /build/x402-sui node_modules/x402-sui

# --- Stage 2: Production image ---
FROM base AS production

WORKDIR /app

COPY --from=build /build/human-in-the-loop-api/dist ./dist
COPY --from=build /build/human-in-the-loop-api/node_modules ./node_modules
COPY --from=build /build/human-in-the-loop-api/package.json ./

ENV NODE_ENV=production
EXPOSE 4022

CMD ["node", "dist/index.js"]
