const db = require('../database/db');

// Hardcoded assets from the tag rep design spec.
const IMAGE_URL = 'https://cdn.discordapp.com/attachments/1490814236027523103/1583958549438930994/a255d2a5cb5cc5e628eab6c9e55cde9f_1_cropped.webp?ex=6b2847da&is=6b26f65a&hm=a52173a7a4083d8dade89bed7a7d5360e8f44b15e65aad589a727cc96cf44ac4&';
const EMOJI_WHITESTAR = '<:whitestar:1524864466422861924>';
const EMOJI_1ST = '<a:1st:1536189168445693982>';
const EMOJI_2ND = '<a:2nd:1536189211055620166>';
const EMOJI_3RD = '<a:3rd:1536189266810507275>';
const EMOJI_IMAGE = '<:image:1536192471271473162>';

// Count every non-bot member whose display name (nickname ?? username) carries the server tag.
async function countTagUsers(guild, tag) {
  try { await guild.members.fetch(); } catch {}
  let count = 0;
  for (const member of guild.members.cache.values()) {
    if (member.user.bot) continue;
    if (member.displayName && member.displayName.includes(tag)) count++;
  }
  return count;
}

// Build the exact Components V2 payload for the "tag equipped" announcement.
function buildEquipComponents(config, member, count) {
  const userMention = `<@${member.id}>`;
  const hasRole = !!config.roleId;

  let mainContent;
  if (hasRole) {
    mainContent = `${EMOJI_1ST} ${userMention}${EMOJI_IMAGE}You're using our [**${config.tag}**] tag!\n${EMOJI_2ND} You have received a new role: <@&${config.roleId}>\n${EMOJI_3RD} There are now ${count} users of this tag.`;
  } else {
    mainContent = `${EMOJI_1ST} ${userMention}${EMOJI_IMAGE}You're using our [**${config.tag}**] tag!\n${EMOJI_2ND} Thank you for supporting our server!\n${EMOJI_3RD} There are now ${count} users of this tag.`;
  }

  const container = [
    { type: 10, content: `## ${EMOJI_WHITESTAR} Thanks for using our tag!` },
    { type: 14, spacing: 2, divider: true },
    { type: 10, content: mainContent },
  ];

  // The collapsible "More information" block only renders when messagecontent is set.
  if (config.messagecontent) {
    container.push({ type: 14, spacing: 1, divider: false });
    container.push({
      type: 24,
      items: [
        {
          label: 'More information',
          description: 'Click to expand',
          components: [{ type: 10, content: config.messagecontent }],
        },
      ],
    });
  }

  container.push({ type: 14, spacing: 2, divider: false });

  return [
    { type: 12, items: [{ media: { url: IMAGE_URL } }] },
    { type: 17, components: container },
    { type: 14, spacing: 2, divider: false },
  ];
}

// Send the tag-equip announcement to the configured channel (flags 32768, users-only mentions).
async function sendEquipMessage(guild, member, count) {
  const config = await db.getTagrepConfig(guild.id);
  if (!config || !config.enabled || !config.tag || !config.channel) return;

  const channel = guild.channels.cache.get(config.channel);
  if (!channel) return;

  const components = buildEquipComponents(config, member, count);

  await channel.send({
    flags: 32768,
    allowed_mentions: { parse: ['users'] },
    components,
  }).catch(err => console.error('[tagrep] equip message send error:', err.message));
}

module.exports = {
  countTagUsers,
  buildEquipComponents,
  sendEquipMessage,
};
