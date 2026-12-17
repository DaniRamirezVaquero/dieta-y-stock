# Plan: Buscador en los selects de alimentos y platos

## Summary
Los desplegables de alimentos y platos son `<select>` nativos con todo el catálogo dentro: con cientos de opciones, encontrar «Pechuga de pollo» obliga a hacer scroll a ciegas. Se crea un componente `SearchSelect` (disparador con el mismo aspecto que el select actual + hoja inferior con buscador y lista agrupada) y se sustituye en los 8 selects de alimentos/platos. Los selects cortos (unidad, papel, comida, semana, actividad…) siguen nativos.

## User Story
Como persona de la casa que elige un alimento o un plato (al añadir stock, revisar el ticket, editar un plato o importar una dieta), quiero escribir unas letras y ver solo lo que coincide, para encontrarlo en un toque sin recorrer todo el catálogo.

## Problem → Solution
`<select>` nativo con el catálogo entero (agrupado en `optgroup` en algunos sitios) → botón con aspecto de campo que abre una hoja con un buscador enfocado, filtro sin acentos y por palabras (`matchesQuery`), grupos por categoría y la opción elegida marcada.

## Metadata
- **Complexity**: Medium
- **Source PRD**: N/A (mejora transversal, no es una fase del PRD; anotar en `refinamiento.md` al cerrar)
- **PRD Phase**: N/A
- **Estimated Files**: 16 (2 nuevos + 1 test nuevo + 7 pantallas + 6 E2E/helpers)

---

## UX Design

### Before
```
┌ Alimento ─────────────────────┐
│ Elige un alimento          ⌄  │  ← toque → selector nativo de Android
└───────────────────────────────┘    con 200 filas, sin buscar
```

### After
```
┌ Alimento ─────────────────────┐        ┌──────────── hoja (rounded-t-sheet) ─┐
│ Elige un alimento          ⌄  │  toque │ Alimento                         ✕  │
└───────────────────────────────┘  ───►  │ ┌ Buscar ───────────────────────┐   │
                                          │ │ pech|                          │   │ ← foco y teclado al abrir
                                          │ └────────────────────────────────┘   │
                                          │ Crear «Pechuga marinada»            │ ← opciones fijas (pinned)
                                          │ Proteína                            │ ← text-section
                                          │  Pechuga de pollo              ✓    │ ← fila ≥ 48 px, elegida
                                          │  Pechuga de pavo                    │
                                          │ (Sin resultados para «xyz»)         │
                                          └─────────────────────────────────────┘
```
Elegir una fila cierra la hoja, llama a `onChange` y devuelve el foco al disparador.

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Stock › Añadir › Alimento / Plato | select nativo | `SearchSelect` | placeholder «Elige un alimento/plato»; error del formulario enlazado |
| Ticket › línea › Alimento | select nativo con «No meter en el stock» primero | `SearchSelect` con esa opción `pinned` | conserva la insignia «Sugerido» (`labelAddon`) |
| Catálogo › Plato › ingrediente › Alimento | select con `optgroup` por categoría | `SearchSelect` con `group` por categoría | mantiene el `hint` de categoría |
| Importar › revisión › problemas (plato, alimento) | select «Elige…» | `SearchSelect` sin valor (placeholder «Elige…») | la unidad sigue nativa |
| Importar › alimento nuevo › «¿Es uno que ya tienes?» | select con «Crear «X»» + grupos | `SearchSelect` con «Crear «X»» `pinned` | |
| Perfil › Proteína del batido | select | `SearchSelect` | «Proteína guardada» `pinned`; placeholder según haya o no proteínas |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | 100-303 | tokens, radios (`rounded-sheet`, `rounded-control`, `rounded-inner`), campos (h-44, `field-border`, fondo `background`), zonas táctiles 44/48 px, iconos Lucide 1,9 |
| P0 | `PRODUCT.md` | all | voz (tuteo breve), WCAG 2.2 AA, móvil Android |
| P0 | `src/components/SelectField.tsx` | all | aspecto exacto del disparador, `labelAddon`, `errorId`, `hint`, opciones con `group` |
| P0 | `src/components/MercadonaPicker.tsx` | 29-63, 125-148 | filas de resultado (`min-h-12`, `aria-pressed`, `Check`), «Sin resultados» con `aria-live` |
| P0 | `src/lib/text.ts` | 1-12 | `normalizeSearch` y `matchesQuery` (todas las palabras, sin acentos) |
| P1 | `src/components/NativeSelect.tsx` | all | variante con `groups` y `hideLabel` (la que se sustituye en catálogo/importación) |
| P1 | `src/components/Field.tsx` | 1-38 | campo de búsqueda (acepta `ref` como prop, React 19) |
| P1 | `src/components/NativeSelect.test.tsx`, `src/components/MercadonaPicker.test.tsx` | all | estilo de tests |
| P1 | `e2e/helpers.ts` | 33-39 | `swapNewFood` usa `selectOption` (hay que cambiarlo) |
| P2 | `src/pages/catalog/FoodsPage.tsx` | 100-110 | filtro por categoría + `matchesQuery` ya en uso |

## External Documentation
| Topic | Source | Key Takeaway |
|---|---|---|
| Radix Dialog | paquete `radix-ui` ya instalado (`import { Dialog } from 'radix-ui'`, igual que `Slot`/`Label` en `src/components/ui/*`) | `Dialog.Root/Trigger/Portal/Overlay/Content/Title/Description/Close`; atrapa el foco, cierra con Escape y al pulsar fuera, devuelve el foco al Trigger; `onOpenAutoFocus` permite enfocar el buscador |

No hace falta dependencia nueva ni `npx shadcn` (que falla en esta máquina).

---

## Patterns to Mirror

### NAMING / API (copiar de SelectField)
```tsx
// SOURCE: src/components/SelectField.tsx:6-18
type SelectFieldProps<T extends string> = {
  label: string
  labelAddon?: ReactNode
  hint?: string
  options: ReadonlyArray<{ value: T; label: string; group?: string }>
  value: T
  onChange: (value: T) => void
  errorId?: string
}
```

### CLASES DEL CAMPO (el disparador debe verse igual)
```tsx
// SOURCE: src/components/SelectField.tsx:39-41, 61-65
'h-11 w-full min-w-0 appearance-none rounded-control border border-field-border bg-background py-1 pr-10 pl-3 text-body transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50'
<ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-muted-foreground" strokeWidth={1.9} aria-hidden />
```

### FILA DE RESULTADO
```tsx
// SOURCE: src/components/MercadonaPicker.tsx:44-58
<button type="button" aria-pressed={selected} onClick={() => onChoose(product)}
  className={`flex min-h-12 w-full items-center gap-3 rounded-inner p-2 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring ${selected ? 'bg-muted ring-2 ring-ring' : ''}`}>
  ...
  {selected && <Check className="size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />}
</button>
```

### SIN RESULTADOS
```tsx
// SOURCE: src/components/MercadonaPicker.tsx:137-144
<div aria-live="polite" className="empty:hidden">
  {... && <p className="text-body text-muted-foreground">Sin resultados</p>}
</div>
```

### FILTRO
```ts
// SOURCE: src/lib/text.ts:7-12
export function matchesQuery(name: string, query: string): boolean {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean)
  const target = normalizeSearch(name)
  return words.every((word) => target.includes(word))
}
```

### GRUPOS POR CATEGORÍA (lo que hoy construyen las pantallas)
```tsx
// SOURCE: src/pages/catalog/IngredientEditor.tsx:59-64
const groups = CATEGORY_ORDER.map((category) => ({
  label: CATEGORY_LABEL[category],
  options: foods.filter((candidate) => candidate.category === category)
    .map((candidate) => ({ value: candidate.id, label: candidate.name })),
})).filter((group) => group.options.length > 0)
```
→ con `SearchSelect` pasa a una lista plana: `CATEGORY_ORDER.flatMap(category => foods.filter(...).map(f => ({ value: f.id, label: f.name, group: CATEGORY_LABEL[category] })))`. El orden de los grupos es el de primera aparición.

### TEST_STRUCTURE
```tsx
// SOURCE: src/components/NativeSelect.test.tsx:1-19
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
describe('NativeSelect', () => {
  it('cambia el valor al elegir una opción', async () => { ... expect(onChange).toHaveBeenCalledWith('b') })
})
```
Errores / logging: componente de presentación, sin red ni logs (no hay `console.*` en componentes).

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `src/lib/optionSearch.ts` | CREATE | lógica pura: filtrar y agrupar opciones |
| `src/lib/optionSearch.test.ts` | CREATE | tests de la lógica |
| `src/components/SearchSelect.tsx` | CREATE | disparador + hoja con buscador |
| `src/components/SearchSelect.test.tsx` | CREATE | tests del componente |
| `src/pages/stock/AddStockPage.tsx` | UPDATE | Alimento y Plato |
| `src/pages/stock/ReceiptLineRow.tsx` | UPDATE | Alimento (con `pinned` «No meter…» y `labelAddon`) |
| `src/pages/catalog/IngredientEditor.tsx` | UPDATE | Alimento del ingrediente |
| `src/pages/diets/import/ProblemsPanel.tsx` | UPDATE | plato y alimento (la unidad sigue `NativeSelect`) |
| `src/pages/diets/import/NewFoodEditor.tsx` | UPDATE | «¿Es uno que ya tienes?» |
| `src/pages/profile/MealSettingsFields.tsx` | UPDATE | Proteína del batido |
| tests de esas pantallas que usen `selectOptions` sobre esos campos | UPDATE | buscar con `grep -rn "selectOptions" src` y cambiar a abrir+elegir |
| `e2e/helpers.ts` | UPDATE | helper `pickOption` y `swapNewFood` |
| `e2e/stock.spec.ts`, `e2e/receipt.spec.ts`, `e2e/mercadona.spec.ts`, `e2e/shopping.spec.ts`, `e2e/consumption.spec.ts` | UPDATE | `selectOption` → `pickOption` en Alimento/Plato |
| `DESIGN.md` | UPDATE | sección «Selector con buscador» en Components › Inputs (con `/impeccable document` o a mano) |

## NOT Building
- No se tocan los selects cortos: Unidad, Papel, Base, Primera comida, Cocinar el, Semana, Actividad, Ración/Unidad de compra (unidades del propio alimento), Cómo comió/Cuánto. Siguen `NativeSelect`/`SelectField`.
- Nada de búsqueda en servidor ni paginación: los catálogos ya están cargados en el cliente.
- Sin crear alimentos/platos nuevos desde la hoja (solo las opciones fijas que ya existen, como «Crear «X»»).
- Sin selección múltiple, sin recientes/favoritos, sin ordenar por relevancia (se respeta el orden que da la pantalla).
- No se cambia `MercadonaPicker` ni el buscador de las listas del catálogo.
- No se toca el `viewport` de `index.html` (ver Risks).

---

## Step-by-Step Tasks

### Task 1: Lógica pura `optionSearch`
- **ACTION**: crear `src/lib/optionSearch.ts`.
- **IMPLEMENT**:
  ```ts
  import { matchesQuery } from '@/lib/text'

  export type SearchOption<T extends string> = {
    value: T
    label: string
    // Título del grupo; las opciones sin grupo van primero, sin título.
    group?: string
    // Siempre visible, arriba y sin filtrar (p. ej. «Crear «X»», «No meter en el stock»).
    pinned?: boolean
  }

  export type OptionSection<T extends string> = { title: string | null; options: SearchOption<T>[] }

  // Fijas → sin grupo → grupos en orden de primera aparición; los vacíos desaparecen.
  export function searchOptions<T extends string>(options: ReadonlyArray<SearchOption<T>>, query: string): OptionSection<T>[]
  export function labelOfValue<T extends string>(options: ReadonlyArray<SearchOption<T>>, value: T): string | null
  ```
  `searchOptions` devuelve como primera sección `{ title: null, options: pinned }` si hay fijas, luego `{ title: null, options: sin grupo que casan }`, luego una sección por grupo con las que casan (`matchesQuery(option.label, query)`). Secciones vacías fuera. Inmutable (nada de `push` sobre arrays recibidos; construir nuevos con `filter`/`map`).
- **MIRROR**: FILTRO, GRUPOS POR CATEGORÍA.
- **IMPORTS**: `matchesQuery` de `@/lib/text`.
- **GOTCHA**: consulta vacía o solo espacios → todo (ya lo hace `matchesQuery`). Las fijas no se filtran nunca.
- **VALIDATE**: Task 2.

### Task 2: Tests de `optionSearch`
- **ACTION**: `src/lib/optionSearch.test.ts` (Vitest, `describe('searchOptions')`).
- **IMPLEMENT**: ver tabla de Testing Strategy.
- **VALIDATE**: `npx vitest run src/lib/optionSearch.test.ts`.

### Task 3: Componente `SearchSelect`
- **ACTION**: crear `src/components/SearchSelect.tsx`.
- **IMPLEMENT**:
  ```tsx
  type SearchSelectProps<T extends string> = {
    label: string
    labelAddon?: ReactNode
    hint?: string
    errorId?: string
    options: ReadonlyArray<SearchOption<T>>
    value: T
    onChange: (value: T) => void
    // Texto del disparador cuando `value` no es ninguna opción (p. ej. '' → «Elige un alimento»).
    placeholder: string
    searchLabel?: string // por defecto 'Buscar'
  }
  ```
  Estructura (`import { Dialog } from 'radix-ui'`):
  - Etiqueta igual que `SelectField` (con `labelAddon`), `<Label id={labelId}>` (sin `htmlFor`; al pulsarla no hace nada, como mucho `onClick` que abre — opcional).
  - `Dialog.Root open/onOpenChange` controlado (`useState`). `Dialog.Trigger asChild` → `<button type="button" id={triggerId} aria-labelledby={`${labelId} ${triggerId}`} aria-describedby={hint/errorId como SelectField} aria-invalid={errorId ? true : undefined} aria-haspopup="dialog">` con las clases del campo de SelectField + `text-left truncate`, el texto `labelOfValue(...) ?? placeholder` (placeholder en `text-muted-foreground`) y el `ChevronDown` absoluto.
  - `Dialog.Portal` → `Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/40"` (token, nada de hex; sin desenfoque: DESIGN.md prohíbe blur) y `Dialog.Content className="fixed inset-x-0 bottom-0 z-50 mx-auto flex h-[85dvh] max-w-[560px] flex-col gap-3 rounded-t-sheet bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-flotante"` con `onOpenAutoFocus={(e) => { e.preventDefault(); inputRef.current?.focus() }}`.
  - Cabecera: `Dialog.Title className="text-section"` = `label`; `Dialog.Description className="sr-only"` = «Escribe para filtrar y toca una opción.»; `Dialog.Close asChild` → botón de icono 44×44 (`Button size="icon" variant="outline"`, `aria-label="Cerrar"`, icono `X`).
  - `Field label={searchLabel} type="search" inputMode="search" autoComplete="off" enterKeyHint="search" ref={inputRef}` con `query` en estado. El estado `query` se vacía al abrir (resetear en `onOpenChange(true)`).
  - Lista: `<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">` con cada sección: título (`<p className="mt-2 px-2 text-section">`) si `title`, y `<ul aria-label={title ?? label}>` de filas como MercadonaPicker (`min-h-12`, `aria-pressed={selected}`, `Check` en la elegida, texto `text-body`). Al pulsar: `onChange(option.value)`, `setOpen(false)`.
  - Sin resultados (todas las secciones no fijas vacías y `query` no vacía): `<p className="text-body text-muted-foreground">Sin resultados para «{query.trim()}»</p>` dentro de un `aria-live="polite"` como en MercadonaPicker.
  - Al pulsar Intro en el buscador con exactamente una opción no fija visible → elegirla (atajo de escritorio; `onKeyDown` del Field, `preventDefault`).
- **MIRROR**: CLASES DEL CAMPO, FILA DE RESULTADO, SIN RESULTADOS.
- **IMPORTS**: `Dialog` de `radix-ui`; `Check, ChevronDown, X` de `lucide-react`; `Field`, `Button`, `Label`; `searchOptions`, `labelOfValue`, `SearchOption` de `@/lib/optionSearch`; `useId, useRef, useState, type ReactNode` de `react`.
- **GOTCHA**:
  - El nombre accesible del disparador debe contener la etiqueta («Alimento»): el E2E y los tests lo buscan con `getByRole('button', { name: /^Alimento/ })`. `aria-labelledby` con dos ids da «Alimento Pechuga de pollo».
  - Ojo con choques de nombre en la misma pantalla: en `AddStockPage` hay un segmento «Plato preparado»; buscar siempre con regex anclada `^Plato ` o `exact` sobre el label, nunca `name: 'Plato'` sin anclar.
  - Todas las clases de color por token (`bg-card`, `bg-foreground/40`, `text-muted-foreground`, `text-primary`); nada de `dark:` especial salvo que falte contraste en oscuro (comprobarlo).
  - Radix Dialog necesita `Dialog.Title` (si falta, avisa en consola) y `Dialog.Description` o `aria-describedby={undefined}`.
  - El `ref` sobre `Field` funciona porque `Field` reparte `...inputProps` al `Input` (React 19, `ref` es prop); lo hace ya `MercadonaPicker`.
  - Funciones < 50 líneas: separar `OptionRows` y `OptionSections` como componentes internos.
- **VALIDATE**: Task 4 + `npm run typecheck`.

### Task 4: Tests de `SearchSelect`
- **ACTION**: `src/components/SearchSelect.test.tsx` con `userEvent` (happy-dom).
- **IMPLEMENT**: casos de la tabla de Testing Strategy (abrir, filtrar sin acentos, elegir → `onChange` y cierra, placeholder, marcado `aria-pressed`, fijas siempre visibles, «Sin resultados», Escape cierra sin cambiar, `errorId`/`hint` enlazados, Intro con un único resultado).
- **GOTCHA**: Radix Dialog va en portal: buscar con `screen` (no con `within(container)`). Si happy-dom da guerra con `pointer-events`, usar `userEvent.setup({ pointerEventsCheck: 0 })`.
- **VALIDATE**: `npx vitest run src/components/SearchSelect.test.tsx`.

### Task 5: Stock › Añadir (`AddStockPage.tsx:183-230`)
- **ACTION**: sustituir los dos `SelectField` por `SearchSelect`.
- **IMPLEMENT**: quitar la opción `{ value: NOT_CHOSEN, label: 'Elige un alimento' }` y pasar `placeholder="Elige un alimento"` (y «Elige un plato»); `options={foods.map(f => ({ value: f.id, label: f.name }))}` (si `foods` tiene `category`, añadir `group: CATEGORY_LABEL[category]` en el orden `protein, carb, other` como IngredientEditor). Mantener `errorId={invalid('food')}` / `invalid('dish')`, `value`, `onChange`. Quitar el import de `SelectField` si deja de usarse.
- **GOTCHA**: `focusInvalid` (si se usa en el submit) enfoca el primer `[aria-invalid]`: el disparador lleva `aria-invalid`, así que sigue funcionando; comprobarlo en el test de la página.
- **VALIDATE**: tests de la página + E2E `stock.spec.ts`.

### Task 6: Ticket (`ReceiptLineRow.tsx:120-127`)
- **IMPLEMENT**: `options={[{ value: NOT_CHOSEN, label: SKIP_LABEL, pinned: true }, ...foods.map(...)]}`, `placeholder={SKIP_LABEL}` (no debería verse), `labelAddon` igual. Varias filas abiertas a la vez: cada `SearchSelect` usa `useId`, sin problema.
- **VALIDATE**: tests de `ReceiptReview`/`ReceiptLineRow` + E2E `receipt.spec.ts`, `mercadona.spec.ts`.

### Task 7: Catálogo › ingrediente (`IngredientEditor.tsx:59-94`)
- **IMPLEMENT**: sustituir `groups` por la lista plana con `group: CATEGORY_LABEL[category]`; `placeholder="Elige un alimento"`; conservar `hint={categoryHint}` y `onChange={(foodId) => patch({ foodId, unitId: GRAMS_UNIT })}`. «Papel» y «Unidad» siguen `NativeSelect`.
- **VALIDATE**: tests de `DishEditor`/`IngredientEditor` + E2E `catalog.spec.ts`.

### Task 8: Importación (`ProblemsPanel.tsx:39-58`, `NewFoodEditor.tsx:126-132`)
- **IMPLEMENT**:
  - Plato: `options={dishes}`, `value={NO_CHOICE}`, `placeholder="Elige…"`, `onChange={(id) => onChange(resolveDish(...))}` (ya no hace falta el `id &&`: la hoja nunca devuelve `''`).
  - Alimento: `foodGroups` → lista plana con `group`; mismo patrón.
  - Unidad: sigue `NativeSelect`.
  - NewFoodEditor: `options={[{ value: SELF, label: \`Crear «${food.name}»\`, pinned: true }, ...plano con group]}`, `value={usingOther ? choice : SELF}`, `placeholder` = la misma etiqueta de crear.
- **VALIDATE**: tests de importación + E2E `diets.spec.ts` / `diets-upload.spec.ts` (usan `swapNewFood`).

### Task 9: Perfil › Proteína del batido (`MealSettingsFields.tsx:31-37, 70-75`)
- **IMPLEMENT**: quitar la primera opción de `foodOptions` y pasarla como `placeholder` (`proteinFoods.length === 0 ? 'Añade la whey en Alimentos' : 'Elige una proteína'`); «Proteína guardada» con `pinned: true`; las preferidas sin grupo y «Otras proteínas» con `group`.
- **VALIDATE**: tests de perfil + E2E `profiles.spec.ts`.

### Task 10: Tests unitarios de pantallas
- **ACTION**: `grep -rn "selectOptions\|getByLabelText('Alimento')\|getByLabelText('Plato')\|Proteína del batido\|¿Es uno que ya tienes?" src --include=*.test.tsx` y actualizar cada uno a: `await user.click(screen.getByRole('button', { name: /^Alimento/ }))`, `await user.type(screen.getByLabelText('Buscar'), 'pech')`, `await user.click(screen.getByRole('button', { name: 'Pechuga de pollo' }))`. Si se repite, crear `src/test/pickOption.ts` con `export async function pickOption(user, label: RegExp, option: string)`.
- **VALIDATE**: `npm test`.

### Task 11: E2E
- **ACTION**: en `e2e/helpers.ts` añadir
  ```ts
  // Abre un selector con buscador, filtra por el nombre y elige la opción.
  export async function pickOption(scope: Page | Locator, label: string, option: string) {
    await scope.getByRole('button', { name: new RegExp(`^${escapeRegExp(label)}( |$)`) }).click()
    const sheet = scope.page ? scope.page().getByRole('dialog', { name: label }) : (scope as Page).getByRole('dialog', { name: label })
    await sheet.getByLabel('Buscar').fill(option)
    await sheet.getByRole('button', { name: option, exact: true }).click()
    await expect(sheet).toBeHidden()
  }
  ```
  (la hoja va en portal: el diálogo se busca en la `page`, no en el `Locator` de la fila; resolver `page` con `'page' in scope ? scope.page() : scope`). Cambiar `swapNewFood` y las 9 llamadas `selectOption` sobre «Alimento»/«Plato» (`consumption.spec.ts:74`, `mercadona.spec.ts:123`, `receipt.spec.ts:26`, `shopping.spec.ts:136`, `stock.spec.ts:34,69,91,106`, `helpers.ts:36`). Ojo: en el ticket hay varias filas → el disparador se busca dentro de la fila (`line`/`atun`), el diálogo en la página.
- **GOTCHA**: `getByRole('button', { name: 'Pechuga de pollo', exact: true })` dentro del diálogo para no chocar con «Pechuga de pollo marinada». El E2E incrusta `.env.local`: si hay un `vite preview` en el 4173 de otra rama, pararlo.
- **VALIDATE**: `npm run test:e2e`.

### Task 12: Diseño
- **ACTION**: documentar en `DESIGN.md` › Components › Inputs un punto «**Selector con buscador:** disparador idéntico a un campo (16 px, 44 px, `field-border`, chevrón); abre una hoja inferior `surface` con radio `sheet` arriba, 85 % de alto, título Section, buscador enfocado y filas de 48 px agrupadas por categoría; la elegida con anillo albahaca y tic. Se usa en listas de alimentos y platos; las listas cortas siguen con el select nativo.» y reflejarlo en `.impeccable/design.json` si tiene componentes.
- **VALIDATE**: capturas a 390 px en claro y oscuro de la hoja abierta (Stock › Añadir y Catálogo › ingrediente), y `/impeccable critique` en el paso 4 del flujo.

---

## Testing Strategy

### Unit Tests
| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `searchOptions` consulta vacía | 3 opciones (1 sin grupo, 2 en «Proteína») | 2 secciones: `null` y «Proteína», todas | |
| filtra sin acentos y por palabras | «salmon plancha» | solo «Salmón a la plancha» | ✓ |
| las fijas no se filtran | pinned «Crear «X»» + consulta «zzz» | 1 sección con la fija | ✓ |
| quita grupos vacíos | consulta que solo casa en «Hidrato» | sin sección «Proteína» | ✓ |
| orden de grupos = primera aparición | grupos B, A, B | B antes que A | ✓ |
| no muta la entrada | array congelado (`Object.freeze`) | no lanza | ✓ |
| `labelOfValue` | valor inexistente | `null` | ✓ |
| `SearchSelect` placeholder | `value=''` | disparador «Alimento Elige un alimento» | |
| abrir enfoca el buscador | click disparador | `document.activeElement` = campo «Buscar»; `role=dialog` con nombre «Alimento» | |
| elegir llama y cierra | escribir «pech», click «Pechuga de pollo» | `onChange('id')`, diálogo cerrado, foco en disparador | |
| marca la elegida | `value='b'` | fila b `aria-pressed=true` | |
| sin resultados | «xyz» | «Sin resultados para «xyz»» | ✓ |
| Escape cierra sin cambiar | Escape | `onChange` no llamado | ✓ |
| Intro con un único resultado | «pavo» + Intro | `onChange('pavo')` | ✓ |
| `errorId` y `hint` | ambos | disparador `aria-invalid`, descripción con los dos | |
| lista vacía | `options=[]` | abre y muestra «Sin resultados» solo si hay consulta; sin errores | ✓ |

### Edge Cases Checklist
- [x] Lista vacía (catálogo sin alimentos: placeholder tipo «Añade la whey en Alimentos»)
- [x] Lista grande (cientos de filas: render directo; medir que abrir no tarda > 100 ms con 500 opciones en el test o a mano)
- [x] Valor guardado que ya no está en las opciones → placeholder (o la opción fija «Proteína guardada»)
- [x] Varias instancias en la misma pantalla (filas del ticket)
- [x] Teclado de Android tapando la mitad inferior de la hoja (ver Risks)
- [ ] Red: N/A (todo en cliente)

---

## Validation Commands

### Static Analysis
```bash
npm run typecheck
npm run lint
```
EXPECT: sin errores

### Unit Tests
```bash
npx vitest run src/lib/optionSearch.test.ts src/components/SearchSelect.test.tsx
```

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: todo verde y ≥ 80 %

### Build
```bash
npm run build
```
EXPECT: build sin errores; el tamaño del precache no sube de forma notable (Radix Dialog es pequeño)

### Database Validation
N/A — no hay cambios de esquema (no hace falta `db:reset` ni `db:test`, pero el E2E necesita Supabase local arrancado: `npm run db:start` con Docker Desktop).

### E2E
```bash
npm run test:e2e
```
EXPECT: todo verde (capturas existentes regeneradas si cambian)

### Manual Validation
- [ ] Preview `dev` a 390 px, claro y oscuro: Stock › Añadir (alimento y plato), Catálogo › plato › ingrediente, ticket con varias líneas, importación (problemas y alimento nuevo), Perfil › batido.
- [ ] Abrir la hoja, escribir «pollo», ver solo coincidencias; elegir; el campo muestra el nombre.
- [ ] Escape / tocar fuera / ✕ cierran sin cambiar.
- [ ] Lector de pantalla: el disparador se anuncia como «Alimento, Pechuga de pollo, botón, diálogo».

---

## Acceptance Criteria
- [ ] Los 8 selects de alimentos/platos usan `SearchSelect`; los cortos siguen nativos
- [ ] Filtra sin acentos y por varias palabras
- [ ] Toda la validación pasa (typecheck, lint, cobertura ≥ 80 %, build, E2E)
- [ ] Capturas 390 px claro/oscuro de la hoja
- [ ] `DESIGN.md` actualizado

## Completion Checklist
- [ ] Colores solo por tokens, radios `rounded-*` del sistema, sin blur ni degradados
- [ ] Zonas táctiles ≥ 44 px (filas 48 px)
- [ ] Textos en español y con tuteo
- [ ] Sin mutaciones en `optionSearch`
- [ ] Sin `console.*`

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| En Android el teclado tapa la parte baja de la hoja (Chrome redimensiona solo el viewport visual; `85dvh` no encoge) | Alta | Bajo | el buscador está arriba y la lista hace scroll; si molesta en el móvil real, valorar `interactive-widget=resizes-content` en el `viewport` de `index.html` (cambio global: probarlo en todas las pantallas, fuera de este plan) |
| E2E frágiles por nombres parecidos («Plato» vs «Plato preparado», «Pechuga de pollo» vs «… marinada») | Media | Medio | regex anclada en el disparador y `exact: true` en la opción |
| Tests de pantallas que usaban `selectOptions` | Alta | Bajo | Task 10 con `grep` antes de dar por cerrada la tarea |
| Radix Dialog en happy-dom (portal, `pointer-events`) | Media | Bajo | `screen` en vez de `within`, `pointerEventsCheck: 0` si hace falta |
| Choque con otra rama en paralelo | Baja | Medio | archivos compartidos: `e2e/helpers.ts`, `DESIGN.md`, `AddStockPage.tsx`, `ReceiptLineRow.tsx` |

## Notes
- Se elige hoja inferior (Radix Dialog) y no un combobox desplegable bajo el campo: en un móvil de 390 px con el teclado abierto, un desplegable bajo el campo deja dos o tres filas visibles; la hoja da toda la altura y un patrón único para todas las pantallas.
- Se reutiliza `matchesQuery` (el mismo filtro que las listas del catálogo), así que buscar se comporta igual en toda la app.
- No es una fase del PRD: al cerrar, añadir una línea en `.claude/PRPs/refinamiento.md` (Interfaz) marcada como hecha con el enlace al plan.
