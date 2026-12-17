import { useContext } from 'react'
import { AutoImportContext, type AutoImportValue } from './autoImportContext'

export function useAutoImport(): AutoImportValue {
  const value = useContext(AutoImportContext)
  if (!value) throw new Error('useAutoImport debe usarse dentro de AutoImportProvider')
  return value
}
