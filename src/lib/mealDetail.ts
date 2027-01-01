import * as z from 'zod'
import { MAX_GRAMS, MAX_SERVINGS } from '@/lib/mealConsumption'
import type { OtherItem } from '@/lib/mealOther'

const keySchema = z.string().min(1)
const gramsSchema = z.number().finite().min(0).max(MAX_GRAMS)
const otherLineSchema = z.object({
  key: keySchema,
  foodId: keySchema,
  name: z.string(),
  grams: gramsSchema,
  counts: z.boolean(),
})

const otherItemSchema = z.discriminatedUnion('kind', [
  z.object({ key: keySchema, kind: z.literal('food'), foodId: keySchema, grams: gramsSchema }),
  z.object({
    key: keySchema,
    kind: z.literal('leftover'),
    dishId: keySchema,
    servings: z.number().finite().int().min(1).max(MAX_SERVINGS),
  }),
  z.object({ key: keySchema, kind: z.literal('dish'), dishId: keySchema, lines: z.array(otherLineSchema) }),
]) satisfies z.ZodType<OtherItem>

const addedItemSchema = z.object({
  key: keySchema,
  userId: keySchema,
  foodId: keySchema,
  grams: gramsSchema,
  replaces: keySchema.optional(),
})

const byEyeChangeSchema = z.object({ foodId: keySchema, userId: keySchema, grams: gramsSchema })
export type ByEyeChange = z.infer<typeof byEyeChangeSchema>

export const mealDetailSchema = z.object({
  v: z.literal(1),
  mains: z.record(keySchema, gramsSchema),
  lines: z.record(keySchema, gramsSchema),
  other: z.array(otherItemSchema),
  added: z.array(addedItemSchema).default([]),
  // Los alimentos «a ojo» que esta confirmación marcó «Se acabó» (solo en el registro de quien los marcó).
  finished: z.array(keySchema).default([]),
  // Lo «a ojo» cuya cantidad se cambió al confirmar (solo lo cambiado; el stock no se toca).
  byEye: z.array(byEyeChangeSchema).default([]),
  // Issue 299: se quitó el «Resto del plato».
  restRemoved: z.boolean().optional(),
})

export type AddedItem = z.infer<typeof addedItemSchema>
export type MealDetail = z.infer<typeof mealDetailSchema>

export function parseMealDetail(raw: unknown): MealDetail | null {
  const parsed = mealDetailSchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

export function buildMealDetail(input: {
  mains: Map<string, number>
  lines: Map<string, number>
  other: OtherItem[]
  added?: AddedItem[]
  finished?: string[]
  byEye?: ByEyeChange[]
  restRemoved?: boolean
}): MealDetail {
  return {
    v: 1,
    mains: Object.fromEntries(input.mains),
    lines: Object.fromEntries(input.lines),
    other: input.other,
    added: input.added ?? [],
    finished: input.finished ?? [],
    byEye: input.byEye ?? [],
    ...(input.restRemoved ? { restRemoved: true } : {}),
  }
}
