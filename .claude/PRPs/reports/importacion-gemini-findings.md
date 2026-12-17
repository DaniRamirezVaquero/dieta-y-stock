# Hallazgos: importación directa con Gemini (fase 14)

Fuentes:
- Critique de diseño (Sonnet, `/impeccable critique`): 390 px, oscuro completo y claro parcial.
- Revisión de código (Opus, `/code-review high`).

La principal ha comprobado en el código los dos HIGH de la revisión, el HIGH de la critique y el de `GEMINI_FAKE`. Las referencias `archivo:línea` son las del momento de la revisión (12-11-2026).

## Aplicar

### Lógica y servidor
1. **HIGH — Importación colgada con un trozo en `running`** (`src/lib/dietImportRun.ts:57-78`, `supabase/functions/diet-import-chunk/index.ts:55-61`). `nextSteps` nunca relanza un `running`, y si `save()` falla (p. ej. una respuesta de más de 200 000 caracteres) el trozo queda colgado sin mensaje.
   - Añadir `updated_at` a las columnas.
   - Tratar como relanzable un `running` de más de 145 s, igual que `canRun`.
   - Poner un tope global de tiempo al trabajo (p. ej. 10 min → `failed` con el mensaje por defecto).
   - En `save()`, si falla el update con la respuesta, intentar `failed`/`internal`.
   - Tests de los tres casos.
2. **HIGH — Límites de tamaño que no casan** (`src/lib/documentText.ts:6` `MAX_TEXT_CHARS` 60 000 frente a `_shared/gemini.ts:7` `MAX_PROMPT_CHARS` 80 000; `src/lib/dietChunks.ts`). Prompt base + catálogo + platos + texto, y con `fixPrompt` también la respuesta anterior, pueden pasar de 80 000 y acabar en un `bad_request` con un mensaje engañoso.
   - Exportar el límite desde `_shared` y calcular el presupuesto en el cliente antes de crear el trabajo, con mensaje claro («El documento es demasiado largo…»).
   - Que `fixPrompt` quepa: recortar la respuesta anterior o, si no cabe, no pedir la corrección y fallar con `invalid`.
   - Tests.
3. **MEDIUM — `GEMINI_FAKE=1` podría llegar a producción** (`index.ts:156`, `CLAUDE.md`: `secrets set --env-file supabase/functions/.env` sube el `.env` local con `GEMINI_FAKE=1`).
   - Que el modo falso solo funcione con `SUPABASE_URL` local (`kong`, `localhost` o `127.0.0.1`); si no, ignorarlo.
   - Corregir `CLAUDE.md` para que el despliegue use un fichero de secretos aparte sin `GEMINI_FAKE` (p. ej. `supabase/functions/.env.production`, también ignorado por git) o `secrets set` con variables sueltas.
4. **MEDIUM — Cupo reservado antes de marcar `running`** (`index.ts:180-207`). Dos peticiones al mismo trozo gastan dos filas, y las ramas `rate`/`failed` pueden pisar un trozo que otra ejecución ya puso en `running`.
   - Marcar primero `running` con el update condicional y reservar después.
   - Si la reserva falla, revertir con `.eq('status','running').eq('attempts', n)`.
   - Las ramas `rate`/`failed` también con guarda de estado.
5. **MEDIUM — Cupo global agotable por cualquier casa** (`claim_gemini_call`; registro abierto). Añadir un tope por casa **y por modelo** por día, por debajo del RPD (por defecto la mitad del RPD del modelo, configurable). Coger también un bloqueo asesor por casa y usar `clock_timestamp()` (es el LOW de la revisión, que va aquí). Ampliar el pgTAP, incluido el corte del día del Pacífico.
6. **MEDIUM — La corrección se pierde si el reintento vuelve a `queued`** (`dietImportRun.ts:74-76`, `AutoImportProvider.tsx:84`). Guardar en el memo el prompt vigente y relanzar ese. Test.
7. **MEDIUM — Trabajos y llamadas sin limpiar** (`AutoImportProvider.tsx:59,68`, `dietImportJob.ts`). Limpieza en el servidor: al reservar una llamada o al crear un trabajo, borrar los trabajos de la casa con más de 1 h. Purgar `gemini_calls` de más de 30 días (en la RPC, barato, o con `pg_cron` si ya está disponible). Al cambiar de casa, depender de esa limpieza.
8. **MEDIUM — `MAX_TOKENS` repite el mismo prompt** (`_shared/gemini.ts:173`). Un solo reintento en el siguiente modelo; si vuelve a cortarse, `fail` con motivo `too_long` y mensaje propio («Este trozo de la dieta es demasiado largo para Gemini. Usa copiar y pegar.»).
9. **LOW, pero barato y con impacto**:
   - try/catch en `tick`, `createRest` y `start` del proveedor → `failed` con el mensaje por defecto, para que no se corte el sondeo sin aviso.
   - Fallo de la RPC → 500 sin tocar el trozo.
   - 404 de Gemini → siguiente modelo; 401/403 → `not_configured`.
   - `doc.destroy()` en `finally` en `documentText.ts`.
   - Tests de `running` caducado y del día del Pacífico.

### Diseño (critique)
10. **HIGH — La franja queda fuera de la vista en «Hoy»**, porque «Hoy» hace `scrollIntoView` a la comida actual (`AppLayout.tsx:12`, `MealCard.tsx:175`). Hacerla `sticky top-0 z-10` con fondo sólido (`bg-background` / tarjeta), respetando el `safe-area-inset-top`.
11. **MEDIUM — Franja demasiado alta (101–130 px), que mueve el contenido** (`ImportStatusBar.tsx:118-148`). Una fila compacta (~56 px): texto a la izquierda, enlace a la derecha y la barra fina debajo.
12. **MEDIUM — La franja «lista» pesa poco** (`ImportStatusBar.tsx:116-127`). «Revisar» en primario (es el único botón del recipiente) y un acento `primary` suave, sin bordes laterales de color (DESIGN.md lo prohíbe): p. ej. icono `CircleCheck` en `text-primary` y fondo `bg-accent` si existe como token, o `bg-surface-tint`.
13. **MEDIUM — La franja de error no dice el motivo y se confunde con los avisos nutricionales** (`ImportStatusBar.tsx:100-114`). Mostrar `state.message` en una línea y el botón «Ver el error». Mantener la calabaza (es un aviso), pero con el texto «Importación de la dieta» para que se distinga.
14. **MEDIUM — Tarjeta con error: un solo botón, en `outline`, y 2 toques para reintentar** (`UploadCard.tsx:54-56`).
    - «Elegir otro archivo» en primario, que abre el selector directamente.
    - Para PDF escaneado, `not_configured` o cupo, un enlace o ancla a la sección «Con copiar y pegar» (dar `id` al `h2`).
15. **MEDIUM — Foco perdido al cambiar de estado** (`UploadCard.tsx:22-59`). Al fallar, foco en el botón principal del error; al cancelar, en «Elegir PDF o Word».
16. **LOW, baratos**:
    - `aria-valuetext` en `ProgressBar` («3 de 7 partes»).
    - `role="status"` solo en el texto de fase, no en el contador.
    - Textos de trabajo en dos frases: «Tarda 1–3 min. Puedes cambiar de pantalla, pero no cierres la app.» y «Esperando respuesta…» en lugar de «Esperando turno de Gemini…».
    - Foco en el `h1` de «Revisa la dieta» al entrar desde la importación (`tabIndex={-1}`).
    - Carril de la barra en `bg-border` en lugar de `bg-muted`, porque casi no se ve en claro.
    - Nota de privacidad en `text-body`, con el color apagado.

## Anotar (no se arregla en esta fase)
- **Posible carrera**: la importación se perdió una vez al pasar a «Hoy» durante «Leyendo el documento…». La critique no pudo reproducirlo. D debe intentar reproducirlo con un test del proveedor (desmontar la ruta durante `extractDocumentText`). Si lo reproduce, pasa a «Aplicar».
- Test del manejador `index.ts` con dependencias inyectadas (404 de otra casa, carrera, rama `rate`). Es una refactorización mayor; queda para cuando se toque la función. La lógica pura ya está cubierta.
- Timeout de 135 s frente a 150 s con arranque en frío. Se mide con `duration_ms` en las pruebas reales. Si algún trozo pasa de ~125 s, se baja.
- Validar que el `prompt` contenga la plantilla esperada (antiabuso). El tope por casa y modelo cubre lo esencial.
- «Revisar dieta» en `outline` y limpiar el JSON al volver de la revisión. Limpiarlo rompería corregir a mano tras la importación, así que se deja.
- Subtítulo «Sube el PDF o el Word.», que repite la tarjeta. Es menor; se decide en la siguiente pasada de diseño.
