import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // Tests never touch a real database or mail server: Prisma and email are mocked.
    env: {
      JWT_SECRET: 'test-only-secret-that-is-longer-than-32-characters',
      FRONTEND_URL: 'https://app.example.com',
      NODE_ENV: 'test',
    },
  },
});
