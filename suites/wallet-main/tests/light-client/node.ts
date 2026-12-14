import fs from 'fs'
import path from 'path'
import { EventEmitter } from 'events'
import { spawn } from 'child_process'
import { busyPorts, portAttempts } from './sandbox'
import SettingsService from '@wallet/src/services/settings'

type Request = { method: string; url: string; ms: number }

// Keep port selection, config updates, RPC formatting and retries in Neuron.
export function simulateLightClient(elapsed: () => number) {
  const folder = SettingsService.getInstance().getNodeDataPath()
  fs.mkdirSync(folder, { recursive: true })
  const config = path.join(folder, 'ckb_light.toml')
  fs.writeFileSync(config, '[rpc]\nlisten_address = "127.0.0.1:9000"\n')

  const launch = spawn as unknown as jest.Mock
  const rpc = {
    busyPorts,
    portAttempts,
    launch,
    launches: [] as string[],
    lastLaunchMs: 0,
    exits: [] as number[],
    requests: [] as Request[],
    probes: [] as string[],
    deniedWrites: jest.fn(),
    height: 0,
    denyWrite: false,
    externalNode: false,
    exitOnLaunch: false,
    failTips: false,
    fixedHeight: false,
    nodeInfo: 'ok' as 'ok' | 'error' | 'pending',
    onLaunch: undefined as (() => void) | undefined,
    get headers() {
      return this.requests.filter(r => r.method === 'get_tip_header')
    },
  }

  const write = fs.writeFileSync
  jest.spyOn(fs, 'writeFileSync').mockImplementation((file, data, options) => {
    if (file === config && rpc.denyWrite) {
      rpc.deniedWrites(elapsed())
      throw new Error('EACCES: cannot write ckb_light.toml')
    }
    return write(file, data, options)
  })
  // No real process output. Avoid leaving the runner's log stream open.
  jest.spyOn(fs, 'createWriteStream').mockReturnValue({ write: jest.fn() } as unknown as fs.WriteStream)

  let listening: string | undefined
  launch.mockImplementation((_binary, args: string[]) => {
    const toml = fs.readFileSync(args[args.indexOf('--config-file') + 1], 'utf8')
    const url = 'http://' + toml.match(/listen_address = "([^"]+)"/)![1]
    rpc.launches.push(url)
    rpc.lastLaunchMs = elapsed()
    const child = new EventEmitter()
    if (rpc.exitOnLaunch) {
      setTimeout(() => {
        child.emit('error', new Error('Simulated startup failure'))
        child.emit('close', 1)
        rpc.exits.push(elapsed())
      }, 10)
    } else {
      listening = url
      rpc.onLaunch?.()
    }
    return Object.assign(child, {
      kill() {
        listening = undefined
        child.emit('close', 0)
      },
    })
  })

  globalThis.fetch = async (url, init) => {
    const { id, method } = JSON.parse(init!.body as string)
    rpc.requests.push({ method, url: String(url), ms: elapsed() })
    const external = rpc.externalNode && url === 'http://127.0.0.1:9000'
    if (!external && url !== listening) throw new Error('No node listening at ' + url)
    let result: { version: string; protocols: [] } | { number: string }
    if (method === 'local_node_info') {
      if (rpc.nodeInfo === 'pending') return new Promise<Response>(() => {})
      if (rpc.nodeInfo === 'error') throw new Error('Node information unavailable')
      rpc.probes.push(String(url))
      result = { version: 'test', protocols: [] }
    } else if (method === 'get_tip_header') {
      if (rpc.failTips) throw new Error('Header unavailable')
      if (!rpc.fixedHeight || !rpc.height) rpc.height++
      result = { number: '0x' + rpc.height.toString(16) }
    } else {
      throw new Error('Unexpected RPC method ' + method)
    }
    return { json: async () => ({ id, jsonrpc: '2.0', result }) } as Response
  }
  return rpc
}
