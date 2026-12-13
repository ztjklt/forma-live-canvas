#!/bin/bash
# Build an isolated upload directory. Runtime credentials stay on Railway.
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(mktemp -d)
mkdir -p "$out"/{server,src,vendor}
node_modules/.bin/vite build --mode railway --outDir "$out/dist" --emptyOutDir
cp server/*.{js,html} "$out/server/"
cp src/*.js "$out/src/"
cp -R node_modules/ws "$out/vendor/"
echo '{"type":"module"}' > "$out/package.json"
cat > "$out/Dockerfile" <<'DOCKER'
FROM node:24-slim
WORKDIR /app
COPY --chown=node:node . .
RUN mv vendor node_modules
USER node
CMD ["node","server/railway.js"]
DOCKER
echo "Railway upload directory: $out"
