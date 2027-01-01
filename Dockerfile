# Nothing here depends on the processor, so only the last stage is built for each
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile
COPY . .
RUN yarn build && mkdir /data

FROM --platform=$BUILDPLATFORM node:24-alpine AS packages
WORKDIR /app
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --production && yarn cache clean

FROM node:24-alpine
ENV NODE_ENV=production DATA_DIR=/data PORT=8080 BRAND_DIR=/brand
WORKDIR /app
COPY --from=packages /app/node_modules ./node_modules
COPY package.json LICENSE ./
COPY server ./server
COPY shared ./shared
COPY --from=build /app/dist ./dist
COPY --from=build --chown=node:node /data /data
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
	CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1
CMD ["node", "server/main.ts"]
