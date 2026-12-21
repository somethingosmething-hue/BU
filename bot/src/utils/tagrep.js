const db = require('../database/db');

// Hardcoded assets from the tag rep design spec.
const IMAGE_URL = 'https://i.ibb.co/dwM56ky7/a255d2a5cb5cc5e628eab6c9e55cde9f-1-cropped.webp';
const EMOJI_WHITESTAR = '<a:whitestar:1524864398689308873>';

// In-memory: guildId -> unix timestamp (ms) of the last tag-equip announcement
const lastEquipAt = new Map();
const EQUIP_GAP_MS = 7 * 60 * 1000; // 7 minutes
const EMOJI_1ST = '<a:1st:1536189168445693982>';
const EMOJI_2ND = '<a:2nd:1536189211055620166>';
const EMOJI_3RD = '<a:3rd:1536189266810507275>';
const EMOJI_IMAGE = '<:image:1536192471271473162>';

// Turn {newline}, %nl% and literal \n into real line breaks (matches disguise.js / giveawayHandler.js)
function processNewlines(text) {
  if (!text) return text;
  return text
    .replace(/\{newline\}/gi, '\n')
    .replace(/%nl%/gi, '\n')
    .replace(/\\n/g, '\n');
}

// A user "equips the server's tag" when they've set this guild as their
// primary guild (represented guild) with identity enabled.
function isTagEquipped(member, guildId) {
  const pg = member.user?.primaryGuild;
  return !!pg && pg.identityEnabled === true && pg.identityGuildId === guildId;
}

// Resolve the server's tag string for display. Uses the member's primary
// guild tag (e.g. [^ω^]) when available, falls back to the guild name.
function resolveTag(member, guild) {
  const pg = member.user?.primaryGuild;
  return (pg && pg.tag) || guild.name || 'server';
}

// Count every member in the cache who has this server as their primary guild
// with identity enabled. NO API calls — cache only, fast.
function countTagUsersCached(guild) {
  let count = 0;
  for (const member of guild.members.cache.values()) {
    if (member.user.bot) continue;
    if (isTagEquipped(member, guild.id)) count++;
  }
  return count;
}

// Build the exact Components V2 payload for the "tag equipped" announcement.
function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function buildEquipComponents(tag, member, count, config, skipLeadSpacing = false) {
  const userMention = `<@${member.id}>`;
  const hasRole = !!config.roleId;

  let mainContent;
  if (hasRole) {
    mainContent = `${EMOJI_1ST} ${userMention}${EMOJI_IMAGE}You're using our [**${tag}**] tag!\n${EMOJI_2ND} You have received a new role: <@&${config.roleId}>\n${EMOJI_3RD} This role stays for as long as you use it.`;
  } else {
    mainContent = `${EMOJI_1ST} ${userMention}${EMOJI_IMAGE}You're using our [**${tag}**] tag!\n${EMOJI_2ND} Thank you for supporting our server!\n${EMOJI_3RD} There are now ${count} users of this tag.`;
  }

  const container = [
    { type: 10, content: `## ${EMOJI_WHITESTAR}  Thanks for using our tag!` },
    { type: 14, spacing: 2, divider: true },
    { type: 10, content: mainContent },
  ];

  // Collapsible always exists (contains the "xxth user" line)
  const collapsibleComponents = [];

  // Add messagecontent first if set
  if (config.messagecontent) {
    collapsibleComponents.push({ type: 10, content: processNewlines(config.messagecontent) });
  }

  // Always add the ordinal count line
  collapsibleComponents.push({ type: 10, content: `-# ⓘ You are the ${ordinal(count)} user to use this tag.` });

  container.push({ type: 14, spacing: 1, divider: false });
  container.push({
    type: 24,
    items: [
      {
        label: 'More information',
        description: 'Click to expand',
        components: collapsibleComponents,
      },
    ],
  });

  const parts = [];
  if (!skipLeadSpacing) {
    parts.push({ type: 14, spacing: 2, divider: false });
  }
  parts.push(
    { type: 12, items: [{ media: { url: IMAGE_URL } }] },
    { type: 17, components: container },
    { type: 14, spacing: 2, divider: false },
  );
  return parts;
}

// Send the tag-equip announcement to the configured channel (flags 32768, users-only mentions).
// Uses cached member count — NO API calls for counting.
// If countOverride is provided, uses that instead of calculating from cache (for scan with incrementing counter).
async function sendEquipMessage(guild, member, countOverride = null) {
  const config = await db.getTagrepConfig(guild.id);
  if (!config || !config.enabled || !config.channel) return;

  const channel = guild.channels.cache.get(config.channel);
  if (!channel) return;

  const tag = resolveTag(member, guild);
  const count = countOverride !== null ? countOverride : countTagUsersCached(guild);

  const now = Date.now();
  const last = lastEquipAt.get(guild.id) || 0;
  const skipLeadSpacing = last !== 0 && (now - last) >= EQUIP_GAP_MS;
  lastEquipAt.set(guild.id, now);

  const components = buildEquipComponents(tag, member, count, config, skipLeadSpacing);

  await channel.send({
    flags: 32768,
    allowedMentions: { parse: ['users'] },
    components,
  }).catch(err => console.error('[tagrep] equip message send error:', err.message));
}

module.exports = {
  isTagEquipped,
  resolveTag,
  countTagUsersCached,
  buildEquipComponents,
  sendEquipMessage,
};
