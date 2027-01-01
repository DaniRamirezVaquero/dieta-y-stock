# Skills de terceros instaladas en este repo

Instaladas con `npx skills@latest add … --agent claude-code --project`, ámbito
proyecto. Fuente, commit y hash de cada una en `skills-lock.json` (raíz).

## emilkowalski/skills — MIT

17 skills: animate-expo, animation-vocabulary, apple-design, ask-emil,
ask-sonner, break-ui, choreograph, emil-design-eng, fix-layout-shift,
gestures, improve-animations, learn-taste, mobile-native, pick-ui-library,
prototype, ui-research, write-swift.
Fuente: https://github.com/emilkowalski/skills (commit 3ee2f065).
Licencia MIT: https://github.com/emilkowalski/skills/blob/main/LICENSE

## ibelick/skills — MIT

1 skill: extract-taste.
Fuente: https://github.com/ibelick/skills (commit 301548b6).
Licencia MIT: https://github.com/ibelick/skills/blob/main/LICENSE
Incluye `@neueface/annotate` vendorizado en `extract-taste/canvas/annotate.js`
con su aviso MIT en el propio archivo.

## pbakaus/impeccable — Apache-2.0

1 skill (`impeccable`, versión 4.13.22) y el agente `.claude/agents/impeccable-motion-reviewer.md`.
Fuente: https://github.com/pbakaus/impeccable
Licencia y avisos: `impeccable/LICENSE` e `impeccable/NOTICE.md`.
Copia recortada (unos 600 KB en vez de 2,3 MB): sin cambios en los ficheros
incluidos, pero sin los scripts del modo `live`, el índice de fuentes ni el
resto de agentes. El motor lo descarga el lanzador la primera vez (verificado con
`engine-checksums.txt`). Instalación completa o actualización, desde un
directorio vacío: `npx -y impeccable install -y --providers=claude --scope=project --no-hooks`.
