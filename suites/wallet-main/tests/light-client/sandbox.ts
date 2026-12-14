import fs from 'fs'
import os from 'os'
import path from 'path'

// Load before Neuron's singletons so no wallet or settings can use an existing profile.
if (process.env.NODE_ENV !== 'test') throw new Error('Wallet tests require NODE_ENV=test')
delete process.env.fileBasePath
const mockProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'neuron-wallet-'))
jest.mock('electron', () => ({
  app: { getPath: () => mockProfile, getLocale: () => 'en' },
}))
jest.mock('@wallet/src/utils/logger', () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  warn: jest.fn(),
  transports: { file: { getFile: () => ({ path: require('path').join(mockProfile, 'main.log') }) } },
}))
jest.mock('@wallet/src/block-sync-renderer', () => ({
  resetSyncTaskQueue: { asyncPush: jest.fn() },
  switchToNetwork: jest.fn(),
}))
jest.mock('@wallet/src/utils/redist-check', () => async () => true)
jest.mock('child_process', () => ({
  ...jest.requireActual('child_process'),
  spawn: jest.fn(),
  fork: () => {
    throw new Error('Unexpected worker')
  },
}))
const mockBusyPorts = new Set<number>()
const mockPortAttempts: number[] = []
export { mockBusyPorts as busyPorts, mockPortAttempts as portAttempts }

jest.mock('net', () => ({
  ...jest.requireActual('net'),
  Socket: class extends require('events').EventEmitter {
    setTimeout() {}
    connect(port: number, _host: string, onConnect: () => void) {
      mockPortAttempts.push(port)
      if (mockBusyPorts.has(port)) onConnect()
      else this.emit('error')
    }
    end() {}
    destroy() {}
  },
}))

const originalFetch = globalThis.fetch
globalThis.fetch = async () => {
  throw new Error('External RPC disabled')
}

export function removeProfile() {
  globalThis.fetch = originalFetch
  fs.rmSync(mockProfile, { recursive: true, force: true })
}
