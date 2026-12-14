import fr from '@ui/locales/fr.json'
import { withLightClient } from './scenario'

// TEST-MAP: NET-LC-02
test('配置始终不可写，缓冲期后提示同步失败，两轮重试均未创建进程', async () => {
  await withLightClient(async s => {
    // 1. 仅拒绝写入轻客户端配置，确认首次失败时仍处于连接缓冲期。
    s.rpc.denyWrite = true
    await s.start(14_000)
    expect(s.rpc.deniedWrites).toHaveBeenCalledTimes(1)
    expect(s.latest.status).toBe('connecting')
    expect(s.html).toContain(fr.translation.navbar.connecting)
    expect(s.node.startedBundledNode).toBe(false)

    // 2. 缓冲期结束后收到新状态，且尚未触发首次监控。
    await s.advanceTo(25_000)
    expect(s.latest.ms).toBeGreaterThan(15_000)
    expect(s.latest.status).toBe('offline')
    expect(s.html).toContain(fr.translation.sync['sync-failed'])
    expect(s.restart).not.toHaveBeenCalled()

    // 3. 两轮自动重试都到达写入步骤，不能误报启动成功。
    for (const [round, elapsed] of [35_000, 65_500].entries()) {
      await s.advanceTo(elapsed)
      expect(s.restart).toHaveBeenCalledTimes(round + 1)
      expect(s.rpc.deniedWrites).toHaveBeenCalledTimes(round + 2)
      expect(s.latest.event.startedBundledNode).toBe(false)
      expect(s.latest.status).toBe('offline')
    }
    expect(s.rpc.launch).not.toHaveBeenCalled()
  })
})

// TEST-MAP: NET-LC-03
test('三个候选端口全部被占用，启动和重试都未越过端口范围', async () => {
  await withLightClient(async s => {
    // 1. 端口有其他服务，节点信息预检失败。
    const ports = [9000, 9001, 9002]
    ports.forEach(port => s.rpc.busyPorts.add(port))
    await s.start(25_000)
    expect(s.rpc.requests.filter(r => r.method === 'local_node_info')).toHaveLength(3)
    expect(s.rpc.portAttempts).toEqual(ports)
    expect(s.latest.status).toBe('offline')
    expect(s.html).toContain(fr.translation.sync['sync-failed'])

    // 2. 每轮重试都重新探测三个端口，不能启动错误的进程。
    await s.advanceTo(65_500)
    expect(s.restart).toHaveBeenCalledTimes(2)
    expect(s.rpc.portAttempts).toEqual([...ports, ...ports, ...ports])
    expect(s.rpc.launch).not.toHaveBeenCalled()
    expect(s.latest.event).toMatchObject({ connected: false, startedBundledNode: false })
    expect(s.latest.status).toBe('offline')
  })
})

// TEST-MAP: NET-LC-06
test('首次重试前恢复配置写入，节点自动启动并重新上线', async () => {
  await withLightClient(async s => {
    // 1. 在首次自动重试之前，确认用户已能看到同步失败。
    s.rpc.denyWrite = true
    await s.start(25_000)
    expect(s.rpc.deniedWrites).toHaveBeenCalledTimes(1)
    expect(s.rpc.launch).not.toHaveBeenCalled()
    expect(s.latest.status).toBe('offline')
    expect(s.html).toContain(fr.translation.sync['sync-failed'])

    // 2. 只恢复写权限，不手动启动节点。首次重试后必须收到区块头。
    s.rpc.denyWrite = false
    await s.advanceTo(35_000)
    expect(s.restart).toHaveBeenCalledTimes(1)
    expect(s.rpc.launches).toEqual([s.network.remote])
    expect(s.rpc.height).toBeGreaterThan(0)
    expect(s.node.tipBlockNumber).toBe(String(s.rpc.height))
    expect(s.latest.event).toMatchObject({ connected: true, startedBundledNode: true })
    expect(s.latest.status).toBe('online')

    // 3. 第二轮监控成功，不再重启。
    await s.advanceTo(65_500)
    await expect(s.check.mock.results[1].value).resolves.toBe(true)
    expect(s.restart).toHaveBeenCalledTimes(1)
    expect(s.rpc.launch).toHaveBeenCalledTimes(1)
    expect(s.latest.status).toBe('online')
  })
})

// TEST-MAP: NET-LC-07
test('识别出外部节点后，即使持续读不到区块头也不自动接管', async () => {
  await withLightClient(async s => {
    // 1. 默认地址已有节点，预检成功，但区块头请求始终报错。
    s.rpc.externalNode = true
    s.rpc.busyPorts.add(9000)
    s.rpc.failTips = true
    await s.start(65_500)
    expect(s.rpc.requests[0]).toMatchObject({ method: 'local_node_info', url: s.network.remote })
    expect(s.rpc.probes[0]).toBe(s.network.remote)
    const headers = s.rpc.headers
    expect(headers.length).toBeGreaterThan(1)
    expect(new Set(headers.map(r => r.url))).toEqual(new Set([s.network.remote]))
    expect(headers[headers.length - 1].ms).toBeGreaterThan(60_000)
    expect(s.latest.event.connected).toBe(false)

    // 2. 未选择忽略外部节点，不限定报错文案或未来的恢复策略。
    expect(s.rpc.launch).not.toHaveBeenCalled()
    expect(s.restart).not.toHaveBeenCalled()
    expect(s.node.startedBundledNode).toBe(false)
  })
})
