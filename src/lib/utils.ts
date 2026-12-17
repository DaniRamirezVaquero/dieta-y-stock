import { type ClassValue, clsx } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Los `text-display`… de `src/index.css` son utilidades propias de tamaño de letra: sin declararlas,
// tailwind-merge las toma por un color y las descarta junto a `text-muted-foreground`.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['display', 'title', 'section', 'body', 'label', 'quantity'] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
