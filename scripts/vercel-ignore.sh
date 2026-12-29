#!/usr/bin/env bash
# Ignored Build Step de Vercel: exit 0 salta el build, exit 1 construye.
# Solo se salta si TODOS los archivos cambiados desde el último despliegue
# son no-runtime conocidos (docs, skills, tests, e2e, supabase, android…).
# Ante cualquier duda —sin base comparable, lista vacía, error o un archivo
# que no está en la lista no-runtime— se construye.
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

# No-runtime = lo que seguro no entra en el bundle web ni en su build.
# Todo lo demás —src/, public/, scripts/, config de raíz o cualquier
# archivo desconocido— cuenta como runtime y construye.
runtime="$(printf '%s\n' "$changed" | grep -Ev \
  -e '\.(test|spec)\.[tj]sx?$' \
  -e '^(docs|\.claude|\.agents|\.impeccable|\.github|e2e|supabase|android)/' \
  -e '\.md$' \
  || true)"

if [ -n "$runtime" ]; then
  exit 1
fi
exit 0
