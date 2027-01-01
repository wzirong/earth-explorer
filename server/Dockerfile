# 在仓库根目录执行: docker build -f server/Dockerfile -t earth-explorer .
FROM node:22-slim
WORKDIR /app
COPY server/package.json server/package-lock.json server/
RUN cd server && npm ci --omit=dev
COPY . .
ENV DATA_DIR=/data PORT=8765
VOLUME /data
EXPOSE 8765
CMD ["node", "server/index.js"]
