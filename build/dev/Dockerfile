FROM node:22-alpine
WORKDIR /app

COPY --from=project package.json ./
RUN npm install --no-audit --no-fund

COPY --from=project tsconfig.json vite.config.ts index.html ./
COPY --from=project cosmic ./cosmic
COPY --from=project src ./src
COPY --from=project public ./public

EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]
