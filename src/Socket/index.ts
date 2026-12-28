import { DEFAULT_CONNECTION_CONFIG } from '../Defaults'
import type { UserFacingSocketConfig } from '../Types'
import { makeSocketAdditionsSocket } from './socketAdditions'

const makeWASocket = (config: UserFacingSocketConfig) => {
        const newConfig = {
                ...DEFAULT_CONNECTION_CONFIG,
                ...config
        }

        return makeSocketAdditionsSocket(newConfig)
}

export default makeWASocket
