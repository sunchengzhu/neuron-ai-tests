import { removeProfile } from './sandbox'
import { importLedger } from './ledger'
import { simulateLightClient } from './node'
import { renderStatus } from './status'
import { debounceTime } from 'rxjs/operators'
import initDB, { dataSource } from '@wallet/src/database/chain/ormconfig'
import { getConnection } from '@wallet/src/database/chain/connection'
import NetworksService from '@wallet/src/services/networks'
import NodeService from '@wallet/src/services/node'
import CkbMonitor from '@wallet/src/services/monitor/ckb-monitor'
import { stopMonitor } from '@wallet/src/services/monitor'
import { ConnectionStatusSubject, type ConnectionStatus as NodeEvent } from '@wallet/src/models/subjects/node'
import fr from '@ui/locales/fr.json'
import { getConnectionStatus } from '@ui/utils/getConnectionStatus'

const FakeTimers = require('@sinonjs/fake-timers')

afterAll(async () => {
  jest.restoreAllMocks()
  try {
    await Promise.all(Object.values(dataSource).map(db => db?.isInitialized && db.destroy()))
  } finally {
    removeProfile()
  }
})

// TEST-MAP: NET-LC-01
test('断开已导入的 Ledger 后，主网轻客户端连续两轮监控保持在线且未重启', async () => {
  // 1. 在主网轻客户端上导入 Ledger，确认设备仍可通信。
  const networks = NetworksService.getInstance()
  await networks.activate('light_client')
  const network = networks.getCurrent()
  expect(network).toMatchObject({
    id: 'light_client',
    chain: 'light_client_mainnet',
    readonly: true,
    remote: 'http://127.0.0.1:9000',
  })
  await initDB(network.genesisHash)
  expect(getConnection().options.database).toBe(':memory:')
  await getConnection().synchronize(true)
  const { device, open, close, send } = await importLedger()
  expect(device.isConnected).toBe(true)
  await expect(device.getAppVersion()).resolves.toBe('0.4.0')

  // 2. 通过真实启动入口建立在线基线。模拟 IPC 的防抖与界面的初始缓冲期。
  const rpc = simulateLightClient()
  const check = jest.spyOn(CkbMonitor.prototype, 'isLiving')
  const restart = jest.spyOn(CkbMonitor.prototype, 'restart')
  const clock = FakeTimers.withGlobal(globalThis).install({
    now: Date.now(),
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  })
  const started = Date.now()
  const samples: Array<{ event: NodeEvent; status: ReturnType<typeof getConnectionStatus> }> = []
  const events = ConnectionStatusSubject.pipe(debounceTime(50)).subscribe(event => {
    if (event.url !== network.remote) return
    const status = getConnectionStatus({ ...event, isTimeout: Date.now() - started > 15_000 })
    samples.push({ event, status })
  })
  const node = NodeService.getInstance()
  try {
    await Promise.all([node.tryStartNodeOnDefaultURI(), clock.tickAsync(17_000)])
    expect(rpc.launch).toHaveBeenCalledTimes(1)
    expect(rpc.launch.mock.calls[0][0]).toMatch(/ckb-light-client(?:\.exe)?$/)
    expect(node.startedBundledNode).toBe(true)
    expect(samples.length).toBeGreaterThan(0)
    expect(samples[samples.length - 1].status).toBe('online')
    expect(check).not.toHaveBeenCalled()
    expect(rpc.height).toBeGreaterThan(0)
    expect(node.tipBlockNumber).toBe(String(rpc.height))

    // 3. 主动关闭 HID 会话，用同一条指令验证断开已生效。
    samples.length = 0
    await device.disconnect()
    expect(device.isConnected).toBe(false)
    expect(close).toHaveBeenCalledTimes(1)
    await expect(device.getAppVersion()).rejects.toThrow('Ledger disconnected')
    const commands = send.mock.calls.length

    // 4. 每轮都要求新的区块头、在线事件和成功的节点探测，排除沿用旧状态。
    for (const [round, elapsed] of [35_000, 65_500].entries()) {
      const previousHeight = rpc.height
      await clock.tickAsync(started + elapsed - Date.now())
      expect(check).toHaveBeenCalledTimes(round + 1)
      await expect(check.mock.results[round].value).resolves.toBe(true)
      expect(rpc.probes).toHaveLength(round + 1)
      expect(rpc.probes[round]).toBe(network.remote)
      expect(rpc.height).toBeGreaterThan(previousHeight)
      expect(node.tipBlockNumber).toBe(String(rpc.height))
      expect(samples.length).toBeGreaterThan(0)
      for (const { event, status } of samples) {
        expect(event).toMatchObject({ connected: true, isBundledNode: true, startedBundledNode: true })
        expect(status).toBe('online')
      }
      // 固定扫描尚未开始，确认连接正常时组件未进入同步失败分支。
      const html = renderStatus(samples[samples.length - 1].status)
      expect(html).toContain(fr.translation.navbar['sync-not-start'])
      expect(html).not.toContain(fr.translation.sync['sync-failed'])
      samples.length = 0
    }
    expect(restart).not.toHaveBeenCalled()
    expect(rpc.launch).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledTimes(commands)
  } finally {
    node.stop?.()
    events.unsubscribe()
    try {
      await stopMonitor()
    } finally {
      clock.uninstall()
    }
  }
}, 30_000)
