# Neuron UI Renderer Tests

Focus: React renderer workflows, remote IPC adapters, form validation, formatting, state, widgets, and localization.

## Layout

- `reviews/`: concise reviewer-facing case tables.
- `tests/`: executable tests or targets.
- `fixtures/`: suite-owned reusable inputs.

## Stable Commands

```bash
git submodule update --init --recursive
cd source/neuron && yarn
cd source/neuron/packages/neuron-ui && yarn test
cd source/neuron/packages/neuron-ui && yarn test src/tests/validators/address/index.test.ts
```

Mapping check from this directory:

```bash
python3 ../../scripts/check_test_map.py --root ../..
```
