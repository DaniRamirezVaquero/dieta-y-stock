import { RouterProvider } from 'react-router'
import { AuthProvider } from '@/auth/AuthProvider'
import { SplashGate } from '@/components/SplashGate'
import { router } from '@/routes/router'

function App() {
  return (
    <AuthProvider>
      <SplashGate />
      <RouterProvider router={router} />
    </AuthProvider>
  )
}

export default App
