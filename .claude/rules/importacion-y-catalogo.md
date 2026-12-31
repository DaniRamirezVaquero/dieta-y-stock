---
paths:
  - "src/import/**"
  - "src/lib/diet{Chunks,Prompt,Schema,Import,ImportRun,ImportJob,ImportJobStore,ImportDraftStore,ImportProgress,JsonStatus,Payload,Problems,ProblemContext,Validity,Repeats,Generics,MissingDishes,DishLookalikes,FoodData,FoodSearch,ChoicesMatch,MenuPreview,ReviewSummary,Alternatives,AgentDraft}*"
  - "src/lib/{genericFoods,foodData,foodDataRun,useFoodDataJob}*"
  - "src/pages/diets/**"
  - "supabase/functions/diet-import-chunk/**"
  - "supabase/functions/_shared/{gemini,limits,dietJsonSchemas,fakeAnswers,cors}*"
  - "supabase/migrations/*{diet_import,diet_choices,copy_diet,generic_foods}*.sql"
  - "supabase/tests/{diet_import,copy_diet_days,generic_foods}*"
  - "src/lib/diet{Labels,TestKit}*"
  - "supabase/migrations/*mcp_diet_draft*.sql"
---

# Importación de dietas

Alimentos, ficha y platos en `alimentos-y-platos.md`.

## Gemini y función

- Edge Function `diet-import-chunk`; lógica pura en `supabase/functions/_shared/` sin APIs de Deno, con Vitest. Secretos en `supabase/functions/.env` (copiar `.env.example`; reiniciar Supabase al cambiar). `GEMINI_FAKE=1` solo local (la función lo ignora si `SUPABASE_URL` no es local). Los secretos de producción se suben aparte, sin `GEMINI_FAKE`. La función se despliega sola al fusionar.
- **Cambiar el prompt o el esquema** afecta a la función: debe estar desplegada antes que el cliente que lo necesite.
- Modelo por tipo de trozo, límites y cupo por casa en `.env.example` y `gemini_calls`. El límite real es el **número de peticiones**: no añadir otra.
- Las reglas del prompt van **sin llaves** (`extractJson` corta del primer `{` al último `}`). Un valor inventado no debe tumbar la importación (`.catch`).

## Flujo

- `AutoImportProvider` (en `AppLayout`) conduce: sigue al cambiar de pantalla, guarda el trabajo (`diet-import-job`) y lo retoma al recargar; fallos `transient` se reanudan sin perder trozos buenos. Cupo diario: sin reintento ni hora inventada.
- Borrador de la revisión en `localStorage` (`diet-import-draft`, 2 semanas).
- Complementos (una sola petición, opcional: si falla se une sin ella): platos no declarados, alimentos y unidades que faltan.
- `draftFor`: genéricos (`applyGenerics`) → `buildImportDraft` → crear alimentos y platos que faltan → `reuseLookalikeDishes` (la IA reescribe nombres; contener el nombre no basta, mismos alimentos sí).
- `foodKey` solo compara ALIMENTOS; platos y unidades usan `normalizeSearch`. Unidades: `sameUnit` (salvo `dietGenerics`, que exige exacto).
- Lo que queda vacío se completa solo en **macros** (los cuatro, si están los cuatro vacíos) y **gramos de unidades existentes**; nunca se pisa lo escrito. `useFoodDataJob` reutiliza `diet_import_jobs`.
- `alternativas` → `altGroup`, la primera marcada. La bebida del desayuno se propone, no la fija el prompt. `repite` → `expandRepeats` (lo que no lleva a nada se descarta sin error).
- `copy_diet_days`: nunca pisa un bloque; copia `selected`, `is_own`, `alt_group` (**y cualquier columna nueva**).
- `import_diet` guarda `mercadona_product_id` y `purchase_unit` (#138); sigue sin guardar paso de ración, unidad de ración ni «Abierto, va a».

## Genéricos

- «Fruta», «Frutos secos», «Semillas», «Ensalada verde», «Fruta congelada», «Pan integral»: si la dieta nombra un alimento se usa ese; si nombra el grupo, el genérico. **Nombres y unidades en `genericFoods.ts` repiten la migración: cambiar ambos.** `load_generic_foods` no se llama con el catálogo vacío.

## Revisión y elecciones

- Se puede «Guardar» (propuestas) o «Guardar y elegir»; ambos desactivados con pendientes. `dietChoicesMatch` premarca según la dieta anterior solo si la dieta está intacta y sin confirmar.
- Para E2E de prompts contra la función desplegada hay que redesplegarla; el trozo `foods` requiere la base al día (`npm run db:reset`).

- **Unidad que el alimento no tiene** (#139): `UnitProblem` no ofrece «g», porque `resolveUnit(…, null)` conserva la cantidad («2 puñados» → 2 g). Solo queda como salida si no hay nombre que añadir (`UNKNOWN_UNIT`) ni unidades.

## Vigencia en la revisión (mejora 63)

- Los textos de la tarjeta «Vigencia» salen de `dietImportValidity.ts`. El nombre propuesto lleva el rango de un ciclo y se rehace al cambiar fecha o semanas solo si sigue siendo el propuesto.
- Aviso de elecciones de «Plan» que dejan de verse (#317): `useHiddenChoices` lee desde el inicio del borrador (o hoy) y `countMealsMovingToNewDiet` (`dietValidity.ts`) cuenta comidas distintas con `dietForMeal`. No bloquea; si la lectura falla no sale.
- El borrador guarda `fileTitle` y `fileWeeks`. Bajar de `fileWeeks` avisa y `toImportPayload` deja fuera las comidas que sobran; una semana por encima de `fileWeeks` sigue siendo error (fichero incoherente).

- Final de la importación (#227): `dietArrival.ts` lleva el `state` (`fromImport` / `dietSaved`) con el que la ficha enseña `DietSavedCard`; las fechas de la compra salen de `listRange` y las medidas que faltan, de `targetFor`.
