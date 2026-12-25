import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { clearDataCache } from '@/lib/dataCache'

// Vitest sin `globals` no activa la limpieza automática de Testing Library. El estado de pantalla que se conserva
// (`usePersistedState`) vive en sessionStorage (y lo que se conserva entre aperturas, en localStorage): se vacían para que un test no herede el de otro.
afterEach(() => {
  cleanup()
  clearDataCache()
  sessionStorage.clear()
  localStorage.clear()
})
