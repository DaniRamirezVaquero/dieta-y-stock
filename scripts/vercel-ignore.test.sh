#!/usr/bin/env bash
# Verifica scripts/vercel-ignore.sh contra un repo sintético.
# Convenio Vercel: exit 0 = saltar el build, exit 1 = construir.
set -u
SCRIPT="$(cd "$(dirname "$0")" && pwd)/vercel-ignore.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cd "$TMP" || exit 1
git init -q -b master
git config user.email test@test; git config user.name test
mkdir -p docs src/lib .claude/skills supabase/migrations e2e public
for f in docs/producto.md src/App.tsx src/lib/x.test.ts .claude/skills/a/SKILL.md \
         supabase/migrations/1.sql e2e/a.spec.ts public/icon.png index.html package.json; do
  mkdir -p "$(dirname "$f")"; echo base > "$f"
done
git add -A; git commit -qm base
BASE="$(git rev-parse HEAD)"
fail=0
check() { # nombre esperado [env...]
  local nombre="$1" esperado="$2"; shift 2
  env "$@" bash "$SCRIPT" >/dev/null 2>&1
  local rc=$?
  if [ "$rc" -eq "$esperado" ]; then echo "ok   $nombre (exit $rc)"; else echo "FALLO $nombre: exit $rc, esperado $esperado"; fail=1; fi
}
commit() { echo cambio >> "$1"; git add -A; git commit -qm "$2"; }

commit docs/producto.md docs;            check "docs-only salta" 0
commit .claude/skills/a/SKILL.md skills; check "skills salta" 0
commit src/lib/x.test.ts tests;          check "tests salta" 0
commit supabase/migrations/1.sql mig;    check "migración salta web" 0
commit e2e/a.spec.ts e2e;                check "e2e salta" 0
commit src/App.tsx codigo;               check "código construye" 1
commit docs/producto.md docs2
check "push múltiple con código anterior construye" 1 "VERCEL_GIT_PREVIOUS_SHA=$BASE"
commit public/icon.png public;           check "public construye" 1
commit package.json deps;                check "package.json construye" 1
commit index.html index;                 check "index.html construye" 1
echo nuevo > herramienta.config.js; git add -A; git commit -qm desconocido
check "archivo desconocido construye" 1
check "base inválida cae a HEAD^" 1 "VERCEL_GIT_PREVIOUS_SHA=0000000000000000000000000000000000000000"
check "redespliegue mismo commit construye" 1 "VERCEL_GIT_PREVIOUS_SHA=$(git rev-parse HEAD)"
exit $fail
