const db = require('../database/db');

// ── Constant emojis / URLs ─────────────────────────────────────────────────
// Discord attachment links are signed and expire (~24h), which 400s the whole
// message. Default to no banner; set LEVELUP_MEDIA_URL to a stable image host
// to put one back on the card.
const LEVELUP_MEDIA = (process.env.LEVELUP_MEDIA_URL || '').trim();
const LB_MEDIA = 'https://discord-webhook.com/uploads/d84ba120f2298aa78130058ea0dbb553.webp';

const SERVER_ICON = '<:server:1535837716074471474>';
const GLOBAL_ICON = '<:global:1535837693202792528>';
const WHITE_HEART = '<a:whiteheart:1524966934989373651>';
const DOTSHINE = '<a:dotshine:1536178556533604433>';
const GARROW = '<:garrow:1530759025753456681>';
const DIVIDER1 = '<:divider1:1536178165972607038>';
const DIVIDER2 = '<:divider2:1536178189762826240>';
const RSTARS = '<:rstars:1536181894469918830>';
const PETS = '<:pets:1526779649487536250>';
const GREEN_CHECK = '<:greencheck:1536179198333292564>';
const CHECKOUT = '<:checkout:1536178354384928868>';
const MSG_ICON = '<:image:1536192471271473162>';
const LR = '\u200E';

// Level-up announcements self-delete after this long.
const LEVEL_UP_TTL_MS = 5000;

// Drop the media gallery (components v2 type 12) — used when the banner URL is
// rejected. Returns null when there is nothing to strip.
function stripMedia(payload) {
  const components = Array.isArray(payload.components) ? payload.components : [];
  const kept = components.filter(c => c?.type !== 12);
  if (kept.length === components.length) return null;
  return { ...payload, components: kept };
}

let _mediaWarned = false;
function warnLevelUpMediaDropped(err) {
  if (_mediaWarned) return;
  _mediaWarned = true;
  console.log(`[levels] level-up banner dropped (code=${err?.code}): signed attachment URLs expire — set LEVELUP_MEDIA_URL to a stable image URL.`);
}

// Leveling is opt-in; say so once per guild instead of failing silently.
const _disabledWarned = new Map();
function warnLevelingDisabled(guildId) {
  const last = _disabledWarned.get(guildId) || 0;
  if (Date.now() - last < 300000) return;
  _disabledWarned.set(guildId, Date.now());
  console.log(`[levels] XP not granted in guild ${guildId}: leveling is disabled (/level config enabled:true)`);
}

const GREEN_DIGITS = [
  '<:green0:1524906976478363758>',
  '<:green1:1524906731585405018>',
  '<:green2:1524906761537196062>',
  '<:green3:1524906797146701844>',
  '<:green4:1524906816339841257>',
  '<:green5:1524906843665731594>',
  '<:green6:1524906869095927879>',
  '<:green7:1524906899198447677>',
  '<:green8:1524906923491590216>',
  '<:green9:1524928117830058084>',
];

const LB_MEDALS = [
  '<a:1st:1536189168445693982>',
  '<a:2nd:1536189211055620166>',
  '<a:3rd:1536189266810507275>',
  '<:p4:1536189574836125696>',
  '<:p5:1536189621967257744>',
  '<:p6:1536189669547446354>',
  '<:p7:1536189712975405067>',
  '<:p8:1536189784802725989>',
  '<:p9:1536189880248311909>',
  '<:p10:1536189927694278666>',
  '<:p11:1536189989442822156>',
  '<:p12:1536190046993125397>',
  '<:p13:1536190101313294476>',
  '<:p14:1536190147442245642>',
  '<:p15:1536190190232670319>',
  '<:p16:1536190233333338172>',
  '<:p17:1536190285112156280>',
  '<:p18:1536190329991209030>',
  '<:p19:1536190377604817037>',
  '<:p20:1536190425101107381>',
];

const LB_DIGITS = {
  '0': '<:green0:1524906976478363758>',
  '1': '<:p1:1536201291007660132>',
  '2': '<:p2:1536201351472611468>',
  '3': '<:p3:1536201394435006565>',
  '4': '<:p4:1536189574836125696>',
  '5': '<:p5:1536189621967257744>',
  '6': '<:p6:1536189669547446354>',
  '7': '<:p7:1536189712975405067>',
  '8': '<:p8:1536189784802725989>',
  '9': '<:p9:1536189880248311909>',
};

const NAV_LEFT = { id: '1536194577646616616', name: 'left', animated: false };
const NAV_MID = { id: '1509293351365640263', name: 'invisible', animated: false };
const NAV_RIGHT = { id: '1536194606444576870', name: 'right', animated: false };

const PER_PAGE = 10;
const MAX_PAGES = 10;

// ── Small helpers ──────────────────────────────────────────────────────────
function fmt(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function greenLevel(level) {
  return String(level).split('').map(d => GREEN_DIGITS[Number(d)] || d).join('');
}

function rankEmoji(rank) {
  if (rank <= 20) return LB_MEDALS[rank - 1] || '';
  return String(rank).split('').map(d => LB_DIGITS[d] || d).join('');
}

function enabledRewards(rewards) {
  return (Object.values(rewards || {}) || [])
    .filter(r => r && r.enabled !== false)
    .sort((a, b) => a.level - b.level);
}

// Returns perks text block (or null when there are no enabled perks).
function perksText(userLevel, rewards) {
  const list = enabledRewards(rewards);
  if (!list.length) return null;
  const lines = list.map(r => {
    const icon = userLevel >= r.level ? GREEN_CHECK : CHECKOUT;
    return `${LR}   ${icon}Level${greenLevel(r.level)}➛ ${r.perkMessage || ''}`.trimEnd();
  });
  return `${LR} ${LR} ${DOTSHINE}**Current Level Perks**\n${lines.join('\n')}`;
}

function divider(spacing, divider) {
  return { type: 14, spacing, divider };
}

// ── Rank card payload ──────────────────────────────────────────────────────
function buildRankPayload({ userId, level, xp, serverRank, globalRank, rewards }) {
  const needNext = db.xpForLevel(level);
  const perks = perksText(level, rewards) || `${RSTARS} There are __no level perks__ right now.`;

  return {
    flags: 32768,
    allowed_mentions: { parse: [] },
    components: [
      {
        type: 17,
        components: [
          { type: 10, content: `## ${WHITE_HEART} Rank Card` },
          divider(2, true),
          divider(1, false),
          {
            type: 10,
            content: `${SERVER_ICON} **Server Rank**: \`#${serverRank}\`\n${GLOBAL_ICON} **Global Rank**: \`#${globalRank}\``,
          },
          divider(1, false),
          {
            type: 10,
            content: `${LR} ${LR} ${DOTSHINE}**Current Level: ${level}**\n   ${DIVIDER1}You need __${fmt(needNext)} XP__ to reach __level ${level + 1}__.\n   ${DIVIDER2}Currently, you have: __${fmt(xp)} XP__!`,
          },
          divider(1, false),
          { type: 10, content: perks },
          divider(2, true),
          { type: 10, content: `-# <@${userId}>` },
        ],
      },
    ],
  };
}

// ── Level-up payload ───────────────────────────────────────────────────────
function buildLevelUpPayload({ userId, prevLevel, level, xp, serverRank, globalRank, rewards }) {
  const needNext = db.xpForLevel(level);
  const perks = perksText(level, rewards) ||
    `${RSTARS} There are __no level perks__ right now.\n\`/level setreward [level] [perk / roleGiven]\``;

  return {
    flags: 32768,
    allowed_mentions: { parse: [] },
    components: [
      ...(LEVELUP_MEDIA ? [{ type: 12, items: [{ media: { url: LEVELUP_MEDIA } }] }] : []),
      {
        type: 17,
        components: [
          { type: 10, content: `## ${WHITE_HEART} Level up~! [${level}]` },
          divider(2, true),
          divider(1, false),
          {
            type: 10,
            content: `${SERVER_ICON} **Server Rank**: \`#${serverRank}\`\n${GLOBAL_ICON} **Global Rank**: \`#${globalRank}\``,
          },
          divider(1, false),
          {
            type: 10,
            content: `${LR} ${LR} ${DOTSHINE}**Level ${prevLevel}** ${GARROW}**Level ${level}**\n   ${DIVIDER1}You need __${fmt(needNext)} XP__ to reach __level ${level + 1}__.\n   ${DIVIDER2}Currently, you have: __${fmt(xp)} XP__!`,
          },
          divider(1, false),
          { type: 10, content: perks },
          divider(2, true),
          { type: 10, content: `-# <@${userId}>` },
        ],
      },
    ],
  };
}

// ── Leaderboard payload ────────────────────────────────────────────────────
async function buildLeaderboardPayload({ guildId, requesterId, type = 'server', page = 1 }) {
  const list = type === 'global'
    ? await db.getGlobalLevelLeaderboard()
    : await db.getLevelLeaderboard(guildId);

  const totalPages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const curPage = Math.min(Math.max(page, 1), Math.min(totalPages, MAX_PAGES));

  const start = (curPage - 1) * PER_PAGE;
  const entries = list.slice(start, start + PER_PAGE);

  const lines = [];
  for (let i = 0; i < PER_PAGE; i++) {
    const rank = start + i + 1;
    const e = entries[i];
    if (e) {
      lines.push(`${rankEmoji(rank)} <@${e.userId}>${MSG_ICON}**${fmt(e.messages || 0)}** messages & level **${e.level || 0}**`);
    } else if (list.length > 0) {
      lines.push(`${rankEmoji(rank)} None${MSG_ICON}**N/A** messages & level **N/A**`);
    }
  }

  const isGlobal = type === 'global';

  const requesterRank = isGlobal
    ? await db.getGlobalLevelRank(requesterId)
    : await db.getLevelRank(guildId, requesterId);
  const icon = isGlobal ? GLOBAL_ICON : SERVER_ICON;
  const title = `## ${icon} ${isGlobal ? 'Global' : 'Server'} Leaderboard • ${curPage}`;

  const firstBtn = {
    type: 2,
    style: 2,
    label: '\u200E',
    custom_id: `level_lb:${type}:${curPage}:left:${requesterId}`,
    emoji: NAV_LEFT,
    disabled: curPage === 1,
  };
  const midBtn = {
    type: 2,
    style: 2,
    label: '',
    custom_id: `level_lb:${type}:${curPage}:mid:${requesterId}`,
    emoji: NAV_MID,
    disabled: true,
  };
  const rightBtn = {
    type: 2,
    style: 2,
    label: '',
    custom_id: `level_lb:${type}:${curPage}:right:${requesterId}`,
    emoji: NAV_RIGHT,
    disabled: curPage >= MAX_PAGES || curPage >= totalPages,
  };

  return {
    flags: 36864,
    allowed_mentions: {
      "parse": []
    },
    components: [
      { type: 12, items: [{ media: { url: LB_MEDIA } }] },
      {
        type: 17,
        components: [
          { type: 10, content: title },
          divider(2, true),
          { type: 10, content: `\n${lines.length ? lines.join('\n') : 'No level data yet.'}` },
          divider(2, true),
          { type: 10, content: `${PETS} Your rank: \`#${requesterRank || '—'}\`` },
        ],
      },
      { type: 1, components: [firstBtn, midBtn, rightBtn] },
    ],
  };
}

// ── Fetch + build rank card for a user ─────────────────────────────────────
async function rankPayloadFor({ guildId, userId }) {
  const [data, serverRank, globalRank, rewards] = await Promise.all([
    db.getLevelUser(guildId, userId),
    db.getLevelRank(guildId, userId),
    db.getGlobalLevelRank(userId),
    db.getLevelRewards(guildId),
  ]);
  return buildRankPayload({
    userId,
    level: data.level || 0,
    xp: data.xp || 0,
    serverRank,
    globalRank: globalRank || 0,
    rewards,
  });
}

// ── Simple confirmation payload (V2 container w/ single text) ──────────────
function confirmPayload(content) {
  return {
    flags: 32768,
    allowed_mentions: { parse: [] },
    components: [
      {
        type: 17,
        components: [{ type: 10, content }],
      },
    ],
  };
}

// ── XP / level-up processing ───────────────────────────────────────────────
async function processMessageXp(message, client) {
  const guildId = message.guild.id;
  const settings = await db.getLevelSettings(guildId);
  const xpPerMessage = Math.max(1, Number(settings.xpPerMessage) || 10);
  const userId = message.author.id;

  const data = await db.getLevelUser(guildId, userId);
  let { level = 0, xp = 0, messages = 0, lastXP = 0, synced = false } = data;

  // Count every message sent in this server (drives ,sync).
  messages += 1;

  const onCooldown = lastXP && Date.now() - lastXP < 2000;
  if (!settings.enabled || onCooldown) {
    if (!settings.enabled) warnLevelingDisabled(guildId);
    await db.setLevelUser(guildId, userId, { level, xp, messages, lastXP, synced });
    return;
  }

  xp += xpPerMessage;
  lastXP = Date.now();

  let newLevel = level;
  let leveledUp = false;
  while (xp >= db.xpForLevel(newLevel)) {
    xp -= db.xpForLevel(newLevel);
    newLevel += 1;
    leveledUp = true;
  }

  await db.setLevelUser(guildId, userId, { level: newLevel, xp, messages, lastXP, synced });
  if (!leveledUp) return;
  console.log(`[levels] level-up guild=${guildId} user=${userId} ${level}->${newLevel}`);

  await postLevelChange({
    client,
    guild: message.guild,
    userId,
    prevLevel: level,
    newLevel,
    xp,
    // Message-driven XP only: the announcement replies to the message that
    // earned the level. Command/manual paths (sync, /level) pass nothing.
    replyTo: message,
  });
}

// ── Grant any missing reward roles + send one level-up message ─────────────
async function postLevelChange({ client, guild, userId, prevLevel, newLevel, xp, replyTo = null }) {
  const guildId = guild.id;
  const settings = await db.getLevelSettings(guildId);
  const rewards = await db.getLevelRewards(guildId);

  // Backfill: give the member every reward role they should have up to the new
  // level that they don't already have (covers previously missed rewards).
  // Skip the member fetch entirely when the guild has no reward roles.
  const rewardRoles = Object.entries(rewards)
    .filter(([, r]) => r && r.enabled !== false && r.roleGiven)
    .map(([lvKey, r]) => ({ level: Number(lvKey), roleId: r.roleGiven }))
    .filter(r => Number.isFinite(r.level) && r.level <= newLevel);

  if (rewardRoles.length) {
    let member = guild.members.cache.get(userId);
    if (!member) member = await guild.members.fetch(userId).catch(() => null);
    if (member) {
      for (const { roleId } of rewardRoles) {
        if (!member.roles.cache.has(roleId)) await member.roles.add(roleId).catch(() => {});
      }
    }
  }

  // One level-up message for the final level only.
  if (settings.disableLevelMsgs) {
    console.log(`[levels] level-up suppressed for guild ${guildId}: disableLevelMsgs is on`);
    return;
  }

  // replyMessage on: ignore the configured channel and answer the message
  // that caused the level-up. Paths with no triggering message (sync, /level)
  // still use the configured channel.
  const { channelId, replyTo: target } = resolveLevelUpTarget(settings, replyTo);

  if (!channelId) {
    console.log(`[levels] level-up suppressed for guild ${guildId}: no level-up channel set (/level config levelup_channel:#channel) and reply_message is off`);
    return;
  }

  const channel = client.channels.cache.get(channelId) || await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    console.error(`[levels] level-up suppressed for guild ${guildId}: channel ${channelId} missing or not text-based`);
    return;
  }

  const [serverRank, globalRank] = await Promise.all([
    db.getLevelRank(guildId, userId),
    db.getGlobalLevelRank(userId),
  ]);

  const payload = buildLevelUpPayload({
    userId,
    prevLevel,
    level: newLevel,
    xp,
    serverRank,
    globalRank: globalRank || 0,
    rewards,
  });

  const { Routes } = require('discord.js');
  await sendLevelUpMessage({
    client,
    channelId: channel.id,
    payload,
    replyTo: target,
  });
}

// Where a level-up announcement goes.
// replyMessage on + a triggering message → that message's channel, as a reply.
// Otherwise the configured channel (falling back to the trigger channel when
// none is configured), with no reference.
function resolveLevelUpTarget(settings, replyTo) {
  const wantsReply = settings?.replyMessage === true && !!replyTo;
  if (wantsReply) return { channelId: replyTo.channelId, replyTo };
  return { channelId: settings?.levelUpChannel || replyTo?.channelId || null, replyTo: null };
}

// Posts the announcement and schedules its deletion. Exported so the fallback
// ladder can be tested without Discord or a database.
async function sendLevelUpMessage({ client, channelId, payload, replyTo = null }) {
  const { Routes } = require('discord.js');

  // Reply to the triggering message only when it lives in the announcement
  // channel — Discord can't cross-reference messages between channels.
  const canReply = !!replyTo && replyTo.channelId === channelId;
  const withRef = canReply
    ? { ...payload, message_reference: { message_id: replyTo.id, channel_id: channelId, fail_if_not_exists: false } }
    : null;

  // Attempts in order: reply → plain → plain without banner. A dead media URL
  // or a rejected reference must never swallow the notification.
  const attempts = [];
  if (withRef) attempts.push({ body: withRef, media: true, label: 'reply' });
  attempts.push({ body: payload, media: true, label: 'plain' });
  const noMedia = stripMedia(payload);
  if (noMedia) attempts.push({ body: noMedia, media: false, label: 'no-media' });

  let sent = null;
  let lastError = null;
  for (const attempt of attempts) {
    try {
      sent = await client.rest.post(Routes.channelMessages(channelId), { body: attempt.body });
      if (!attempt.media) warnLevelUpMediaDropped(lastError);
      break;
    } catch (e) {
      lastError = e;
      console.error(`[levels] Level-up ${attempt.label} failed (code=${e?.code}):`, e?.message);
    }
  }

  if (!sent) {
    console.error('[levels] Level-up notification could not be sent in any form.');
    return null;
  }

  // Announcement is transient: remove it after 5s so channels stay clean.
  const sentId = sent?.id;
  if (sentId) {
    const timer = setTimeout(() => {
      client.rest.delete(Routes.channelMessage(channelId, sentId)).catch(() => {});
    }, LEVEL_UP_TTL_MS);
    if (typeof timer.unref === 'function') timer.unref();
  }
  return sent;
}

// ── Sync core: derive level+XP from a message count (as if from level 0) ──
async function syncFromMessages({ guildId, userId, client, guild, messages }) {
  const settings = await db.getLevelSettings(guildId);
  const xpPerMessage = Math.max(1, Number(settings.xpPerMessage) || 10);

  const data = await db.getLevelUser(guildId, userId);
  const prevLevel = data.level || 0;

  const totalXp = messages * xpPerMessage;

  let newLevel = 0;
  let newXp = totalXp;
  while (newXp >= db.xpForLevel(newLevel)) {
    newXp -= db.xpForLevel(newLevel);
    newLevel += 1;
  }

  await db.setLevelUser(guildId, userId, {
    level: newLevel,
    xp: newXp,
    messages,
    lastXP: 0,
  });

  if (newLevel !== prevLevel) {
    try {
      await postLevelChange({ client, guild, userId, prevLevel, newLevel, xp: newXp });
    } catch (e) {
      console.error('[levels] postLevelChange failed:', e.message);
    }
  }

  return { prevLevel, newLevel, xp: newXp, totalXp, messages };
}

// ── ,sync message command (unlimited use) ────────────────────────────────
// syncUser(message, client, targetUser?, overrideMessages?)
// - no target: sync self from own message count
// - target, no amount: sync target from their message count
// - target + amount: sync target from the given message count
async function syncUser(message, client, targetUser, overrideMessages) {
  const guildId = message.guild.id;
  const userId = targetUser ? targetUser.id : message.author.id;

  let messages = overrideMessages;
  if (messages === undefined) {
    const data = await db.getLevelUser(guildId, userId);
    messages = data.messages || 0;
  }

  const result = await syncFromMessages({ guildId, userId, client, guild: message.guild, messages });

  const who = targetUser ? `${targetUser}` : 'your';
  const whoEnd = targetUser ? `${targetUser}'s` : 'your';
  return confirmPayload(`${RSTARS} Successfully __synced__ ${whoEnd} level from **${fmt(result.messages)} messages**~!\n${GARROW} **${fmt(result.totalXp)} XP** ≈ **Level ${result.prevLevel}** ${GARROW} **Level ${result.newLevel}** *(${fmt(result.xp)} XP left)*`);
}

module.exports = {
  buildRankPayload,
  buildLevelUpPayload,
  buildLeaderboardPayload,
  rankPayloadFor,
  confirmPayload,
  processMessageXp,
  syncUser,
  syncFromMessages,
  postLevelChange,
  sendLevelUpMessage,
  resolveLevelUpTarget,
  stripMedia,
  greenLevel,
  rankEmoji,
  PER_PAGE,
  MAX_PAGES,
};