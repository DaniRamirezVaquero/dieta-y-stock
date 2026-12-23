import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://localhost:4173' },
  projects: [
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'] } },
    {
      name: 'mobile-390-dark',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        colorScheme: 'dark',
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    // Sin corte de madrugada: los E2E calculan «hoy» con el calendario y no pueden depender de la hora de CI.
    env: { VITE_DAY_CUTOFF: '00:00' },
    reuseExistingServer: !process.env.CI,
  },
})
