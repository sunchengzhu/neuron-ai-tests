import { withLightClient } from './scenario'

const paymentHash = '0x' + 'ab'.repeat(32)

// 只在轻客户端的内存库中写入一笔已确认、未花费的 Ledger 收款。
async function saveLedgerPayment(blake160: string) {
  const { getConnection } = await import('@wallet/src/database/chain/connection')
  const { default: Transaction } = await import('@wallet/src/database/chain/entities/transaction')
  const { default: Output } = await import('@wallet/src/database/chain/entities/output')
  const { TransactionStatus } = await import('@wallet/src/models/chain/transaction')
  const { OutputStatus } = await import('@wallet/src/models/chain/output')
  const { default: SystemScriptInfo } = await import('@wallet/src/models/system-script-info')

  const db = getConnection('light')
  expect(db.options.database).toBe(':memory:')
  const lock = SystemScriptInfo.generateSecpScript(blake160)
  const transaction = await db.manager.save(
    db.manager.create(Transaction, {
      hash: paymentHash,
      blockNumber: '1',
      blockHash: '0x' + 'dd'.repeat(32),
      version: '0x0',
      witnesses: [],
      status: TransactionStatus.Success,
      confirmed: true,
    })
  )
  await db.manager.save(
    db.manager.create(Output, {
      transaction,
      outPointTxHash: paymentHash,
      outPointIndex: '0',
      capacity: '12300000000',
      hasData: false,
      status: OutputStatus.Live,
      lockArgs: lock.args,
      lockCodeHash: lock.codeHash,
      lockHashType: lock.hashType,
      lockHash: lock.computeHash(),
    })
  )
}

// TEST-MAP: NET-LC-11
test.each([
  { condition: '节点在线', denyWrite: false, connected: true },
  { condition: '配置写入失败', denyWrite: true, connected: false },
])(
  '$condition 时断开 Ledger，切换钱包只显示当前钱包的余额与交易',
  async ({ denyWrite, connected }) => {
    await withLightClient(async s => {
      // 1. 先创建观察钱包，再导入 Ledger，只给 Ledger 预置一笔 123 CKB 收款。
      await s.walletDB()
      const { hd } = await import('@ckb-lumos/lumos')
      const { default: WalletsService } = await import('@wallet/src/services/wallets')
      const { default: WalletsController } = await import('@wallet/src/controllers/wallets')
      const { default: TransactionsController } = await import('@wallet/src/controllers/transactions')
      const { getLatestConnectionStatus } = await import('@wallet/src/models/subjects/node')
      const { ResponseCode } = await import('@wallet/src/utils/const')
      const wallets = new WalletsController()
      const history = new TransactionsController()
      const first = WalletsService.getInstance().create({
        name: 'Watch only',
        id: '',
        extendedKey: '0x0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798' + '22'.repeat(32),
        keystore: hd.Keystore.createEmpty(),
      })
      await first.checkAndGenerateAddresses(true, 4, 4)
      expect(wallets.getCurrent().result).toMatchObject({ id: first.id, isWatchOnly: true })
      const { device, open, close, send, wallet: ledger } = await s.importLedger()
      await saveLedgerPayment((await ledger.getAllAddresses())[0].blake160)

      // 2. 按主进程实际返回的当前钱包 ID 查询，断开前确认 Ledger 的余额、笔数和哈希。
      async function readCurrentWallet(expectedID: string) {
        const current = wallets.getCurrent()
        expect(current.status).toBe(ResponseCode.Success)
        expect(current.result).toMatchObject({ id: expectedID })
        const walletID = current.result!.id
        const addresses = await wallets.getAllAddresses(walletID)
        expect(addresses.status).toBe(ResponseCode.Success)
        expect(addresses.result.length).toBeGreaterThan(0)
        const page = await history.getAll({ walletID, pageNo: 1, pageSize: 15, keywords: '' })
        expect(page.status).toBe(ResponseCode.Success)
        return {
          shannon: addresses.result.reduce((sum, address) => sum + BigInt(address.balance), BigInt(0)).toString(),
          count: page.result!.totalCount,
          hashes: page.result!.items.map(tx => tx.hash),
        }
      }
      const empty = { shannon: '0', count: 0, hashes: [] }
      const paid = { shannon: '12300000000', count: 1, hashes: [paymentHash] }
      expect(await readCurrentWallet(ledger.id)).toEqual(paid)
      expect(device.isConnected).toBe(true)
      await expect(device.getAppVersion()).resolves.toBe('0.4.0')
      const commands = send.mock.calls.length

      // 3. 确认节点已在线，或配置写入被拒且没有启动进程。
      s.rpc.denyWrite = denyWrite
      await s.start(25_000)
      expect(s.latest.status).toBe(connected ? 'online' : 'offline')
      if (denyWrite) expect(s.rpc.deniedWrites).toHaveBeenCalled()
      expect(s.rpc.launch).toHaveBeenCalledTimes(connected ? 1 : 0)

      // 4. 先选回观察钱包再断开设备，依次核对观察钱包、Ledger、观察钱包的本地数据。
      const sequence = [
        { id: first.id, expected: empty, through: 36_000 },
        { id: ledger.id, expected: paid, through: 47_000 },
        { id: first.id, expected: empty, through: 65_500 },
      ]
      for (const [step, { id, expected, through }] of sequence.entries()) {
        expect(await getLatestConnectionStatus()).toMatchObject({ connected })
        expect((await wallets.activate(id)).status).toBe(ResponseCode.Success)
        if (step === 0) {
          await device.disconnect()
          expect(close).toHaveBeenCalledTimes(1)
        }
        expect(await readCurrentWallet(id)).toEqual(expected)

        // 5. 每次切换后都等到新的连接事件，确认没有重新打开设备或发送指令。
        const previous = s.samples.length
        await s.advanceTo(through)
        const fresh = s.samples.slice(previous)
        expect(fresh.length).toBeGreaterThan(0)
        for (const { event } of fresh) expect(event.connected).toBe(connected)
        expect(device.isConnected).toBe(false)
        expect(open).toHaveBeenCalledTimes(1)
        expect(send).toHaveBeenCalledTimes(commands)
      }
    })
  },
  30_000
)
