import fr from '@ui/locales/fr.json'
import { withLightClient } from './scenario'

// TEST-MAP: NET-LC-04
test('反复收到同一高度的有效区块头，连接保持在线且无需重启', async () => {
  await withLightClient(async s => {
    // 1. 首次返回高度 1，后续每次请求都成功返回同一个区块头。
    s.rpc.fixedHeight = true
    await s.start(17_000)
    expect(s.latest.status).toBe('online')
    expect(s.node.tipBlockNumber).toBe('1')

    // 2. 每轮都要有新的查询和在线事件，不能只读取上次保存的高度。
    for (const [round, elapsed] of [35_000, 65_500].entries()) {
      const offset = s.rpc.requests.length
      const previous = s.samples.length
      await s.advanceTo(elapsed)
      const headers = s.rpc.requests.slice(offset).filter(r => r.method === 'get_tip_header')
      expect(headers.length).toBeGreaterThan(1)
      expect(s.node.tipBlockNumber).toBe('1')
      expect(s.samples.length).toBeGreaterThan(previous)
      for (const sample of s.samples.slice(previous)) expect(sample.status).toBe('online')
      expect(s.check).toHaveBeenCalledTimes(round + 1)
      await expect(s.check.mock.results[round].value).resolves.toBe(true)
    }
    expect(s.restart).not.toHaveBeenCalled()
    expect(s.rpc.launch).toHaveBeenCalledTimes(1)
  })
})

// TEST-MAP: NET-LC-05
test('节点掉线后配置不可写，首次重启失败后从连接中转为同步失败', async () => {
  await withLightClient(async s => {
    // 1. 在线后同时中断两种 RPC，并拒绝重启时的配置写入。
    await s.start(17_000)
    expect(s.latest.status).toBe('online')
    expect(s.rpc.launch).toHaveBeenCalledTimes(1)
    s.rpc.failTips = true
    s.rpc.nodeInfo = 'error'
    s.rpc.denyWrite = true
    await s.advanceTo(25_000)
    expect(s.latest.event).toMatchObject({ connected: false, startedBundledNode: true })
    expect(s.latest.status).toBe('connecting')
    expect(s.html).toContain(fr.translation.navbar.connecting)
    expect(s.restart).not.toHaveBeenCalled()

    // 2. 监控重启失败后，等待一次新的连接采样再判断提示。
    await s.advanceTo(45_000)
    expect(s.restart).toHaveBeenCalledTimes(1)
    expect(s.rpc.deniedWrites).toHaveBeenCalledTimes(1)
    expect(s.latest.ms).toBeGreaterThan(s.rpc.deniedWrites.mock.calls[0][0])
    expect(s.latest.event).toMatchObject({ connected: false, startedBundledNode: false })
    expect(s.latest.status).toBe('offline')
    expect(s.html).toContain(fr.translation.sync['sync-failed'])
    await s.advanceTo(65_500)
    expect(s.rpc.deniedWrites).toHaveBeenCalledTimes(2)
    expect(s.rpc.launch).toHaveBeenCalledTimes(1)
    expect(s.latest.status).toBe('offline')
  })
})

// TEST-MAP: NET-LC-12
test('节点信息请求一直未返回，两轮监控分别等满 15 秒才重启', async () => {
  await withLightClient(async s => {
    // 1. 区块头立即失败，节点信息既不成功也不报错。
    await s.start(17_000)
    expect(s.latest.status).toBe('online')
    const offset = s.rpc.requests.length
    const previous = s.samples.length
    s.rpc.failTips = true
    s.rpc.nodeInfo = 'pending'

    // 2. 从每轮实际发出请求的时刻计算超时，检查边界两侧的重启次数。
    for (const [round, elapsed] of [31_000, 61_000].entries()) {
      await s.advanceTo(elapsed)
      const pending = s.rpc.requests.slice(offset).filter(r => r.method === 'local_node_info')
      expect(pending).toHaveLength(round + 1)
      const deadline = pending[round].ms + 15_000
      await s.advanceTo(deadline - 1)
      expect(s.rpc.headers.some(r => r.ms > pending[round].ms)).toBe(true)
      expect(s.latest.ms).toBeGreaterThan(pending[round].ms)
      expect(s.latest.event.connected).toBe(false)
      expect(s.restart).toHaveBeenCalledTimes(round)
      expect(s.rpc.launch).toHaveBeenCalledTimes(round + 1)
      await s.advanceTo(deadline + 100)
      expect(s.restart).toHaveBeenCalledTimes(round + 1)
      expect(s.rpc.launch).toHaveBeenCalledTimes(round + 2)
    }

    // 3. 重启不等于恢复在线。
    await s.advanceTo(76_000)
    expect(s.samples.length).toBeGreaterThan(previous)
    for (const sample of s.samples.slice(previous)) expect(sample.event.connected).toBe(false)
    expect(s.restart).toHaveBeenCalledTimes(2)
  })
})

// TEST-MAP: NET-LC-13
test('仅区块头查询短暂失败，监控正常，恢复响应后自动上线', async () => {
  await withLightClient(async s => {
    // 1. 单独让区块头请求失败，健康检查仍可读到节点信息。
    await s.start(17_000)
    expect(s.latest.status).toBe('online')
    const height = s.rpc.height
    s.rpc.failTips = true
    await s.advanceTo(35_000)
    expect(s.latest.status).toBe('connecting')
    expect(s.html).toContain(fr.translation.navbar.connecting)
    expect(s.rpc.height).toBe(height)
    expect(s.rpc.probes).toEqual([s.network.remote])
    await expect(s.check.mock.results[0].value).resolves.toBe(true)

    // 2. 恢复区块头响应，验证高度前进、连接恢复，且未重启。
    s.rpc.failTips = false
    await s.advanceTo(45_000)
    expect(s.rpc.height).toBeGreaterThan(height)
    expect(s.node.tipBlockNumber).toBe(String(s.rpc.height))
    expect(s.latest.status).toBe('online')
    await s.advanceTo(65_500)
    expect(s.check).toHaveBeenCalledTimes(2)
    expect(s.restart).not.toHaveBeenCalled()
    expect(s.rpc.launch).toHaveBeenCalledTimes(1)
    expect(s.latest.status).toBe('online')
  })
})

// TEST-MAP: NET-LC-14
test('节点掉线后首次重启恢复两项查询，下一轮监控不再重启', async () => {
  await withLightClient(async s => {
    // 1. 两种 RPC 都无法访问，直到下一个进程实际创建时才恢复。
    await s.start(17_000)
    expect(s.latest.status).toBe('online')
    const height = s.rpc.height
    s.rpc.failTips = true
    s.rpc.nodeInfo = 'error'
    s.rpc.onLaunch = () => {
      s.rpc.failTips = false
      s.rpc.nodeInfo = 'ok'
    }
    await s.advanceTo(25_000)
    expect(s.latest.status).toBe('connecting')
    expect(s.html).toContain(fr.translation.navbar.connecting)
    expect(s.rpc.height).toBe(height)

    // 2. 首轮耗尽三次探测才重启，新进程返回区块头后恢复在线。
    const offset = s.rpc.requests.length
    await s.advanceTo(35_000)
    const probes = s.rpc.requests.slice(offset).filter(r => r.method === 'local_node_info')
    expect(probes.map(r => r.url)).toEqual(Array(3).fill(s.network.remote))
    expect(probes[2].ms).toBeLessThanOrEqual(s.rpc.lastLaunchMs)
    await expect(s.check.mock.results[0].value).resolves.toBe(false)
    expect(s.restart).toHaveBeenCalledTimes(1)
    expect(s.rpc.launches).toEqual([s.network.remote, s.network.remote])
    expect(s.rpc.height).toBeGreaterThan(height)
    expect(s.node.tipBlockNumber).toBe(String(s.rpc.height))
    expect(s.latest.status).toBe('online')

    // 3. 第二轮真实健康检查成功，进程数量不再增加。
    await s.advanceTo(65_500)
    await expect(s.check.mock.results[1].value).resolves.toBe(true)
    expect(s.rpc.probes).toEqual([s.network.remote])
    expect(s.restart).toHaveBeenCalledTimes(1)
    expect(s.rpc.launch).toHaveBeenCalledTimes(2)
    expect(s.latest.status).toBe('online')
  })
})
