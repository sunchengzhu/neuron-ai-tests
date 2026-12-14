import fs from 'fs'
import path from 'path'
import { EventEmitter } from 'events'
import { spawn } from 'child_process'
import SettingsService from '@wallet/src/services/settings'

// Stub the process and HTTP boundary, keeping the runner, RPC client and retries intact.
export function simulateLightClient() {
  const folder = SettingsService.getInstance().getNodeDataPath()
  fs.mkdirSync(folder, { recursive: true })
  const config = path.join(folder, 'ckb_light.toml')
  fs.writeFileSync(config, '[rpc]\nlisten_address = "127.0.0.1:9000"\n')

  let listening: string | undefined
  const launch = spawn as unknown as jest.Mock
  launch.mockImplementation((_binary, args: string[]) => {
    const toml = fs.readFileSync(args[args.indexOf('--config-file') + 1], 'utf8')
    listening = 'http://' + toml.match(/listen_address = "([^"]+)"/)![1]
    const child = new EventEmitter()
    return Object.assign(child, {
      kill() {
        listening = undefined
        child.emit('close', 0)
      },
    })
  })
  // No real process output. Avoid leaving the runner's log stream open.
  jest.spyOn(fs, 'createWriteStream').mockReturnValue({ write: jest.fn() } as unknown as fs.WriteStream)

  const probes: string[] = []
  let height = 0
  globalThis.fetch = async (url, init) => {
    const { id, method } = JSON.parse(init!.body as string)
    if (url !== listening) throw new Error('No node listening at ' + url)
    let result: { version: string; protocols: [] } | { number: string }
    if (method === 'local_node_info') {
      probes.push(String(url))
      result = { version: 'test', protocols: [] }
    } else if (method === 'get_tip_header') {
      result = { number: '0x' + (++height).toString(16) }
    } else {
      throw new Error('Unexpected RPC method ' + method)
    }
    return { json: async () => ({ id, jsonrpc: '2.0', result }) } as Response
  }
  return {
    launch,
    probes,
    get height() {
      return height
    },
  }
}
