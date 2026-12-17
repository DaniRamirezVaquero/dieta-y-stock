// «Ver N más» al final de una lista recortada.
export function MoreButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-11 items-center rounded-inner px-2 text-left text-body font-[650] text-primary focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
    >
      Ver {count} más
    </button>
  )
}
