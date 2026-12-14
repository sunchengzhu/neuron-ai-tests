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
import { getConnectionStatus } from '@ui/utils/getConnectionStatus'

const FakeTimers = require('@sinonjs/fake-timers')
type Sample = { event: NodeEvent; status: ReturnType<typeof getConnectionStatus>; ms: number }

export async function createSession() {
  const networks = NetworksService.getInstance()
  await networks.activate('light_client')
  const network = networks.getCurrent()
  expect(network).toMatchObject({
    id: 'light_client',
    chain: 'light_client_mainnet',
    readonly: true,
    remote: 'http://127.0.0.1:9000',
  })

  let started = 0
  const elapsed = () => Date.now() - started
  const rpc = simulateLightClient(elapsed)
  const check = jest.spyOn(CkbMonitor.prototype, 'isLiving')
  const restart = jest.spyOn(CkbMonitor.prototype, 'restart')
  const samples: Sample[] = []
  let clock: { tickAsync(ms: number): Promise<number>; uninstall(): void }
  let events: { unsubscribe(): void }
  let readings: { unsubscribe(): void }
  let lastReading: { connected: boolean; ms: number }
  let node: NodeService
  return {
    networks,
    network,
    rpc,
    samples,
    check,
    restart,
    importLedger,
    get node() {
      return node
    },
    get lastReading() {
      return lastReading
    },
    get latest() {
      return samples[samples.length - 1]
    },
    get html() {
      return renderStatus(this.latest.status)
    },
    async walletDB() {
      await initDB(network.genesisHash)
      expect(getConnection().options.database).toBe(':memory:')
      await getConnection().synchronize(true)
    },
    async start(ms: number, entry?: () => Promise<void>) {
      // Let SQLite and the Ledger SDK finish their real asynchronous setup before installing the clock.
      clock = FakeTimers.withGlobal(globalThis).install({
        now: Date.now(),
        toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
      })
      started = Date.now()
      // Match the IPC debounce, current URL filter and renderer's initial grace period.
      events = ConnectionStatusSubject.pipe(debounceTime(50)).subscribe(event => {
        if (event.url !== networks.getCurrent().remote) return
        const status = getConnectionStatus({ ...event, isTimeout: elapsed() > 15_000 })
        samples.push({ event, status, ms: elapsed() })
      })
      node = NodeService.getInstance()
      // The renderer receives periodic samples. Capture the actual RPC result between samples too.
      readings = node.connectionStatusSubject.subscribe(connected => {
        lastReading = { connected, ms: elapsed() }
      })
      await Promise.all([entry ? entry() : node.tryStartNodeOnDefaultURI(), clock.tickAsync(ms)])
    },
    advance: (ms: number) => clock.tickAsync(ms),
    advanceTo: (ms: number) => clock.tickAsync(ms - elapsed()),
    async close() {
      node?.stop?.()
      events?.unsubscribe()
      readings?.unsubscribe()
      try {
        await stopMonitor()
      } finally {
        clock?.uninstall()
        await Promise.all(Object.values(dataSource).map(db => db?.isInitialized && db.destroy()))
      }
    },
  }
}
