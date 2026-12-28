import { DEFAULT_CONNECTION_CONFIG } from '../Defaults/index.js';
import { makeSocketAdditionsSocket } from './socketAdditions.js';
const makeWASocket = (config) => {
    const newConfig = {
        ...DEFAULT_CONNECTION_CONFIG,
        ...config
    };
    return makeSocketAdditionsSocket(newConfig);
};
export default makeWASocket;
//# sourceMappingURL=index.js.map