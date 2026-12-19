#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
node build-engine.mjs
node build-icon.mjs
cp TaskoraNow/Assets.xcassets/AppIcon.appiconset/AppIcon.png Watch/Assets.xcassets/AppIcon.appiconset/
xcodegen generate
