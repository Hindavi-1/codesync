import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.js'], // legacy scaffold tests in tests/ are not wired in (see tests/README.md)
    environment: 'node',
  },
});
