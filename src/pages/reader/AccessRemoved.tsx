export function AccessRemoved({ personName, onSignOut }: { personName: string; onSignOut: () => void }) {
  return <button onClick={onSignOut}>{personName}</button>
}
