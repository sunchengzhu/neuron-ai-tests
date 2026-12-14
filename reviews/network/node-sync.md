# 主网轻客户端连接与钱包切换用例

## 导读

- **要解决的问题**　钱包显示“同步失败”、余额为零、交易历史为空时，分别判断本机节点是否可用、当前钱包在本地有没有记录。
- **行为变化**　通过断开设备、让节点失去响应、恢复配置写入等操作，观察连接提示和钱包数据如何变化。未修改 Neuron 的行为。
- **主要风险**　节点还没准备好就显示在线，或者用户切换钱包时看见另一个钱包的余额和交易。
- **能测到什么**　按钱包主进程集成测试设计。使用模拟设备和本地节点响应，检查连接事件、状态提示及本地数据库的查询结果。
- **测不到什么**　不验证实体设备的 USB 驱动、交易签名、真实节点的链上扫描或桌面窗口的实际刷新，也不能由此判定某个用户的资产归属。

问题来自 v0.204.1 的现象描述，缺少现场诊断包。设计依据为 Neuron [9bca6e7d](https://github.com/nervosnetwork/neuron/tree/9bca6e7d1e1885ad92410f172dbe9e7b958f0637) 的源码和既有测试。下文把长期回归要求、疑似缺陷和当前行为分开，避免把已知异常写成发布要求。

## 需要你决定

当前用例范围无待定项。外部节点失联后的提示文案和恢复策略单独讨论，不影响 NET-LC-07 的接管边界。

## 分类

| 用途 | 用例 | 判断方式 |
| --- | --- | --- |
| 正式回归（11 条） | NET-LC-01 至 NET-LC-07、NET-LC-11 至 NET-LC-14 | 验证需要保持的行为。 |
| 疑似 Bug 复现（2 条） | NET-LC-08、NET-LC-09 | 记录异常证据，修复后重新定义预期。 |
| 行为观察（2 条） | NET-LC-10、NET-LC-15 | 记录状态和监控动作，保留时序上下文。 |

后两类均不作为长期 CI 阻断条件。默认 Jest 入口只收集正式回归，其他两类使用[独立命令](../../suites/wallet-main/README.md#mainnet-light-client)按需运行。表中勾选表示用例已关联自动化代码。

## 用例

- **环境**　使用内置主网轻客户端，核对网络标识 `light_client` 和链标识 `light_client_mainnet`。初始 RPC 地址为 `http://127.0.0.1:9000`。固定依赖检查通过，不覆盖不同版本的 Windows 依赖检查。界面处于非迁移、非暂停状态。
- **启动**　每例独立开始。除外部节点预检成功或手动忽略的场景外，默认地址上没有可用节点，预检失败并启用监控。正常启动时确认进程已创建、节点信息与区块头均可读取。在线只表示能获取区块头，不能据此判定扫描完成。
- **计时**　从初始化或切换网络起，前 15 秒为连接缓冲期，此后按新事件判断。正常启动时从启动入口起观察 65.5 秒，包含预检重试和启用监控后的第 30、60 秒两轮探测。预检成功而跳过监控时，从预检结束、开始轮询起观察同样时长。中途断连前先验证节点在线，再在第 17 秒改变条件。探测悬挂时观察到第 76 秒，覆盖两轮各 15 秒的等待。
- **故障**　“节点不可达”指节点信息和区块头查询均立即返回错误。节点信息每轮最多尝试 3 次，间隔 100 毫秒，耗尽后才算本轮失败。分别记录 RPC 调用、监控重启和进程创建。依据为 `services/rpc-service.ts:17,82-89` 和 `utils/common.ts:8-20`。
- **钱包**　NET-LC-01 只导入一个模拟 Ledger。NET-LC-11 先创建观察钱包，再导入模拟 Ledger，并明确切回首钱包。首钱包类型只是测试设定。只给 Ledger 钱包预置一笔已确认、未花费的 123 CKB 收款。两者使用同一个主网和同一份轻客户端数据库。

<!-- TEST-CASES-BEGIN -->
| 用例 | 场景 | 预期结果 | 防止的问题 | 优先级 |
| --- | --- | --- | --- | --- |
| `NET-LC-01` | - [x] 节点在线且区块头可读时，断开已导入的 Ledger | 断开后仍能读到区块头，两轮监控均成功，保持在线且未重启节点 | 将硬件断开误判为网络故障 | P0 |
| `NET-LC-11` | - [x] 设备断开后，分别在节点在线与配置写入失败时，从观察钱包切到 Ledger 再切回 | 余额和交易数依次为 0/0、123 CKB/1、0/0，唯一交易为预置收款，未重新访问设备 | 混用不同钱包的记录或因断连清空本地视图 | P0 |
| `NET-LC-04` | - [x] 本机节点持续返回同一个有效区块头 | 多次读取仍在线，两轮监控均成功，未重启节点 | 将高度停滞误判为断连 | P1 |
| `NET-LC-02` | - [x] 启动及重试时都无法写入轻客户端配置 | 先显示连接中，缓冲期后显示同步失败，两次自动重试均未创建进程 | 无法写入配置却显示在线 | P0 |
| `NET-LC-03` | - [x] 预检失败且端口 9000 至 9002 均被占用 | 耗尽三个候选端口，未创建进程，显示同步失败并重试 | 端口耗尽后误报启动成功 | P1 |
| `NET-LC-05` | - [x] 节点由在线变为不可达，自动重启时配置无法写入 | 在线转为连接中，首次重启失败后显示同步失败 | 重启失败后沿用旧状态 | P0 |
| `NET-LC-06` | - [x] 初次配置写入失败，已显示同步失败后，在首次自动重试前恢复可写 | 无需手动操作，首次重试启动节点，重新读到区块头后恢复在线 | 短暂故障后无法自行恢复 | P0 |
| `NET-LC-12` | - [x] 节点在线后，区块头查询立即报错，监控的节点信息查询始终未返回 | 每次监控在等待 15 秒前不重启，超时后各发起一次重启，期间未重新上线 | 把未返回的请求当成立即失败，或永远等待 | P1 |
| `NET-LC-13` | - [x] 节点在线后仅区块头查询报错，首轮监控成功后恢复区块头响应 | 在线转为连接中，新区块头响应使其恢复在线，无需重启 | 将短暂查询错误当作进程失效 | P1 |
| `NET-LC-14` | - [x] 节点由在线变为不可达，首次自动重启后两项查询恢复 | 先显示连接中，重启一次后恢复在线，下一轮不再重启 | 进程恢复后仍无法连接或反复重启 | P0 |
| `NET-LC-07` | - [x] 预检识别出已有外部节点，区块头随后持续读取失败，用户未选择忽略 | 内置节点没有启动，也没有监控重启接管外部节点 | 未经用户选择就切换节点 | P0 |
| `NET-LC-08` | - [x] 每次请求启动后，子进程都异步报错并退出 | 复现进程已退出但仍标记已启动，持续显示连接中并重试 | 漏报进程退出和启动标记不一致 | P1 |
| `NET-LC-09` | - [x] 对比 9000 被非节点程序占用时的普通启动与用户手动忽略外部节点后启动 | 核对两路均监听 9001 时的请求地址，复现普通启动仍访问 9000，手动忽略后改用 9001 | 配置写入成功却无法连接实际监听端口 | P0 |
| `NET-LC-10` | - [x] 节点由在线变为不可达，进程重启后两项查询仍报错 | 观察窗口内由在线转为连接中，持续重试且未恢复在线 | 将创建进程误当成恢复在线 | P1 |
| `NET-LC-15` | - [x] 节点在线后仅节点信息查询持续报错，区块头查询始终成功 | 记录连接仍在线时监控是否发起重启及后续状态 | 忽略监控和连接检查的不同判据 | P1 |
<!-- TEST-CASES-END -->

## 测试树

<!-- TEST-TREE-BEGIN -->
- 主网轻客户端
  - 已导入的硬件钱包断开
    - 区块头仍可读，连接不受影响：NET-LC-01 [primary] -> SPEC-01
    - 在同一网络内切换钱包，分别查询本地收款：NET-LC-11 [primary] -> SPEC-02
  - 连接判断
    - 反复读取同一高度仍在线：NET-LC-04 [primary] -> SPEC-01
    - 启动必须先完成本机配置
      - 配置持续不可写：NET-LC-02 [primary] -> SPEC-03
      - 三个候选端口都不可用：NET-LC-03 [primary] -> SPEC-03
      - 掉线后重启时无法写入：NET-LC-05 [primary] -> SPEC-03
      - 写入恢复后自动连通：NET-LC-06 [primary] -> SPEC-04
    - 监控探测悬挂，等待超时再重启：NET-LC-12 [primary] -> SPEC-04
    - 仅区块头查询失败后恢复，无需重启：NET-LC-13 [primary] -> SPEC-01
    - 两种查询失败，重启一次恢复：NET-LC-14 [primary] -> SPEC-04
    - 预检识别外部节点，未经用户选择不接管：NET-LC-07 [primary] -> SPEC-05
  - 疑似 Bug 复现
    - 子进程异步退出后启动标记未清除：NET-LC-08 [primary] -> SPEC-06
    - 对比普通启动与手动忽略外部节点时的请求端口：NET-LC-09 [primary] -> SPEC-07
  - 行为观察
    - 运行中掉线，重启未能恢复：NET-LC-10 [primary] -> SPEC-06
    - 仅节点信息失败，在线时仍重启：NET-LC-15 [primary] -> SPEC-04
<!-- TEST-TREE-END -->

## Spec

以下源码路径均相对于上文指定版本的 `packages/neuron-wallet/src`，界面路径以 `neuron-ui` 标注。

### SPEC-01：连接状态与区块头读取结果一致
- Condition: 内置进程已启动，监控可读取节点信息，网络未切换。
- Expected: 区块头可读时保持在线。区块头暂时读不到时显示连接中，再次读到时恢复在线。上述变化无需重启。
- Observable: 操作后的新区块头响应、连接事件和监控重启次数。
- Basis: `services/node.ts:67-134`、`utils/ckb-rpc.ts:264-267`、`services/hardware/ledger.ts:48-55`、`services/monitor/ckb-monitor.ts:6-14`。
- Source: inference
- Testing: required

### SPEC-02：已缓存的收款按当前钱包隔离
- Condition: 设备已断开，两个钱包的本地收款不同，切换期间没有新增交易。
- Expected: 重新查询只返回所选钱包的余额与交易，不依赖设备再次连接。
- Observable: 当前钱包标识、余额总和、交易数量与哈希、设备访问记录。
- Basis: `controllers/api.ts:200-243`、`services/addresses.ts:393-423`、`controllers/transactions.ts:15-29`、`services/wallets.ts:521-539`。
- Source: inference
- Testing: required

### SPEC-03：启动准备失败且节点不可达时报告同步失败
- Condition: 预检找不到可用节点，配置写入或端口选择在启动进程前失败。
- Expected: 缓冲期内显示连接中，之后在收到未启动且未连接的事件时报告失败，定时监控继续重试。
- Observable: 端口探测或写入错误、启动调用次数、连接状态和法语提示。
- Basis: `services/light-runner.ts:119-154`、`utils/get-usable-port.ts:32-40`、`services/node.ts:137-201`、`neuron-ui/src/utils/getConnectionStatus.ts:3-12`。
- Source: observation
- Testing: required

### SPEC-04：监控在探测失败或超时后重试，成功读取区块头才恢复在线
- Condition: 启动监控后节点信息查询立即失败或持续不返回，重试时配置可写、端口可用。
- Expected: 监控收到失败或等待半个监控周期超时后发起重启。在线状态由区块头响应独立决定。
- Observable: 探测开始及重启时刻、区块头请求结果和后续连接事件。
- Basis: `services/monitor/base.ts:20-47`、`services/monitor/ckb-monitor.ts:6-17`、`services/node.ts:99-153`、`../tests/services/monitor.test.ts`、[心跳与重启设计](https://github.com/nervosnetwork/neuron/pull/2422) 和 [定期检查调整](https://github.com/nervosnetwork/neuron/pull/2574)。
- Source: observation
- Testing: required

### SPEC-05：识别已有外部节点后不自动接管
- Condition: 默认地址的节点信息预检成功，之后区块头查询持续报错，用户未选择忽略外部节点。
- Expected: 不自动启动内置节点，也不通过内置监控替换已有节点。不限定报错文案和后续恢复方式。
- Observable: 预检响应、持续失败的区块头请求、内置进程启动和监控重启次数。
- Basis: [外部节点异常时避免重启内置节点](https://github.com/Magickbase/neuron-public-issues/issues/102)、[主网轻客户端的外部节点处理说明](https://github.com/Magickbase/neuron-public-issues/issues/284#issuecomment-1784582541)、`services/node.ts:137-154,173-184`。
- Source: explicit
- Testing: required

### SPEC-06：进程状态与界面连接状态可能不同
- Condition: 子进程启动后异步退出，或节点掉线后已重启但两项查询仍失败。
- Expected: 子进程退出可能清除进程引用而保留启动标记。内置节点仍标记为已启动时，断连超时也会显示连接中。只描述观察窗口内的表现，不要求无限等待。
- Observable: 进程退出、重启次数、启动标记、连接事件与界面状态。
- Basis: `services/light-runner.ts:140-185`、`services/node.ts:186-201`、`neuron-ui/src/tests/getConnectionStatus/fixtures.json` 中内置节点已启动且超时的用例。
- Source: observation
- Testing: required

### SPEC-07：选择备用端口后对照实际请求地址
- Condition: 普通启动时非节点程序占用 9000，预检失败。对照组的 9000 上有外部节点，用户明确选择忽略它。两组均可启动内置节点并使用 9001。
- Expected: 普通启动可能仍向 9000 轮询。手动忽略路径显式更新内部地址，预期后续请求转到 9001。两条路径都需追踪实际请求验证。
- Observable: 配置中的监听端口、模拟节点在 9001 的可用性、启动后的节点信息与区块头请求地址及连接事件。
- Basis: [v0.204.1 控制器的两条入口](https://github.com/nervosnetwork/neuron/blob/v0.204.1/packages/neuron-wallet/src/controllers/networks/index.ts#L113-L140)、`services/networks.ts:189-217`、[已有的配置端口测试](https://github.com/nervosnetwork/neuron/blob/v0.204.1/packages/neuron-wallet/tests/services/light-runner.test.ts#L338-L360)。已有测试只断言配置，未验证后续请求。
- Source: inference
- Testing: required

## 验证设计

- **连接状态**　通过 `NodeService.tryStartNodeOnDefaultURI()` 触发真实的端口选择、配置写入、监控和轮询。分别控制节点信息与区块头响应。以预置的可用时段、候选端口和子进程事件为对照，记录实际请求方法、目标地址和操作后的新事件。备用端口两组各自初始化，分别走普通启动和控制器手动忽略路径。只比较启动完成且手动路径已更新地址之后的新请求，排除切换前已发出的轮询。两组均通过 `NetworksController.start()` 启动。仅在控制器调用期间解除测试模式下跳过启动的逻辑，隔离链信息加载和后台扫描。手动组再调用 `startNodeIgnoreExternal()`，确认控制器调用 `updateInternalRemote()`，并检查实际地址。模拟进程收到 `kill()` 后及时发出 `close`，避免重启一直等待退出。直接观察监控重启和进程启动。重启后的区块头请求与主进程连接结果单独记录，避免把之前的在线采样当成恢复。
- **界面提示**　按 `neuron-ui/src/containers/Main/hooks.ts:45-53,212-231` 模拟当前地址筛选与缓冲期，把连接事件交给实际的状态函数与法语状态组件。NET-LC-07 只检查是否接管，不断言提示和恢复策略。其余涉及断开提示的用例核对“Connexion”或“échec de la synchronisation”，在线时只判连接成功。法语依据见 `neuron-ui/src/components/SyncStatus/index.tsx:119-145` 和 `neuron-ui/src/locales/fr.json:23,720`。使用虚拟时间跨过采样周期，不把某个毫秒值写成产品要求。
- **设备断开**　通过真实 SDK 读取设备应用版本和扩展公钥，导入硬件钱包。确认节点已在线后主动关闭 HID 会话，再读版本应失败。对比断开后两轮监控结果、新区块头响应、连接事件与进程启动次数。
- **钱包查询**　使用公开测试公钥和模拟 HID，经过 Ledger SDK、钱包导入和地址生成。在内存 SQLite 中只给 Ledger 地址写入一笔 12,300,000,000 shannon 的收款，预先指定交易哈希。断开前确认导入和收款基线。每次调用 `WalletsController.activate()` 后调用 `getCurrent()`，断言响应成功、结果非空且 `result.id` 匹配预期钱包，再用实际返回的 ID 查询地址与历史，以预置金额、哈希和设备访问记录核对。切换前读取主进程连接快照，切换后等待下一次新采样事件，验证其连接标志。界面切换钱包时可能短暂重置为连接中（`neuron-ui/src/containers/Main/hooks.ts:98-110` 和 `neuron-ui/src/states/stateProvider/reducer.ts:132-146`），不要求提示全程不变。
- **证明边界**　运行主进程代码和状态组件，模拟进程、端口、设备、RPC 与界面事件转发。后台扫描隔离，设备断开后的查询预期来自源码与隔离模拟。测试无法证明真实链上余额、物理断线事件、完整 Electron 界面或生产环境故障原因。
