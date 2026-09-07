#!/bin/bash
set -e
cd "$(dirname "$0")/.."

echo "Building ZipZero (mac, unsigned)..."
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac \
  --config.mac.identity=null \
  --config.mac.hardenedRuntime=false \
  --config.afterSign=null
