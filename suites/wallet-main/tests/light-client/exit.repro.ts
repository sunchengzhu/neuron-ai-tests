import fr from '@ui/locales/fr.json'
import { withLightClient } from './scenario'

// TEST-MAP: NET-LC-08
test('子进程异步退出后启动标记仍为真，界面持续连接中，监控重复启动', async () => {
  await withLightClient(async s => {
    // 1. spawn 正常返回，异步触发 error 和 close，所有尝试均没有可用的 RPC。
    const { CKBLightRunner } = await import('@wallet/src/services/light-runner')
    s.rpc.exitOnLaunch = true
    await s.start(17_000)

    // 2. 比较首次退出及两次重试后的进程引用、启动标记和新连接事件。
    for (const [round, elapsed] of [25_000, 45_000, 65_500].entries()) {
      await s.advanceTo(elapsed)
      expect(s.restart).toHaveBeenCalledTimes(round)
      expect(s.rpc.launch).toHaveBeenCalledTimes(round + 1)
      expect(s.rpc.exits).toHaveLength(round + 1)
      expect(CKBLightRunner.getInstance()).toHaveProperty('runnerProcess', undefined)
      expect(s.node.startedBundledNode).toBe(true)
      expect(s.latest.ms).toBeGreaterThan(s.rpc.exits[round])
      expect(s.latest.event).toMatchObject({ connected: false, startedBundledNode: true })
      expect(s.latest.status).toBe('connecting')
      expect(s.html).toContain(fr.translation.navbar.connecting)
    }
    expect(s.rpc.height).toBe(0)
    expect(s.samples.some(sample => sample.event.connected)).toBe(false)
  })
})
