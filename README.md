<p align="center">
  <img src="poster.webp" alt="davexbaileys - Dave Tech WhatsApp Web API" width="100%" />
</p>

<div align="center">
  <a href="https://www.npmjs.com/package/davexbaileys"><img src="https://img.shields.io/npm/v/davexbaileys?style=for-the-badge&label=npm%20latest&color=7c3aed" alt="npm latest" /></a>
  <a href="https://www.npmjs.com/package/davexbaileys"><img src="https://img.shields.io/npm/dm/davexbaileys?style=for-the-badge&label=downloads&color=2dd4bf" alt="npm downloads" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-fb7185?style=for-the-badge" alt="MIT license" /></a>
  <a href="https://github.com/Davex-254/davexbaileys"><img src="https://img.shields.io/badge/GitHub-Davex--254-111c3a?style=for-the-badge&logo=github" alt="GitHub" /></a>
</div>

**davexbaileys** is a Dave Tech-maintained TypeScript library for interacting with the WhatsApp Web API. It exposes the standard Baileys socket surface together with the additional methods implemented in this repository.

> This README documents the current source tree. Method names and examples below are taken from `src/` and the public re-exports in `src/index.ts`.

## Installation

```bash
npm install davexbaileys
```

To install the current published version explicitly:

```bash
npm install davexbaileys@2.5.26
```

The repository package version is currently being prepared as `2.5.27`.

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

By default, the socket attempts to follow the configured channel `120363426943699042@newsletter` after the connection reaches `open`. Override it with `autoFollowNewsletterJid: 'CHANNEL_ID@newsletter'`, or disable automatic following with `autoFollowNewsletterJid: false`. A failed follow request is logged without breaking the connection.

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
  '120363331321673219@newsletter',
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
await sock.newsletterFollow('120363331321673219@newsletter')
await sock.newsletterUnfollow('120363331321673219@newsletter')
await sock.newsletterMute('120363331321673219@newsletter')
await sock.newsletterUnmute('120363331321673219@newsletter')

const metadata = await sock.newsletterMetadata(
  'jid',
  '120363331321673219@newsletter',
)

await sock.sendChannelStatus(
  '120363331321673219@newsletter',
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

## License

MIT License. See [LICENSE](LICENSE) for the project license and copyright notice.

The project acknowledges the open-source [Baileys project by WhiskeySockets](https://github.com/WhiskeySockets/Baileys). davexbaileys is maintained independently by Dave Tech and is not affiliated with WhatsApp LLC.
