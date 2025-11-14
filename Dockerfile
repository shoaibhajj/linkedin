FROM node:20-slim

# Install playwright dependencies
RUN apt-get update && \
    apt-get install -y wget ca-certificates libnss3 libatk1.0-0 libcups2 libx11-xcb1 libxcb1 libxcomposite1 libxdamage1 libxrandr2 libgbm1 libasound2 libpangocairo-1.0-0 libxss1 && \
    rm -rf /var/lib/apt/lists/*

# Set working dir
WORKDIR /app

# Copy package and install
COPY package.json package-lock.json* ./
RUN npm ci --production

# Copy app
COPY . .

# Ensure Playwright Chromium is installed
RUN npx playwright install --with-deps chromium

# Expose port
ENV PORT 3000
EXPOSE 3000

CMD ["node", "server.js"]
