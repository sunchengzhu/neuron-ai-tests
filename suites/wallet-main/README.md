# Neuron Wallet Main Tests

Focus: wallet/main-process services, controllers, sync, transactions, database, hardware, and diagnostics.

## Layout

- `reviews/`: concise reviewer-facing case tables.
- `tests/`: executable tests or targets.
- `fixtures/`: suite-owned reusable inputs.

## Stable Commands

Run these commands from the test repository root with Node.js 22 and Yarn Classic.
Use a Node build of SQLite for Jest. Keep dependency install scripts enabled.

```bash
git submodule update --init --recursive
(cd source/neuron && HUSKY=0 yarn install --frozen-lockfile)
source/neuron/node_modules/.bin/jest --config suites/wallet-main/jest.config.cjs --runInBand --runTestsByPath suites/wallet-main/tests/light-client/ledger-disconnect.test.ts
source/neuron/node_modules/.bin/tsc --noEmit -p suites/wallet-main/tsconfig.json
python3 scripts/check_test_map.py --root .
```

The [light client test](tests/light-client/ledger-disconnect.test.ts) runs Neuron's wallet services,
Ledger SDK and connection status component against a temporary profile and in-memory SQLite.
The HID session, process, sockets, RPC replies and clock are simulated. The test closes the HID
session through Neuron. It does not exercise physical USB removal or a live chain scan.
See the [review cases](../../reviews/network/node-sync.md) for expected behavior.

The pinned Neuron checkout pairs Jest 27.5.1 with ts-jest 29.2.0. The transformer reports an
untested Jest version at startup.

## Upstream wallet tests

Run either command independently from the repository root after setup.

```bash
(cd source/neuron/packages/neuron-wallet && yarn test)
(cd source/neuron/packages/neuron-wallet && yarn test --runTestsByPath tests/services/wallets.test.ts)
```

To check mappings from `suites/wallet-main/`, run

```bash
python3 ../../scripts/check_test_map.py --root ../..
```
