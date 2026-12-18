// Lleva a una sección de la revisión desde el resumen de pendientes.
const HIGHLIGHT = ['rounded-card', 'ring-2', 'ring-primary', 'ring-offset-4', 'ring-offset-background']
const HIGHLIGHT_MS = 1800

// Baja a una sección de la revisión, la enfoca y la resalta un momento (sin animación: solo un aro).
export function jumpToSection(id: string) {
  const section = document.getElementById(id)
  if (!section) return
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  section.scrollIntoView?.({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
  section.focus({ preventScroll: true })
  section.classList.add(...HIGHLIGHT)
  window.setTimeout(() => section.classList.remove(...HIGHLIGHT), HIGHLIGHT_MS)
}
