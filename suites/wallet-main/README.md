# Neuron Wallet Main Tests

Focus: wallet/main-process services, controllers, sync, transactions, database, hardware, and diagnostics.

## Layout

- `reviews/`: concise reviewer-facing case tables.
- `tests/`: executable tests or targets.
- `fixtures/`: suite-owned reusable inputs.

## Mainnet light client

Run these commands from the repository root with Node.js 22 and Yarn Classic.
Keep installation scripts enabled so SQLite builds for Node.js.

```bash
git submodule update --init --recursive
(cd source/neuron && HUSKY=0 yarn install --frozen-lockfile)
```

The default Jest command runs the regression tests (`*.test.ts`). The
[wallet switch case](tests/light-client/wallet-switch.test.ts) runs twice, once online and
once after a configuration write failure.

```bash
source/neuron/node_modules/.bin/jest --config suites/wallet-main/jest.config.cjs --runInBand --verbose
source/neuron/node_modules/.bin/tsc --noEmit -p suites/wallet-main/tsconfig.json
python3 scripts/check_test_map.py --root .
```

To focus on a single file, append `--runTestsByPath suites/wallet-main/tests/light-client/ledger-disconnect.test.ts`
to the Jest command. Run the following groups separately when investigating a change.
They describe the pinned version and stay outside the default regression run.

```bash
# Reproduce suspected bugs in process exit handling and fallback RPC ports.
source/neuron/node_modules/.bin/jest --config suites/wallet-main/jest.config.cjs --runInBand --verbose --testMatch '**/*.repro.ts'

# Observe connection status and health checks during sustained or partial RPC failures.
source/neuron/node_modules/.bin/jest --config suites/wallet-main/jest.config.cjs --runInBand --verbose --testMatch '**/*.observe.ts'
```

A passing reproduction means that the suspected symptom occurred. Revisit the
[review cases](../../reviews/network/node-sync.md) when the product changes.

Each scenario starts with fresh Neuron modules and a temporary profile. The tests run the
wallet services, RPC client, health monitor and connection status component with a virtual
clock and simulated processes, sockets and RPC replies. Wallet cases use the Ledger SDK,
simulated HID and in-memory SQLite. Closing a HID session does not test physical USB removal.
The tests do not run a live chain scan or the entire Electron window.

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
