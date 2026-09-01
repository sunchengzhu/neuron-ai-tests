# Neuron Wallet Main Tests

Focus: wallet/main-process services, controllers, sync, transactions, database, hardware, and diagnostics.

## Layout

- `reviews/`: concise reviewer-facing case tables.
- `tests/`: executable tests or targets.
- `fixtures/`: suite-owned reusable inputs.

## Stable Commands

```bash
git submodule update --init --recursive
cd source/neuron && yarn
cd source/neuron/packages/neuron-wallet && yarn test
cd source/neuron/packages/neuron-wallet && yarn test --runTestsByPath tests/services/wallets.test.ts
```

Mapping check from this directory:

```bash
python3 ../../scripts/check_test_map.py --root ../..
```
