#!/bin/sh
# Writes the app's runtime configuration (env.js) from environment variables on container start.
# Which values exist and which variable each comes from is defined once, in runtime-env.variables.json.
set -eu

VARIABLES_FILE=/etc/furrify/runtime-env.variables.json
OUTPUT_FILE=/usr/share/nginx/html/env.js

# Escape backslashes and double quotes so the values are safe inside JS string literals.
js_escape() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'; }

# The file holds one `"valueName": "VARIABLE_NAME"` pair per line; turn each into `valueName VARIABLE_NAME`.
pairs=$(sed -n 's/^[[:space:]]*"\([A-Za-z0-9_]*\)"[[:space:]]*:[[:space:]]*"\([A-Z0-9_]*\)".*$/\1 \2/p' "$VARIABLES_FILE")

missing=""
entries=""
# Fed through a here-document (not a pipe) so the loop runs in this shell and keeps `missing` / `entries`.
while read -r key variable; do
    [ -n "$key" ] || continue
    value=$(printenv "$variable" || true)
    if [ -z "$value" ]; then
        missing="$missing $variable"
        continue
    fi
    entries="$entries    $key: \"$(js_escape "$value")\",
"
    echo "furrify-env: $key=$value"
done <<PAIRS
$pairs
PAIRS

if [ -n "$missing" ]; then
    echo "furrify-env: missing required environment variables:$missing" >&2
    exit 1
fi

printf 'window.__FURRIFY_ENV__ = {\n%s};\n' "$entries" > "$OUTPUT_FILE"
echo "furrify-env: wrote $OUTPUT_FILE"
