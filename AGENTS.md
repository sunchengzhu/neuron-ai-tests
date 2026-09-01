# Neuron AI Tests Project Instructions

This is the canonical project instruction file for the standalone Neuron reviewer-first test project.

## Target

- Source repository: `https://github.com/nervosnetwork/neuron.git`
- Local checkout: `source/neuron/`
- Default revision: `develop`; initialization evidence: `develop@9bca6e7d1e1885ad92410f172dbe9e7b958f0637` from the upstream repository.
- Product shape: Electron desktop wallet with a React renderer in `packages/neuron-ui` and the wallet/main process in `packages/neuron-wallet`.
- Stable entry points: root package scripts, `playwright.config.ts`, `e2e/fixtures/electron.ts`, Electron IPC channels in `packages/neuron-ui/src/services/remote`, controllers in `packages/neuron-wallet/src/controllers`, services in `packages/neuron-wallet/src/services`, and persistence under `packages/neuron-wallet/src/database`.
- Stable setup command: `git submodule update --init --recursive`, then `cd source/neuron && yarn`.
- Mapping command: `python3 scripts/check_test_map.py`.

Independent runners and assurance approaches live under `suites/<suite>/`.

Initialized approaches: `electron-e2e`, `wallet-main`, `ui-renderer`.

- `suites/electron-e2e/`: Electron E2E release-regression flows across the Vite renderer, Electron main process, and isolated user data.
- `suites/wallet-main/`: wallet/main-process service, controller, sync, transaction, database, hardware, and diagnostic behavior.
- `suites/ui-renderer/`: React renderer workflows, remote IPC adapters, form validation, formatting, state, widgets, and localization behavior.

## Workflow

Work on one interface or review document and one gate at a time. Do not automatically advance to the next area.

1. Maintain the area boundary in `reviews/README.md`.
2. Write or materially revise one reviewer-facing case table under the owning suite.
3. Present the complete changed row set and stop before changing automated tests.
4. Wait for explicit confirmation.
5. Implement only confirmed cases with direct, readable tests and nearby `TEST-MAP: <CASE-ID>` comments.
6. Run the focused suite command and `python3 scripts/check_test_map.py`. Run a broader suite only when justified; inspect CI once rather than polling it.

Split larger scopes coherently instead of omitting behavior. Group related fields proved by the same operation and oracle.

## Review Rows

```markdown
| 用例 | 场景 | 预期结果 | 防止的问题 | 优先级 |
| --- | --- | --- | --- | --- |
| `RPC-01` | [scenario] | [observable result] | [problem prevented] | P0 |
```

- Use globally unique stable IDs and plain product language. Suggested prefixes: `APP`, `WAL`, `NET`, `TX`, `DAO`, `ASSET`, `MSIG`, `HW`, `DATA`, and `UI`.
- Preserve an ID when editing the same behavior.
- Use `待确认：<decision>` for ambiguity.
- Do not add approval, coverage, automation status, paths, implementation plans, or run history to the table.

## Feedback And Mapping

Read the nearest `reviews/review-feedback.md` before revising cases. On corrective feedback, append:

```text
- model: <model-id-or-unavailable> | cases: <case IDs or review scope> | feedback: <human feedback verbatim>
```

Preserve the wording, collapse line breaks, escape `|` as `\|`, and do not record approval without a correction. This is learning feedback, not a case status or approval ledger.

Map each automated case with one nearby `TEST-MAP: <CASE-ID>` comment. Coverage is computed from code; do not maintain a mapping ledger.

Automation belongs in this test project, not in the Neuron source submodule, unless the explicit task is to prepare a paired product-repo PR. Use `source/neuron` as the product under test and as the source of native helper imports, commands, and configuration.

## Efficiency And Handoff

- Read targeted source ranges and affected files; avoid repository dumps and repeated unchanged reads.
- Prefer one focused deterministic run. Bound live-network retries and report repeated unavailability as residual risk.
- Group automation explanations by shared reason and oracle; expand only changed, failed, ambiguous, or high-risk cases.
- Report changed IDs, coverage, literal verification result/exit status, residual risk, and the exact next gate. Do not repeat unchanged tables.

Keep stable commands current in the relevant README. Do not create per-PR reports, run archives, approval histories, or status ledgers.
