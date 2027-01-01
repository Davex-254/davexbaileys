# davexbaileys 2.7.7 — official base + Davex features

Base: official `@whiskeysockets/baileys` 7.3.1 (lib + WAProto), exact official
send/receive/decrypt/crypto/session. Davex code is additive layers only:
`lib/Socket/{username,aigroups,interop,socketAdditions,davex-methods}.js`
wrapping the official socket, plus fork-only modules.

## Ported
- WABuilder Button/ButtonV2/Carousel/AIRich/Toolkit + aliases Rich/RichMessage/RichMsg/RichAI/Buttons/Btns/ButtonsV2/BtnsV2/NewButtons; sendInteractive, richMenu, sendHtml/sendRichHtml, linkedText/sendLinkedText, markdown tables, rich response
- Quiz/timed poll: sendQuiz/sendQuizPoll/sendTimedPoll, sendPollVote, channel poll vote
- Newsletter: schedule/fetch/cancel/reschedule channel posts, directory list/search, messages fetch/live updates, channel status, auto-follow (autoFollowNewsletter/followNewsletter, DEFAULT_NEWSLETTER_JID)
- Group status send/delete, ExtendedMessageHandler, group history sharing mode (groupMemberShareHistoryMode), AI groups (aiGroupCreate/aiGroupMetadata), Meta AI add/remove/isMetaAIInGroup, sendMetaAI
- Sticker pack send, sticker reaction/react, takepack helpers in stickerPack module
- Username/LID: checkUsername(+Multi), set/delete/getMyUsername, findUserByUsername, fetchContactUsernames, recommendations, PIN, getPN/LID helpers
- Bizprofile: getBusinessProfile (official), updateBusinessProfile/updateBussinesProfile, business GraphQL catalog/collections/products
- Pairing helper + extractPairingCode, view-once recovery (handle/download/recover/getViewOnceMedia), article card (sendArticleCard)
- App-state: requestAppStateSyncKey, requestAppStateBootstrap, resyncAppState (official), app-state-keys, sync-key-auto-resolve
- Chat themes/wallpapers: CHAT_THEMES, setChatTheme(+Color)/clearChatTheme, setChatWallpaper, group/direct wallpaper + color scheme, fetchWallpapers (returns configured catalogue; fork had no catalogue protocol)
- Payments: request/send/decline/cancel payment, payment invite, getOrderDetails; Reporting: reportSpam/Target/Contact/Group/Status/Newsletter/ChannelStatus/Event/reportAndBlock, SPAM_FLOWS
- Interop integrators, presence/text-status fetch, privacy/status distribution, chat archive/clear/delete/pin/mute/markRead, call accept/reject/terminate, peer messages, status mention, pin/unpin/delete message
- Status reactions (emoji/text): pre-rebuild sender-key broadcast to status@broadcast + statusJidList (v2.7.4; official pairwise fanout never attached live)
- SQLite auth: official useSqliteAuthState + useSQLiteAuthState alias (bot keeps its own SQLite layer)

## Already official / bot-layer (not re-ported)
Interactive core, group history fetch, fetchMessageHistory, createCallLink,
newsletter follow/messages core, antiviewonce (bot-layer on received media),
decryptMessageNode, ALL_WA_PATCH_NAMES, USyncQuery/USyncUser.

## Deliberately omitted (ship the bug back)
Placeholder-resend, own-group stub handling, fork decrypt/sender-key/retry
deviations, fork crypto/session/send/receive, fork LID/media/presence handling.

- v2.7.5: own-LID heal in group relay (normal LID groups waiting-for-message; Business PN unaffected), sender-key-memory reset on heal
- v2.7.6: success node never wipes own LID; own LID resolved/persisted on connect, session migrated PN->LID; retry getMessage alternate identity
- v2.7.7: DM PN->LID conversion when mapping known (groups showed, DMs waiting); assertSessions keeps unmapped PN devices; validateSession/getSessionInfo read LID-resolved session row
