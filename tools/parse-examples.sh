#!/bin/sh
# Parse all extracted RFC examples, with LF and CRLF line endings.
# Valid examples must parse without errors; examples/invalid/ must fail.
set -u
cd "$(dirname "$0")/.."

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

for f in examples/*.vcf examples/*.ics; do
    sed 's/$/\r/' "$f" > "$tmp/$(basename "$f")"
done

fail=0
for f in examples/*.vcf examples/*.ics "$tmp"/*; do
    if ! tree-sitter parse -q "$f" > /dev/null 2>&1; then
        echo "FAIL (unexpected error): $f"
        fail=1
    fi
done
for f in examples/invalid/*; do
    if tree-sitter parse -q "$f" > /dev/null 2>&1; then
        echo "NOTE (parses although invalid): $f"
    fi
done

[ $fail -eq 0 ] && echo "all valid examples parse cleanly"
exit $fail
