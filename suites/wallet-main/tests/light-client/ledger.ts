// Neuron's setup replaces the CKB app too. Restore its SDK and simulate only HID.
jest.unmock('@magickbase/hw-app-ckb')
jest.mock('@ledgerhq/hw-transport-node-hid', () => ({ open: jest.fn() }))

import HID from '@ledgerhq/hw-transport-node-hid'
import { ledgerNanoS } from '@wallet/tests/mock/hardware'
import HardwareService from '@wallet/src/services/hardware'
import WalletsController from '@wallet/src/controllers/wallets'

// Public test vector from Neuron's tests/services/hardware/ledger.test.ts.
const publicKey =
  '04d061e9c5891f579fd548cfd22ff29f5c642714cc7e7a9215f0071ef5a5723f691757b28e31be71f09f24673eed52348e58d53bcfd26f4d96ec6bf1489eab429d'

export async function importLedger() {
  const close = jest.fn()
  const send = jest.fn(async (cla: number, ins: number, p1: number, p2: number, data?: Buffer) => {
    if (close.mock.calls.length) throw new Error('Ledger disconnected')
    if (cla !== 0x80 || p1 !== 0 || p2 !== 0) throw new Error('Unexpected HID request')
    if (ins === 0) return Buffer.from('0004009000', 'hex') // version 0.4.0
    if (ins === 9) return Buffer.from('74657374009000', 'hex') // build ID
    if (ins === 4) {
      expect(data?.toString('hex')).toBe('038000002c8000013580000000') // m/44'/309'/0'
      return Buffer.from('41' + publicKey + '20' + '11'.repeat(32) + '9000', 'hex')
    }
    throw new Error('Unexpected Ledger instruction ' + ins)
  })
  const open = HID.open as jest.Mock
  open.mockResolvedValueOnce({ decorateAppAPIMethods() {}, send, close })

  const device = await HardwareService.getInstance().initHardware(ledgerNanoS)
  await device.connect()
  const key = await device.getExtendedPublicKey()
  const wallets = new WalletsController()
  const { result: wallet } = await wallets.importHardwareWallet({ ...key, walletName: 'Ledger' })
  if (!wallet) throw new Error('Ledger import failed')
  // Wait for the same serial queue as the controller's asynchronous address generation.
  await wallet.checkAndGenerateAddresses()
  expect(wallet.isHardware()).toBe(true)
  expect(wallets.getCurrent().result?.id).toBe(wallet.id)
  expect((await wallet.getAllAddresses())[0].address).toMatch(/^ckb1/)
  return { device, open, close, send, wallet }
}
