import { RouterProvider } from 'react-router'
import { AuthProvider } from '@/auth/AuthProvider'
import { router } from '@/routes/router'

function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  )
}

export default App
