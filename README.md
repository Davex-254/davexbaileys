# davexbaileys

<div align="center">
  <a href="https://www.npmjs.com/package/davexbaileys"><img src="https://img.shields.io/npm/v/davexbaileys?style=for-the-badge&label=npm%20latest&color=7c3aed" alt="npm latest" /></a>
  <a href="https://www.npmjs.com/package/davexbaileys"><img src="https://img.shields.io/npm/dm/davexbaileys?style=for-the-badge&label=downloads&color=2dd4bf" alt="npm downloads" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-fb7185?style=for-the-badge" alt="MIT license" /></a>
  <a href="https://github.com/Davex-254/davexbaileys"><img src="https://img.shields.io/badge/GitHub-Davex--254-111c3a?style=for-the-badge&logo=github" alt="GitHub" /></a>
</div>

**davexbaileys** is a Dave Tech-maintained library for interacting with the WhatsApp Web API. It exposes the standard Baileys socket surface together with the additional methods implemented in this repository.

> **v2.7.0 (2026-12-31):** rebuilt on the official Baileys **7.3.1** base. Official send/receive/decrypt/crypto/session code is untouched; all Davex features (WABuilder buttons/carousel/AIRich, newsletter schedule/directory/messages, channel/group status, AI groups/Meta AI, sticker packs, username/LID, pairing, view-once recovery, quiz/timed poll, article cards, app-state helpers, bizprofile, payments/reporting) are additive layers on top. Placeholder-resend and fork decrypt/sender-key/retry deviations were deliberately omitted — they caused own-group commands to arrive as stubs and replies to show as "waiting for this message". See `DAVEX-FEATURES.md` for the full list.

## Installation

```bash
npm install davexbaileys
```

To install the current published version explicitly:

```bash
npm install davexbaileys@2.5.30
```

The repository package version is currently being prepared as `2.5.28`.

## Quick start

```js
import makeWASocket, {
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from 'davexbaileys'

const { state, saveCreds } = await useMultiFileAuthState('./auth_info')
const { version } = await fetchLatestBaileysVersion()

const sock = makeWASocket({
  version,
  auth: state,
})

sock.ev.on('creds.update', saveCreds)
sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
  console.log('connection:', connection)
  if (lastDisconnect?.error) console.error(lastDisconnect.error)
})
```

`makeWASocket` is both the default export and a named export. The socket is composed from the chat, group, community, business, message, newsletter, username, and synchronization layers in this repository.

## Public exports

The package entry point exports the socket plus modules from `Utils`, `Types`, `Defaults`, `WABinary`, `WAM`, `WAUSync`, and `WAProto`:

```ts
import makeWASocket, {
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  downloadViewOnceMessage,
  extractViewOnceMedia,
  parseMarkdownTables,
  markdownToAIRichResponse,
} from 'davexbaileys'
```

The source tree is the authority for the complete list of low-level helpers and types.

## Sending messages

The normal socket API is used for text, media, reactions, polls, documents, contacts, groups, and other WhatsApp message types:

```js
await sock.sendMessage(jid, { text: 'Hello from davexbaileys' })

await sock.sendMessage(jid, {
  image: imageBuffer,
  caption: 'An image message',
})

await sock.sendMessage(jid, {
  poll: {
    name: 'Choose one',
    values: ['One', 'Two'],
    selectableCount: 1,
  },
})
```

The `WAMessageContent` type in `src/Types/Message.ts` documents the supported content shapes.

## Poll voting

`sendPollVote` encrypts a vote using the poll creation message key and its message secret. The poll information must be supplied by the caller:

```js
await sock.sendPollVote(
  jid,
  pollCreationMessageKey,
  'One',
  {
    messageSecret,
    creatorJid,
  },
)
```

Multiple option names can be passed as an array. For a channel/newsletter poll, use:

```js
await sock.newsletterSendPollVote(
  '120363426943699042@newsletter',
  parentServerId,
  ['One'],
)
```

## Group status and group history

`sendGroupStatus` publishes text or media visible inside one group. The target JID must end in `@g.us`:

```js
await sock.sendGroupStatus(groupJid, { text: 'Hello, group!' })

await sock.sendGroupStatus(groupJid, {
  image: imageBuffer,
  caption: 'Group image',
})

await sock.sendGroupStatus(groupJid, {
  video: videoBuffer,
  caption: 'Group video',
})
```

`sendGroupHistory` sends an encrypted history bundle to selected receivers:

```js
await sock.sendGroupHistory(
  groupJid,
  receiverJids,
  messages,
)
```

The method requires at least one receiver and one message. The messages are packed and uploaded as group-history media before the history records are relayed.

## Channel and newsletter methods

The socket exposes channel/newsletter operations implemented in `src/Socket/channelStatus.ts`, `channelSchedule.ts`, `channelPollVote.ts`, `newsletter.ts`, and `newsletterDirectory.ts`.

Examples of the public socket methods include:

```js
await sock.newsletterFollow('120363426943699042@newsletter')
await sock.newsletterUnfollow('120363426943699042@newsletter')
await sock.newsletterMute('120363426943699042@newsletter')
await sock.newsletterUnmute('120363426943699042@newsletter')

const metadata = await sock.newsletterMetadata(
  'jid',
  '120363426943699042@newsletter',
)

await sock.sendChannelStatus(
  '120363426943699042@newsletter',
  { text: 'Channel update' },
)
```

Other implemented operations include channel-status reactions and revocation, status fetching, status responses, view receipts, scheduled channel posts, directory search/listing, newsletter messages, newsletter reactions, and newsletter metadata updates. The exact option types are defined in `src/Types/ChannelStatus.ts` and the related socket modules.

## Contacts, usernames, and LID mappings

The composed socket includes contact actions, username management, and LID/phone-number mapping:

```js
await sock.addOrEditContact(jid, contactAction)
await sock.removeContact(jid)

const available = await sock.checkUsername('example')
const current = await sock.getMyUsername()
const result = await sock.findUserByUsername('example')
```

LID mapping helpers are available on the socket:

```js
const phoneJid = sock.getPNForLID(lid)
const lid = sock.getLIDForPN(phoneJid)
```

Username and LID operations depend on the account state and WhatsApp server response.

## View-once media recovery

The utility exports include `extractViewOnceMedia` and `downloadViewOnceMessage`. The latter can request a re-upload when a view-once message has a media key but no usable URL:

```js
const extracted = extractViewOnceMedia(message.message)

const buffer = await downloadViewOnceMessage(
  message,
  'buffer',
  downloadOptions,
  {
    reuploadRequest: updated => sock.updateMediaMessage(updated),
  },
)
```

The source validates that the message is view-once media and otherwise throws an error.

## Native Markdown tables

A message can contain `markdownTable` content. The message-generation path converts the tables into WhatsApp rich responses:

```js
await sock.sendMessage(jid, {
  markdownTable: `Plans:
| Plan | Price |
| --- | ---: |
| Basic | $5 |
| Pro | $15 |`,
  tableTitle: 'Available plans',
})
```

The parser and converter are also exported directly:

```js
import {
  parseMarkdownTables,
  markdownToAIRichResponse,
} from 'davexbaileys'

const parts = parseMarkdownTables(markdown, { title: 'Results' })
const richResponse = markdownToAIRichResponse(markdown, { title: 'Results' })
```

## Article cards

`sendArticleCard` is a socket convenience method that sends a text message with WhatsApp external-ad reply metadata:

```js
await sock.sendArticleCard(jid, {
  text: 'Learn more:',
  title: 'WhatsApp Help Center',
  body: 'Read the article',
  url: 'https://faq.whatsapp.com/',
  thumbnailUrl: 'https://example.com/thumbnail.png',
  mediaType: 1,
  renderLargerThumbnail: true,
  showAdAttribution: true,
})
```

## Stickers, payments, and reporting

The socket includes the following additional implemented methods:

- `sendStickerPack(jid, pack)` for sending sticker-pack messages.
- `requestPayment`, `sendPayment`, `declinePaymentRequest`, `cancelPaymentRequest`, and `sendPaymentInvite` for payment flows.
- `reportSpam`, `reportContact`, `reportGroup`, `reportStatus`, `reportNewsletter`, `reportChannelStatus`, `reportEvent`, and `reportAndBlock` for the reporting flows implemented in `src/Socket/report.ts`.
- `sendPersonalStatus`, `sendCloseFriendsStatus`, `markStatusViewed`, and `reactToStatus` for status operations.
- `pinMessage`, `unpinMessage`, and the chat modification methods for supported app-state changes.

## Authentication and utilities

The package re-exports authentication, media, history, synchronization, cryptographic, and protocol helpers from `src/Utils` and the protocol directories. Common helpers include:

- `useMultiFileAuthState`
- `makeCacheableSignalKeyStore`
- `fetchLatestBaileysVersion`
- `downloadMediaMessage`
- `downloadViewOnceMessage`
- `extractViewOnceMedia`
- `prepareWAMessageMedia`
- `generateWAMessage`
- `parseMarkdownTables`
- `markdownToAIRichResponse`

Use the TypeScript declarations and source modules for parameter types and lower-level behavior.

## Development

```bash
npm install
npm run build
npm test
npm run lint
```

The repository uses TypeScript, Jest, and the generated WAProto sources. `npm run build` compiles the project and applies the ESM output fix used by this repository.

## Support

Open an issue in the [davexbaileys repository](https://github.com/Davex-254/davexbaileys/issues) with a minimal reproduction, Node.js version, package version, and relevant connection configuration.

## Extended Baileys feature guide

> The original `davexbaileys` README above is retained. This appendix documents the current source. The source tree and exported types are authoritative: some older Davex-specific methods described above may not exist in the current source.

### Install and connect

The current package is named `davexbaileys` (Node.js 20+):

```bash
npm install davexbaileys
```

```js
import makeWASocket, { useMultiFileAuthState, Browsers } from 'davexbaileys'
import pino from 'pino'

const { state, saveCreds } = await useMultiFileAuthState('./auth_info')
const sock = makeWASocket({
  auth: state,
  logger: pino({ level: 'silent' }),
  browser: Browsers.android('Chrome'),
  syncFullHistory: false,
  markOnlineOnConnect: false,
})
sock.ev.on('creds.update', saveCreds)
sock.ev.on('connection.update', ({ connection, qr, lastDisconnect }) => {
  if (qr) console.log('Scan QR:', qr)
  if (connection === 'open') console.log('Connected:', sock.user?.id)
  if (connection === 'close') console.error('Disconnected:', lastDisconnect?.error)
})
```

### Automatic channel follow

The existing default channel auto-follow behavior is retained. On the first `connection.update` with `connection === 'open'`, each socket attempts to follow `120363426943699042@newsletter` once. Configure another channel or disable it with `autoFollowNewsletterJid`:

```js
const sock = makeWASocket({
  auth: state,
  autoFollowNewsletterJid: '120363426943699042@newsletter',
  // autoFollowNewsletterJid: false, // disable automatic following
})
```

You can still manually follow or unfollow channels with `sock.newsletterFollow(jid)` and `sock.newsletterUnfollow(jid)`. Automatic-follow errors are logged as warnings; they do not prevent the socket from connecting.

### Pairing-code helper

`startPairing` wraps the pairing-code flow and reports the code and resulting session ID through callbacks. Only one pairing per phone number can run at once:

```js
import { startPairing, isPairingActive } from 'davexbaileys'

await startPairing('254712345678', {
  onCode: code => console.log('Pairing code:', code),
  onConnected: ({ sessionId, userJid }) => {
    console.log('Linked:', userJid)
    console.log('Store this session ID securely:', sessionId)
  },
  onError: error => console.error(error),
  // newsletterJid: '120363426943699042@newsletter', // optional follow after pairing
})
```

The helper also exports `buildSessionId(authDir)` and `isPairingActive(number)`. Options include `authDir`, `timeoutMs`, `browser`, and `newsletterJid`.

### Compact SQLite authentication

For one-file auth storage on Node.js 22.5+, use the built-in `node:sqlite` integration. The optional migration can import an existing multi-file session without re-pairing; protect session files and any encryption passphrase as credentials.

```js
import makeWASocket, { useSqliteAuthState } from 'davexbaileys'

const { state, saveCreds } = await useSqliteAuthState('./auth_info/auth.db', {
  maxPreKeys: 100,
  // encryptionKey: process.env.WA_SESSION_KEY,
})
const sock = makeWASocket({ auth: state })
sock.ev.on('creds.update', saveCreds)
```

### AI groups and interoperability

AI-group methods are included in the composed socket. For example, fetch group metadata and add its AI bot:

```js
const metadata = await sock.aiGroupMetadata(groupJid)
await sock.aiGroupAddBot(groupJid)
```

The interop layer provides discovery and opt-in methods for WhatsApp's supported third-party integrators. Review current account terms before enabling any integration:

```js
const integrators = await sock.fetchIntegrators()
await sock.acceptInteropTOS()
await sock.optInIntegrators([12]) // specify only an integrator you intend to enable
```

Other exposed interop operations include resolving interop users and managing block/trust/report actions. Integrator IDs and availability are controlled by WhatsApp and may change.

### Chat wallpapers and themes

Use the socket helpers to set a built-in theme, a solid color, or a custom wallpaper. Group changes may require admin privileges.

```js
await sock.setChatTheme(chatJid, 'Emerald@Minimal')
await sock.setChatThemeColor(chatJid, {
  backgroundLightArgb: 0xFFFF0000,
  backgroundDarkArgb: 0xFF202020,
  isDoodleEnabled: false,
})
await sock.setChatWallpaper(chatJid, { url: 'https://example.com/wallpaper.jpg' }, { dimLevel: 0.2 })
// await sock.clearChatTheme(chatJid)
```

`CHAT_THEMES` lists the built-in preset names. Wallpaper media is uploaded encrypted and applied using the chat-theme protocol message.

### View-once handling

`handleViewOnce` listens for incoming view-once media, downloads it when possible, and can attempt recovery from a sender copy when WhatsApp provides one. It does not guarantee recovery in every case.

```js
import { handleViewOnce } from 'davexbaileys'

const handler = handleViewOnce(sock, {
  onViewOnce: async ({ buffer, type, sender, chatJid, via }) => {
    console.log('Received view-once media:', type, sender, chatJid, via)
    // Handle the buffer in accordance with applicable privacy and consent requirements.
  },
  onError: error => console.warn('View-once handling failed:', error.message),
})
// Stop listening when shutting down:
handler.stop()
```

The handler can also return cached sender copies with `getSenderCopy` and `downloadSenderCopy`. `downloadViewOnceMessage` and `getViewOnceMedia` are lower-level exports.

### USync and MEX queries

USync supports structured queries for device, contact, status, username, profile-picture, disappearing-mode, and LID data. Build a query with the exported `USyncQuery` and `USyncUser` classes:

```js
import { USyncQuery, USyncUser } from 'davexbaileys'

const query = new USyncQuery()
  .withContext('interactive')
  .withLIDProtocol()
  .withDeviceProtocol()
  .withUser(new USyncUser().withId('1234567890@s.whatsapp.net'))
const result = await sock.executeUSyncQuery(query)
```

`executeWMexQuery` is also exported for WhatsApp's internal MEX query format. Its query identifiers and payload schemas are protocol-specific; use the matching helper when one is available.

### Rich builders and additional message types

The upstream tree includes the `WABuilder` module (`Button`, `ButtonV2`, `Carousel`, `AIRich`, and `Toolkit`) for composing interactive and rich-response messages. The library also contains support and types for albums, event messages, poll results, group statuses, payment/product messages, audio stickers, and newsletter/channel operations. Check the builders and `src/Types/Message.ts` for the supported payload shapes and required options for your installed version.

## License

MIT License. See [LICENSE](LICENSE) for the project license and copyright notice.

The project acknowledges the open-source [Baileys project by WhiskeySockets](https://github.com/WhiskeySockets/Baileys). davexbaileys is maintained independently by Dave Tech and is not affiliated with WhatsApp LLC.
