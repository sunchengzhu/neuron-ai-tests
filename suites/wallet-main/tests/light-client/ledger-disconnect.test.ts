import fr from '@ui/locales/fr.json'
import { withLightClient } from './scenario'

// TEST-MAP: NET-LC-01
test('断开已导入的 Ledger 后，主网轻客户端连续两轮监控保持在线且未重启', async () => {
  await withLightClient(async s => {
    // 1. 在主网轻客户端上导入 Ledger，确认设备仍可通信。
    await s.walletDB()
    const { device, open, close, send } = await s.importLedger()
    expect(device.isConnected).toBe(true)
    await expect(device.getAppVersion()).resolves.toBe('0.4.0')

    // 2. 通过真实启动入口建立在线基线。
    await s.start(17_000)
    expect(s.rpc.launch).toHaveBeenCalledTimes(1)
    expect(s.rpc.launch.mock.calls[0][0]).toMatch(/ckb-light-client(?:\.exe)?$/)
    expect(s.node.startedBundledNode).toBe(true)
    expect(s.samples.length).toBeGreaterThan(0)
    expect(s.latest.status).toBe('online')
    expect(s.check).not.toHaveBeenCalled()
    expect(s.rpc.height).toBeGreaterThan(0)
    expect(s.node.tipBlockNumber).toBe(String(s.rpc.height))

    // 3. 主动关闭 HID 会话，用同一条指令验证断开已生效。
    let observed = s.samples.length
    await device.disconnect()
    expect(device.isConnected).toBe(false)
    expect(close).toHaveBeenCalledTimes(1)
    await expect(device.getAppVersion()).rejects.toThrow('Ledger disconnected')
    const commands = send.mock.calls.length

    // 4. 每轮都要求新的区块头、在线事件和成功的节点探测，排除沿用旧状态。
    for (const [round, elapsed] of [35_000, 65_500].entries()) {
      const previousHeight = s.rpc.height
      await s.advanceTo(elapsed)
      expect(s.check).toHaveBeenCalledTimes(round + 1)
      await expect(s.check.mock.results[round].value).resolves.toBe(true)
      expect(s.rpc.probes).toHaveLength(round + 1)
      expect(s.rpc.probes[round]).toBe(s.network.remote)
      expect(s.rpc.height).toBeGreaterThan(previousHeight)
      expect(s.node.tipBlockNumber).toBe(String(s.rpc.height))
      expect(s.samples.length).toBeGreaterThan(observed)
      for (const { event, status } of s.samples.slice(observed)) {
        expect(event).toMatchObject({ connected: true, isBundledNode: true, startedBundledNode: true })
        expect(status).toBe('online')
      }
      // 固定扫描尚未开始，确认连接正常时组件未进入同步失败分支。
      const html = s.html
      expect(html).toContain(fr.translation.navbar['sync-not-start'])
      expect(html).not.toContain(fr.translation.sync['sync-failed'])
      observed = s.samples.length
    }
    expect(s.restart).not.toHaveBeenCalled()
    expect(s.rpc.launch).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledTimes(commands)
  })
}, 30_000)
