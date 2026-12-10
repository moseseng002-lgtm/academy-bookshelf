# Recipe for the Academy Bookshelf container.
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=3000 \
    LIBRARY_DIR=/library

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server.js ./
COPY public ./public
# The sample book is copied in so you can try the app before adding your own books.
COPY sample-library /library

USER node
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "server.js"]
