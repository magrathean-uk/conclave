#!/bin/sh
# Optional rebuild of texture inputs from the original scene exports.
set -eu
exec node "$(dirname "$0")/materials.mjs" "${1:?Provide the assets/world directory}"
