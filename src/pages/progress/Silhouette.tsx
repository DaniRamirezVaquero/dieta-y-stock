import type { Pose } from '@/lib/progressPhotos'

// La silueta guía de la cámara: solo un contorno discontinuo para encajar el cuerpo. De frente y de espalda es
// simétrica; de perfil, más estrecha. Decorativa (aria-hidden): el texto de al lado dice qué hacer.
export function Silhouette({ pose }: { pose: Pose }) {
  const half = pose === 'side' ? 17 : 30
  return (
    <svg viewBox="0 0 120 160" aria-hidden className="absolute inset-0 m-auto h-[92%] w-auto fill-none stroke-muted-foreground" strokeWidth={1.6} strokeDasharray="4 3" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="60" cy="19" r="11" />
      <path d={`M${60 - half} 40 Q60 34 ${60 + half} 40 L${60 + half - 4} 92 L${60 + half - 8} 150 L62 150 L60 100 L58 150 L${60 - half + 8} 150 L${60 - half + 4} 92 Z`} />
    </svg>
  )
}
