# Build stage
FROM node:18-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

# Production stage
FROM node:18-alpine
WORKDIR /app
COPY --from=build /app/package*.json ./
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/firebase-applet-config.json ./
# .envは通常イメージに含めず、実行時に渡すが、ローカルテスト用にコピーするかは運用次第。
# 今回はdocker-composeで渡すので、Dockerfileには含めない。

EXPOSE 3000
CMD ["node", "dist/server.cjs"]
