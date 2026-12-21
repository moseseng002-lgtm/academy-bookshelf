# Recipe for the Academy Bookshelf container.

# Step 1: install the packages on the build machine's own processor. The packages are plain
# JavaScript, so they work on both Intel/AMD and ARM. Installing them inside an emulated ARM
# machine made the ARM build crash now and then ("Illegal instruction").
# --omit=optional leaves out @napi-rs/canvas, a native drawing add-on of pdfjs-dist that the
# server never loads (it only sends the PDF viewer's files to the browser).
FROM --platform=$BUILDPLATFORM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --omit=optional && npm cache clean --force

# Step 2: the container that runs the bookshelf.
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=3000 \
    LIBRARY_DIR=/library

WORKDIR /app
COPY package.json package-lock.json ./
COPY --from=deps /app/node_modules ./node_modules

COPY server.js ./
COPY public ./public
# The Android app for the smartboards, when the release build has put it here (see the "Get the app" page).
COPY apps ./apps
# The sample book is copied in so you can try the app before adding your own books.
COPY sample-library /library

USER node
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "server.js"]
