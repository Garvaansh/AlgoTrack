import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve('src/renderer/src'),
      '@shared': resolve('src/shared')
    }
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Database integration tests share one test database and reset it between tests.
    // Run test files sequentially so they cannot truncate each other's data.
    fileParallelism: false
  }
})
