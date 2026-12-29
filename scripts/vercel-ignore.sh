#!/usr/bin/env bash
# Ignored Build Step de Vercel: exit 0 salta el build, exit 1 construye.
# Solo se salta si TODOS los archivos cambiados desde el último despliegue
# son no-runtime (docs, skills, tests, e2e, supabase, android…). Ante
# cualquier duda —sin base comparable, lista vacía, error— se construye.
set -u
cd "$(git rev-parse --show-toplevel 2>/dev/null)" || exit 1

base="${VERCEL_GIT_PREVIOUS_SHA:-}"
if [ -z "$base" ] || ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  base="HEAD^"
fi
# Redespliegue del mismo commit: construir.
if [ "$(git rev-parse "$base" 2>/dev/null)" = "$(git rev-parse HEAD)" ]; then
  exit 1
fi

changed="$(git diff --name-only "$base" HEAD 2>/dev/null)" || exit 1
[ -n "$changed" ] || exit 1

# Runtime = lo que entra en el bundle web o en su build. Los tests dentro
# de src/ no entran; el resto de src/ sí.
runtime="$(printf '%s\n' "$changed" | grep -Ev \
  -e '\.(test|spec)\.[tj]sx?$' \
  -e '^(docs|\.claude|\.agents|\.impeccable|\.github|e2e|supabase|android)/' \
  -e '\.md$' \
  | grep -E \
  -e '^src/' \
  -e '^public/' \
  -e '^scripts/' \
  -e '^(index\.html|package\.json|package-lock\.json|vite\.config\.ts|tsconfig[^/]*\.json|vercel\.json|components\.json)$' \
  || true)"

if [ -n "$runtime" ]; then
  exit 1
fi
exit 0
