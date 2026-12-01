#!/bin/bash
set -e

echo "1/4 - Extracting version from package.json..."
VERSION=$(node -p "require('./package.json').version")
echo "Version: $VERSION"

echo "2/4 - Installing dependencies..."
npm ci

echo "3/4 - Building Angular project for production..."
npm run build -- --configuration production

echo "4/4 - Building Docker image..."
docker build -t furrify-site:latest -t furrify-site:$VERSION .

echo "Build complete!"
echo "- furrifysite:latest"
echo "- furrifysite:$VERSION"
