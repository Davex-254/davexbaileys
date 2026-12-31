import { DEFAULT_CONNECTION_CONFIG } from '../Defaults/index.js';
import { makeCommunitiesSocket } from './communities.js';
import { makeUsernameSocket } from './username.js';
import { makeAIGroupsSocket } from './aigroups.js';
import { makeInteropSocket } from './interop.js';
import { makeSocketAdditionsSocket } from './socketAdditions.js';
import { applyDavexMethods } from './davex-methods.js';
// Official Baileys 7.3.1 core socket, Davex feature layers added on top only.
// Official send/receive/decrypt/crypto/session code is untouched.
const makeWASocket = (config) => {
    const newConfig = {
        ...DEFAULT_CONNECTION_CONFIG,
        ...config
    };
    let sock = makeCommunitiesSocket(newConfig);
    sock = makeUsernameSocket(newConfig, sock);
    sock = makeAIGroupsSocket(newConfig, sock);
    sock = makeInteropSocket(newConfig, sock);
    sock = makeSocketAdditionsSocket(newConfig, sock);
    sock = { ...sock, ...applyDavexMethods(sock, newConfig) };
    const { creds } = sock.authState;
    return Object.defineProperties(sock, {
        user: {
            get: () => creds.me,
            enumerable: true,
            configurable: true
        },
        status: {
            get: sock.getStatus,
            enumerable: true,
            configurable: true
        }
    });
};
export default makeWASocket;
