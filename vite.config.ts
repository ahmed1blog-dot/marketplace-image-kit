import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  build: {
    target: 'es2022',
    sourcemap: false
  },
  worker: {
    format: 'es'
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/core/**/*.ts'],
      exclude: ['src/core/types.ts'],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80
      }
    }
  }
});
