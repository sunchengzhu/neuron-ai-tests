import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Status from '@ui/components/SyncStatus'
import { ConnectionStatus, SyncStatus } from '@ui/utils/enums'

// Keep the status component and French translations, omit unrelated Vite and IPC dependencies.
jest.mock('utils', () => require('@ui/utils/enums'), { virtual: true })
jest.mock('react-i18next', () => ({
  useTranslation: () => [
    (key: string) => key.split('.').reduce((node, k) => node[k], require('@ui/locales/fr.json').translation),
  ],
}))
jest.mock('widgets/Icons/icon', () => ({ Question: () => null }), { virtual: true })
jest.mock('widgets/Icons/UnexpandStatus.svg?react', () => ({}), { virtual: true })
jest.mock('widgets/Icons/StartBlock.svg?react', () => ({}), { virtual: true })
jest.mock('widgets/Tooltip', () => () => null, { virtual: true })
jest.mock('services/remote', () => ({}), { virtual: true })
jest.mock('@ui/components/SyncStatus/syncStatus.module.scss', () => ({}))

export function renderStatus(connectionStatus: ConnectionStatus) {
  return renderToStaticMarkup(
    React.createElement(Status, {
      connectionStatus,
      syncStatus: SyncStatus.SyncNotStart,
      syncPercents: '0',
      syncBlockNumbers: '0',
      isLightClient: true,
      isMigrate: false,
      isLookingValidTarget: false,
      onOpenValidTarget: jest.fn(),
      onOpenSetStartBlock: jest.fn(),
    })
  )
}
