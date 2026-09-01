# Neuron Electron E2E Tests

Focus: release-regression flows across the Vite renderer, Electron main process, and isolated user data.

## Layout

- `reviews/`: concise reviewer-facing case tables.
- `tests/`: executable tests or targets.
- `fixtures/`: suite-owned reusable inputs.

## Stable Commands

```bash
git submodule update --init --recursive
cd source/neuron && yarn
cd source/neuron && yarn test:e2e
cd source/neuron && yarn build:main && ./node_modules/.bin/playwright test ../../suites/electron-e2e/tests --config playwright.config.ts
```

Mapping check from this directory:

```bash
python3 ../../scripts/check_test_map.py --root ../..
```
