#!/usr/bin/env bash
set -e

if [ -z "${GROQ_API_KEY}" ]; then
  echo "GROQ_API_KEY is not set"
  exit 1
fi

cat > config.js <<EOF
const CONFIG = {
  GROQ_API_KEY: "${GROQ_API_KEY}"
};
EOF
