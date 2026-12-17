// Marca provisional: un táper con tapa. El nombre definitivo de la app sigue pendiente (PRODUCT.md).
export function BrandMark() {
  return (
    <div className="mb-4 flex items-center gap-3">
      <span className="flex size-11 items-center justify-center rounded-control bg-primary text-primary-foreground">
        <svg viewBox="0 0 512 512" className="size-8" fill="currentColor" aria-hidden>
          <rect x="216" y="104" width="80" height="52" rx="22" />
          <rect x="96" y="160" width="320" height="84" rx="30" />
          <rect x="120" y="264" width="272" height="148" rx="38" />
        </svg>
      </span>
      <span className="text-title">Dieta y Stock</span>
    </div>
  )
}
