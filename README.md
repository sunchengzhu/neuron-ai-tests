# Neuron AI Tests

This standalone repository stores human-reviewed Neuron test intent and automation mapped by `TEST-MAP: <CASE-ID>`.

Independent runners and assurance approaches live under `suites/<suite>/`.

- `suites/electron-e2e/`: Electron E2E release-regression flows.
- `suites/wallet-main/`: wallet/main-process services, controllers, sync, transactions, database, hardware, and diagnostics.
- `suites/ui-renderer/`: React renderer workflows, IPC adapters, validation, formatting, state, widgets, and localization.

- `source/neuron/`: Neuron product checkout, tracked as a submodule on `develop`.
- `reviews/`: concise behavior tables.
- `scripts/check_test_map.py`: computed mapping coverage.

Work on one review document at a time: present changed rows, stop for confirmation, implement confirmed cases, then run a focused test and the mapping checker. Stable commands follow.

Setup and run commands live in each suite README.

```bash
git submodule update --init --recursive
python3 scripts/check_test_map.py
python3 scripts/check_test_map.py --require-complete  # only for intentionally complete scope
```
