#!/usr/bin/env bash
# Builds the Pages site directory from tracked files. Used by the release deploy and the checks.
set -euo pipefail
out="${1:-site}"
test -f index.html
test -f .well-known/assetlinks.json
python3 -m json.tool .well-known/assetlinks.json >/dev/null
rm -rf "$out"
mkdir "$out"
cp index.html "$out/"
cp -r .well-known "$out/"
touch "$out/.nojekyll"
test -f "$out/.well-known/assetlinks.json" && test -f "$out/.nojekyll" && test -f "$out/index.html"
