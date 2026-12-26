import type { Food } from '@/lib/foods'

// Qué cuenta como «fuente de proteína» al proponer algo para cubrirla: al menos el 35 % de sus kcal vienen de la proteína
// (la misma vara que la cena ligera) y es densa (8 g por 100 g). Fuera quedan el pan, los frutos secos y la crema de
// cacahuete (cubrir proteína con ellos mete sobre todo grasa o hidratos) y las verduras, proporcionales pero con muy poca.
export const PROTEIN_SOURCE_SHARE = 0.35
export const PROTEIN_SOURCE_PER_100G = 8

export const isProteinSource = (food: Pick<Food, 'protein' | 'kcal'>): boolean =>
  food.protein >= PROTEIN_SOURCE_PER_100G && food.protein * 4 >= food.kcal * PROTEIN_SOURCE_SHARE
