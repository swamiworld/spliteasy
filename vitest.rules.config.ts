import { defineConfig } from 'vitest/config';

// Security rules tests only; they need the Firestore emulator (see `npm run test:rules`).
export default defineConfig({
  test: { include: ['rules/**/*.test.ts'], testTimeout: 20000, hookTimeout: 30000, fileParallelism: false },
});
