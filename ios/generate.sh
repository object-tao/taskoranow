#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
node build-engine.mjs
node build-icon.mjs
xcodegen generate
