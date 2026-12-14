import type { createSession } from './session'

type Session = Awaited<ReturnType<typeof createSession>>

// A network change alone cannot reset the runner's chosen port or Neuron's singletons.
// Reload them with fresh settings for each run, including each half of a comparison.
export async function withLightClient(run: (session: Session) => Promise<void>) {
  jest.resetModules()
  const { removeProfile } = await import('./sandbox')
  try {
    const { createSession } = await import('./session')
    const session = await createSession()
    try {
      await run(session)
    } finally {
      await session.close()
    }
  } finally {
    jest.restoreAllMocks()
    removeProfile()
  }
}
