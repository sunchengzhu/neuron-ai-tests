import { withLightClient } from './scenario'

// Only skip the database initialization and background scanner. Keep activation,
// initial connection checks, port selection and internal URL updates in Neuron.
jest.mock(
  '@wallet/src/controllers/networks/chain-info',
  () =>
    class {
      async load() {
        return false
      }
    }
)

async function runController(action: 'start' | 'startNodeIgnoreExternal') {
  const { default: env } = await import('@wallet/src/env')
  const { default: NetworksController } = await import('@wallet/src/controllers/networks')
  const testMode = env.isTestMode
  try {
    // The controller skips both production entry points in test mode.
    env.isTestMode = false
    await new NetworksController()[action]()
  } finally {
    env.isTestMode = testMode
  }
}

const defaultUrl = 'http://127.0.0.1:9000'
const fallbackUrl = 'http://127.0.0.1:9001'

function requestedUrls(requests: Array<{ method: string; url: string }>, method: string) {
  return [...new Set(requests.filter(r => r.method === method).map(r => r.url))]
}

// TEST-MAP: NET-LC-09
test('内置节点监听 9001 时，普通启动仍请求 9000，手动忽略外部节点后请求 9001', async () => {
  await withLightClient(async s => {
    // 1. 非节点程序占用 9000。预检三次均失败，内置节点按实际写入的配置监听 9001。
    s.rpc.busyPorts.add(9000)
    await s.start(17_000, () => runController('start'))
    const preflight = s.rpc.requests.filter(r => r.method === 'local_node_info')
    expect(preflight.map(r => r.url)).toEqual([defaultUrl, defaultUrl, defaultUrl])
    expect(s.rpc.probes).toHaveLength(0)
    expect(s.rpc.launches).toEqual([fallbackUrl])

    // 2. 独立确认 9001 可读，不改钱包地址，也不把这两次请求计入后续观察。
    const { default: RpcService } = await import('@wallet/src/services/rpc-service')
    const probe = new RpcService(fallbackUrl, s.network.type, 1)
    await expect(probe.localNodeInfo()).resolves.toHaveProperty('version')
    expect(Number(await probe.getTipBlockNumber())).toBeGreaterThan(0)
    const offset = s.rpc.requests.length
    const observed = s.samples.length

    // 3. 两轮监控期间，节点信息和区块头查询仍发往 9000，钱包保持连接中。
    await s.advanceTo(65_500)
    const requests = s.rpc.requests.slice(offset)
    expect(s.check).toHaveBeenCalledTimes(2)
    expect(s.restart).toHaveBeenCalledTimes(2)
    expect(s.rpc.launches).toEqual([fallbackUrl, fallbackUrl, fallbackUrl])
    expect(requestedUrls(requests, 'local_node_info')).toEqual([defaultUrl])
    expect(requestedUrls(requests, 'get_tip_header')).toEqual([defaultUrl])
    expect(s.networks.getCurrent().remote).toBe(defaultUrl)
    expect(s.samples.length).toBeGreaterThan(observed)
    for (const { event, status } of s.samples.slice(observed)) {
      expect(event).toMatchObject({ url: defaultUrl, connected: false, startedBundledNode: true })
      expect(status).toBe('connecting')
    }
    const { default: fr } = await import('@ui/locales/fr.json')
    expect(s.html).toContain(fr.translation.navbar.connecting)
  })

  await withLightClient(async s => {
    // 4. 换用独立配置，9000 上有可用的外部节点，用户选择忽略前没有启动内置节点。
    s.rpc.busyPorts.add(9000)
    s.rpc.externalNode = true
    await s.start(17_000, () => runController('start'))
    expect(s.rpc.probes).toEqual([defaultUrl])
    expect(s.rpc.launches).toHaveLength(0)
    expect(s.latest).toMatchObject({ event: { url: defaultUrl, connected: true }, status: 'online' })

    // 5. 仅在调用控制器期间解除测试模式的跳过逻辑，由控制器自行更新网络地址。
    const update = jest.spyOn(s.networks, 'updateInternalRemote')
    await runController('startNodeIgnoreExternal')
    expect(update).toHaveBeenCalledTimes(1)
    expect(s.rpc.launches).toEqual([fallbackUrl])
    expect(s.networks.getCurrent().remote).toBe(fallbackUrl)

    // 6. 等切换前的轮询和状态通知结束，再检查两轮监控和新区块头的来源。
    await s.advance(2_000)
    const offset = s.rpc.requests.length
    const height = s.rpc.height
    const observed = s.samples.length
    await s.advance(63_500)
    const requests = s.rpc.requests.slice(offset)
    expect(s.check).toHaveBeenCalledTimes(2)
    for (const check of s.check.mock.results) await expect(check.value).resolves.toBe(true)
    expect(s.restart).not.toHaveBeenCalled()
    expect(requestedUrls(requests, 'local_node_info')).toEqual([fallbackUrl])
    expect(requestedUrls(requests, 'get_tip_header')).toEqual([fallbackUrl])
    expect(s.rpc.height).toBeGreaterThan(height)
    expect(s.node.tipBlockNumber).toBe(String(s.rpc.height))
    expect(s.samples.length).toBeGreaterThan(observed)
    for (const { event, status } of s.samples.slice(observed)) {
      expect(event).toMatchObject({ url: fallbackUrl, connected: true, startedBundledNode: true })
      expect(status).toBe('online')
    }
  })
}, 30_000)
