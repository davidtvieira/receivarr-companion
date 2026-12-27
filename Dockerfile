FROM node:22-bookworm-slim

WORKDIR /app
COPY package.json ./
COPY src ./src

ENV NODE_ENV=production DATA_DIR=/data
RUN mkdir /data && chown node:node /data
VOLUME /data
USER node

EXPOSE 8998
HEALTHCHECK --interval=30s --timeout=6s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8998)+'/about.json').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "src/server.js"]
