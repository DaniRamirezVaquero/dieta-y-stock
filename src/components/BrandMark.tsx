// Marca de Táper: el símbolo (public/favicon.svg, que cambia con el tema) y el nombre en Figtree Bold.
export function BrandMark() {
  return (
    <div className="mb-4 flex items-center gap-3">
      <img src="/favicon.svg" alt="" className="size-11 rounded-control" />
      <span className="text-title font-bold tracking-[-0.02em]">Táper</span>
    </div>
  )
}
