---
name: flujo-prp-hilo
description: "Flujo corto para hilos en la nube (sin Codex, Gemini, Playwright local ni MCP de producción): implementa una issue de GitHub en una rama, valida, revisa y abre la PR en borrador referenciándola. No migra producción, no despliega funciones y no fusiona. Úsala cuando un hilo de proyecto reciba «implementa la issue N» o «siguiente issue»."
argument-hint: "[issue N]"
---

# Flujo PRP para hilos

Un hilo implementa **una issue** y se para en la PR. Producción, fusión y bocetos los gestiona quien coordina; la revisión visual la hace el usuario en la preview de Vercel.

El hilo corre en la nube: **no tiene las skills globales** (`/prp-*`, `/nueva-feature`…), solo las de este repo. Todo lo necesario está aquí y en el `CLAUDE.md`.

## 1. Arranque

1. Lee la issue (cuerpo y comentarios), la regla del área en `.claude/rules/` y, si toca UI o producto, `DESIGN.md`, `PRODUCT.md` y `docs/producto.md`.
2. Elige nivel y dilo en una línea:
   - **N1**: UI o lógica pura, sin migración ni RPC.
   - **N2**: migración, RPC o RLS acotadas.
   - **N3**: varias áreas o bloques independientes. Se implementa solo la parte pedida y se avisa de las siguientes.
3. Si ni la issue ni `docs/producto.md` resuelven una decisión de producto, junta todas las dudas en **una sola** pregunta con tu recomendación primero; si no, no preguntes.

## 2. Plan

En N2 y N3, antes de tocar código, escribe un plan corto como comentario de la issue (nunca como fichero del repo): ficheros afectados, patrón existente que se imita, SQL y firmas nuevas, tests esperados y criterio de «hecho». Se sigue sin esperar aprobación. Si el comentario ya trae un plan, úsalo.

## 3. Implementación

- Rama desde `origin/master` (`feat/`, `fix/`, `docs/`, `chore/`). Commits convencionales, sin atribuciones. Nada de secretos.
- Test primero: debe fallar por el motivo correcto antes de implementar. Un bug se arregla con un test de regresión.
- Pasos pequeños, comprobando los tests tras cada uno. Reutiliza lo que ya exista.
- Migraciones compatibles hacia atrás (se aplican solas al fusionar; ver «Notas» del `CLAUDE.md`). Tablas nuevas: plantilla RLS, test pgTAP y ampliar `supabase/seed.sql`.
- Todo lo hace este hilo; no se delega en otras herramientas.

## 4. Validación

Local y solo de lo tocado, como dice la sección «CI» del `CLAUDE.md`. La suite completa, pgTAP y E2E los ejecuta el CI de la PR: espera a que esté en verde y arregla solo lo que falle. Lo que no se pueda ejecutar se dice tal cual, no se da por bueno. Después, `/code-review high` y se aplica lo que se sostenga, con un test por cada arreglo de lógica. Si cambia la UI, pasa además la comprobación de `.claude/rules/break-ui.md` (datos incómodos): un caso que rompa lo que cambia se arregla antes de marcar la PR como lista.

## 5. PR y mensaje final

- En el mismo cambio: decisión de producto nueva al Decisions Log de `docs/producto.md`; notas técnicas a la regla de su área en `.claude/rules/`, nunca a `CLAUDE.md`. Lo que quede a medias, como comentario o issue nueva; nada de ficheros de estado.
- Commit, push y PR **en borrador** con `Closes #N` (autorizado).
- El mensaje final lleva: qué se hizo, enlace de la PR, resultado de las comprobaciones locales y del CI, y **«Pendiente para quien coordina»** si aplica: secretos o pasos manuales, y las migraciones que el cliente nuevo **necesite antes** de que termine el despliegue (solo esas se aplican a mano con `apply_migration`; el resto se aplican solas al fusionar).
- Si cambia la UI, sigue «Revisión visual por preview» del `CLAUDE.md` («Ya puedes revisar la preview», enlace y pasos) sin abrir la app ni hacer capturas, y sin parar el hilo a esperar.

## Límites

- No fusiona, no aplica migraciones en producción, no despliega funciones a mano, no toca `.env*`.
- Una issue por hilo; no encadena la siguiente.
- UI grande sin boceto aprobado: no la inventes. Prepara el boceto como dice «Diseño» en el `CLAUDE.md` (con sus animaciones, verificadas con `impeccable animate`) y para hasta el visto bueno.
- El repo es público: sin nombres propios ni datos sensibles; nunca tokens ni claves.
- Habla en español.
