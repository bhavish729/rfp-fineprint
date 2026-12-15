# The app as it runs locally: Node runs the TypeScript directly and serves the built UI from dist/.
FROM node:26-slim
WORKDIR /app
# pnpm's own standalone build, pinned by checksum (the npm bundled in this image fails to install packages).
ADD --checksum=sha256:1ff4db79e0b3d029189e7c1ae8e23e7de1ea0136f180e7e87fcbb283af1e0ee4 https://github.com/pnpm/pnpm/releases/download/v12.28.0/pnpm-linux-x64.tar.gz /tmp/pnpm.tgz
RUN mkdir /opt/pnpm && tar -xzf /tmp/pnpm.tgz -C /opt/pnpm && rm /tmp/pnpm.tgz \
 && ln -s "$(find /opt/pnpm -type f -name pnpm | head -1)" /usr/local/bin/pnpm && pnpm --version
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile
COPY server ./server
COPY dist ./dist
# Demo data built by `pnpm seed`: the container's disk does not survive sleep, so it always wakes with this.
COPY seed ./data
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 RAG_OUT=/app/data/rag-out/
EXPOSE 8787
CMD ["node", "server/index.ts"]
