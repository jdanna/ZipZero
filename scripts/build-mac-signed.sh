#!/bin/bash
set -e
cd "$(dirname "$0")/.."

if [ -f .env ]; then
  export $(grep -v '^#' .env | grep -v '^$' | xargs)
fi

REQUIRED_VARS=(APPLE_ID APPLE_APP_SPECIFIC_PASSWORD APPLE_TEAM_ID CSC_NAME)
missing=()
for v in "${REQUIRED_VARS[@]}"; do
  if [ -z "${!v}" ]; then missing+=("$v"); fi
done

if [ ${#missing[@]} -ne 0 ]; then
  echo "Missing required env vars: ${missing[*]}"
  echo "Populate .env with these values before building."
  exit 1
fi

echo "Building ZipZero (mac, signed + notarized)..."
npx electron-builder --mac
