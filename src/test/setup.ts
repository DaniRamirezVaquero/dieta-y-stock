import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Vitest sin `globals` no activa la limpieza automática de Testing Library. El estado de pantalla que se conserva
// (`usePersistedState`) vive en sessionStorage (y lo que se conserva entre aperturas, en localStorage): se vacían para que un test no herede el de otro.
afterEach(() => {
  cleanup()
  sessionStorage.clear()
  localStorage.clear()
})
