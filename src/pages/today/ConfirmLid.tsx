// La tapa del táper que cae sobre la tarjeta recién confirmada: se dibuja el tic y, al fundirse, queda la tarjeta
// terminada (issue 109, variante A del boceto). No recibe toques.
export function ConfirmLid() {
  return (
    <span aria-hidden data-confirm-lid className="confirm-lid">
      <svg viewBox="0 0 24 24" className="size-16 text-primary" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
        <path pathLength={1} d="M5 12.8 10 17.6 19 7.2" />
      </svg>
    </span>
  )
}
