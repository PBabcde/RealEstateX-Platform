
FROM node:24

WORKDIR /app

RUN npm install -g pnpm

COPY . .

RUN pnpm install --dangerously-allow-all-builds 
RUN pnpm run build

ENV NODE_ENV=production

EXPOSE 3000
LABEL coolify.traffic=internal

CMD ["npm", "run", "start"]


 
