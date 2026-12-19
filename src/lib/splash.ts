// Pantalla de carga de index.html (#splash): se queda en bucle hasta que la app está lista y entonces hace su
// salida y se retira del DOM. Idempotente: llamarla de nuevo, o sin pantalla de carga, no hace nada.
const EXIT_FALLBACK_MS = 2500

export function dismissSplash(): void {
  const splash = document.getElementById('splash')
  if (!splash || splash.classList.contains('s-exit')) return
  splash.classList.add('s-exit')
  const remove = () => splash.remove()
  // La animación de salida acaba en el propio contenedor (los hijos también emiten animationend).
  splash.addEventListener('animationend', (event) => {
    if (event.target === splash) remove()
  })
  // Sin animación (pestaña en segundo plano, movimiento reducido en algunos motores) no habría animationend.
  window.setTimeout(remove, EXIT_FALLBACK_MS)
}
