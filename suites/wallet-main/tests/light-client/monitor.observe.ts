import fr from '@ui/locales/fr.json'
import { withLightClient } from './scenario'

// These observations describe the pinned version within a finite window.
// They are opt-in so a change in recovery policy does not block the regression suite.

// TEST-MAP: NET-LC-10
test('重启后两项查询仍失败，观察 65.5 秒内的重试与连接提示', async () => {
  await withLightClient(async s => {
    // 1. 确认已在线，让两类查询持续失败，包括重启之后的请求。
    await s.start(17_000)
    expect(s.latest.status).toBe('online')
    const height = s.rpc.height
    const previous = s.samples.length
    s.rpc.nodeInfo = 'error'
    s.rpc.failTips = true
    await s.advanceTo(25_000)
    expect(s.latest.status).toBe('connecting')
    expect(s.restart).not.toHaveBeenCalled()

    // 2. 记录每次重启后的新请求和连接状态，不推断观察窗口以后的行为。
    for (const [round, elapsed] of [45_000, 65_500].entries()) {
      await s.advanceTo(elapsed)
      await expect(s.check.mock.results[round].value).resolves.toBe(false)
      expect(s.restart).toHaveBeenCalledTimes(round + 1)
      expect(s.rpc.launch).toHaveBeenCalledTimes(round + 2)
      expect(s.rpc.headers.some(r => r.ms > s.rpc.lastLaunchMs)).toBe(true)
      expect(s.lastReading.ms).toBeGreaterThan(s.rpc.lastLaunchMs)
      expect(s.lastReading.connected).toBe(false)
      expect(s.latest.ms).toBeGreaterThan(s.rpc.lastLaunchMs)
      expect(s.latest.event).toMatchObject({ startedBundledNode: true, connected: false })
      expect(s.latest.status).toBe('connecting')
      expect(s.html).toContain(fr.translation.navbar.connecting)
    }
    expect(s.rpc.height).toBe(height)
    expect(s.samples.length).toBeGreaterThan(previous)
    for (const sample of s.samples.slice(previous)) expect(sample.status).toBe('connecting')
  })
})

// TEST-MAP: NET-LC-15
test('节点信息持续失败但区块头正常，观察在线期间的监控重启', async () => {
  await withLightClient(async s => {
    // 1. 只让节点信息报错，保留区块头响应。
    await s.start(17_000)
    expect(s.latest.status).toBe('online')
    s.rpc.nodeInfo = 'error'

    // 2. 每轮分别对照失败的监控、实际重启和继续更新的高度与连接事件。
    for (const [round, elapsed] of [45_000, 65_500].entries()) {
      const height = s.rpc.height
      const previous = s.samples.length
      await s.advanceTo(elapsed)
      await expect(s.check.mock.results[round].value).resolves.toBe(false)
      expect(s.restart).toHaveBeenCalledTimes(round + 1)
      expect(s.rpc.launch).toHaveBeenCalledTimes(round + 2)
      expect(s.rpc.headers.some(r => r.ms > s.rpc.lastLaunchMs)).toBe(true)
      expect(s.lastReading.ms).toBeGreaterThan(s.rpc.lastLaunchMs)
      expect(s.lastReading.connected).toBe(true)
      expect(s.latest.ms).toBeGreaterThan(s.rpc.lastLaunchMs)
      expect(s.rpc.height).toBeGreaterThan(height)
      expect(s.node.tipBlockNumber).toBe(String(s.rpc.height))
      expect(s.samples.length).toBeGreaterThan(previous)
      for (const { event, status } of s.samples.slice(previous)) {
        expect(event.connected).toBe(true)
        expect(status).toBe('online')
      }
      expect(s.html).not.toContain(fr.translation.sync['sync-failed'])
    }
  })
})
