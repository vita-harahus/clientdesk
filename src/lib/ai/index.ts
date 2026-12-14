import { api } from '../api'
import { demoAi } from './demo'
import { createRemoteAi } from './remote'
import type { AiApi } from './types'

const withClient = api as typeof api & { client?: Parameters<typeof createRemoteAi>[0] }

export const ai: AiApi = withClient.client ? createRemoteAi(withClient.client) : demoAi
export * from './types'
