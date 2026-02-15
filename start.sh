#!/bin/bash

# browser-agent startup script

echo "Starting browser-agent..."

# Check if node_modules exists
if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

# Check if playwright browsers are installed
if [ ! -d "$HOME/.cache/ms-playwright" ] && [ ! -d "$HOME/Library/Caches/ms-playwright" ]; then
  echo "Installing Playwright browsers..."
  npx playwright install chromium
fi

# Create directories if they don't exist
mkdir -p screenshots
mkdir -p audit

# Start the agent
node agent.js
