---
name: flujo-prp-hilo
description: "Flujo corto para hilos en la nube (sin Codex, Gemini, Playwright local ni MCP de producción): implementa una issue de GitHub en una rama, valida, revisa y abre la PR en borrador referenciándola. No migra producción, no despliega funciones y no fusiona. Úsala cuando un hilo de proyecto reciba «implementa la issue N» o «siguiente issue»."
argument-hint: "[issue N]"
---

# Flujo PRP para hilos

Un hilo implementa **una issue** y se para en la PR. Producción, fusión y bocetos los gestiona quien coordina; la revisión visual la hace el usuario en la preview de Vercel.

## 1. Arranque

1. Lee la issue de GitHub (cuerpo y comentarios), la regla del área en `.claude/rules/` y, si toca UI, `DESIGN.md`, `PRODUCT.md` y `docs/producto.md` si la issue toca una decisión de producto.
2. Elige nivel y dilo en una línea:
   - **N1**: UI o lógica pura, sin migración ni RPC. Sin fichero de plan.
   - **N2**: migración, RPC o RLS acotadas. `/prp-plan` y se sigue sin parar.
   - **N3**: varias áreas o bloques independientes. Se implementa solo la parte pedida y se avisa de las siguientes.
3. Si la issue ni `docs/producto.md` resuelven una decisión de producto, junta todas las dudas en **una sola** pregunta con tu recomendación primero; si no, no preguntes.

## 2. Implementación

- `/prp-implement <plan>` (N2/N3) o `/nueva-feature` (N1). Tests en todo lo nuevo; un bug se arregla con un test de regresión.
- Rama desde `origin/master`. Commits convencionales, sin atribuciones. Nada de secretos.
- Tablas nuevas: plantilla RLS del `CLAUDE.md`, test pgTAP y ampliar `supabase/seed.sql`.
- Todo lo hace este hilo; no se delega en otras herramientas.

## 3. Validación

Local, rápida y solo de lo tocado: `npm run typecheck`, `npm run lint` y `npx vitest run <ficheros afectados>` (no la suite entera). `npm run build` si cambia algo de build o de rutas. La suite completa con cobertura, `db:test` (pgTAP) y el E2E los ejecuta el CI de la PR (`.github/workflows/ci.yml`): espera a que esté en verde y, si falla, arregla solo lo que falló. Lo que no se pueda ejecutar se dice tal cual, no se da por bueno.

Luego `/code-review high` y se aplica lo que se sostenga, con un test por cada arreglo de lógica.

## 4. Cerrar la issue (en el mismo cambio)

- La PR lleva `Closes #N`: la issue se cierra al fusionar, no a mano antes. Lo que quede a medias o aparezca por el camino, como comentario en la issue o issue nueva con sus etiquetas; nada de ficheros de estado.
- Una decisión de producto nueva, al Decisions Log de `docs/producto.md` con fecha y motivo.
- Notas técnicas a la regla de su área en `.claude/rules/`, nunca a `CLAUDE.md`.

## 5. PR y mensaje final

Push y PR en borrador con `Closes #N`. El mensaje final lleva: qué se hizo, enlace de la PR, resultado de las comprobaciones locales y del CI, y una lista **«Pendiente para quien coordina»** con, si aplica:

- migraciones nuevas por aplicar con `apply_migration` (nombre del fichero, sin fecha) **antes** de fusionar;
- secretos o pasos manuales;
- si hay UI: **«Ya puedes revisar la preview»** con el enlace de Vercel de la PR y los pasos de la sección siguiente.

## Revisión visual de la PR (si cambia la UI)

No abras la app ni hagas capturas. Cuando la PR exista:

1. Saca la URL de preview: espera a que `vercel[bot]` comente la PR y lee el enlace `[Preview](…)` con `gh api repos/daniramirezvaquero/dieta-y-stock/issues/<n>/comments`. Si tarda, el MCP de Vercel (`list_deployments` / `get_deployment`) la da igual.
2. Dile al usuario «Ya puedes revisar la preview» con ese enlace y pasos concretos: a qué pantalla entrar y con qué usuario o datos, qué mirar (a 390 px, en claro y oscuro, textos largos o plurales que no desborden ni se monten) y qué ha cambiado respecto a antes.
3. No dejes el hilo parado esperando: sigue con el CI y el resto del flujo. Si el usuario ve algo, se corrige en otra PR.

## Límites

- No fusiona, no aplica migraciones en producción, no despliega funciones a mano, no toca `.env*`.
- Una issue por hilo; no encadena la siguiente.
- Pantalla nueva o rediseñada (o tarjeta que cambia, o controles que cambian de patrón): no la inventa. Si no hay boceto aprobado por el usuario, lo prepara así y para:
  1. Un subagente con `model: opus` diseña el boceto (lee antes `DESIGN.md` y `PRODUCT.md`).
  2. Lo construye como **artefacto de Claude** (desde el 18-12-2026; no HTML adjunto) y enlaza el artefacto en el mensaje, para que el usuario pueda señalar elementos y mencionarlos en el chat. Los HTML antiguos se quedan. Nunca un enlace a GitHub, donde solo se ve el código.
  3. Una vez aprobado, la implementación la hacen subagentes con `model: sonnet`.
- El repo es público: en issues, PR, commits y docs, sin nombres propios de personas ni datos sensibles («usuario 1» / «usuario 2», «el nutricionista»); nunca tokens ni claves.
- Habla en español.
