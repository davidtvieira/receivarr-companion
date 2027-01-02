# An exact version, so every build is made of the same things. To update: the new tag and its digest, both.
FROM node:22.24.0-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e

WORKDIR /app
COPY package.json ./
COPY src ./src

# HOST: inside a container, the ports opened decide who can reach it.
ENV NODE_ENV=production DATA_DIR=/data HOST=0.0.0.0
RUN mkdir /data && chown node:node /data
VOLUME /data
USER node

EXPOSE 8998
HEALTHCHECK --interval=30s --timeout=6s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8998)+'/about.json').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "src/server.js"]
