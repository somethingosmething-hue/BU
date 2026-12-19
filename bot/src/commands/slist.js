const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const db = require('../database/db');

const DIGIT_EMOJIS = [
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

function numberEmoji(n) {
  return String(n).split('').map(d => DIGIT_EMOJIS[parseInt(d)]).join('');
}

async function getInvite(guild) {
  if (guild.vanityURLCode) {
    try {
      const url = `https://discord.gg/${guild.vanityURLCode}`;
      const vanity = await guild.fetchVanityData().catch(() => null);
      if (vanity?.code) return url;
    } catch {}
  }
  try {
    const invites = await guild.invites.fetch();
    const top = invites.sort((a, b) => b.uses - a.uses).first();
    if (top) return `https://discord.gg/${top.code}`;
  } catch {}
  const channel = guild.channels.cache.find(c => c.type === 0);
  if (channel) {
    try {
      const invite = await channel.createInvite({ maxAge: 3600, maxUses: 1 });
      return `https://discord.gg/${invite.code}`;
    } catch {}
  }
  return null;
}

module.exports = {
  permissions: ['Administrator'],
  data: new SlashCommandBuilder()
    .setName('slist')
    .setDescription('List all servers the bot is in with invites'),

  async execute(interaction) {
    await interaction.deferReply({ flags: 64 });

    const guilds = [...interaction.client.guilds.cache.values()]
      .sort((a, b) => b.memberCount - a.memberCount);

    // Fetch invites in small batches to avoid tripping Discord's global rate
    // limit. Firing every guild's invites/vanity/create-invite concurrently
    // queues everything behind the global limiter and can take long enough
    // that the interaction webhook token goes stale (50027) by editReply.
    const invites = [];
    const BATCH = 5;
    for (let i = 0; i < guilds.length; i += BATCH) {
      const batch = guilds.slice(i, i + BATCH);
      const results = await Promise.all(batch.map(g => getInvite(g).catch(() => null)));
      invites.push(...results);
      if (i + BATCH < guilds.length) {
        await new Promise(r => setTimeout(r, 750));
      }
    }

    const lines = guilds.map((g, i) => {
      const num = numberEmoji(i + 1);
      const inviteStr = invites[i] ? `- ${invites[i]}` : '';
      return `${num}${g.name} (${g.memberCount}) ${inviteStr}`;
    });

    const header = `### <:longcat1:1524864921051857137><:longcat2:1524864957450293378><:longcat3:1524865004799791164> __Serv__er List\n`;
    const chunks = [];
    for (let i = 0; i < lines.length; i += 20) {
      chunks.push(lines.slice(i, i + 20).join('\n'));
    }

    const embeds = chunks.map((chunk, idx) => new EmbedBuilder()
      .setColor('#EDFF9E')
      .setDescription(idx === 0 ? `${header}\n${chunk}` : chunk)
      .setFooter({ text: `total servers: ${guilds.length} • Page ${idx + 1}/${chunks.length}` }));

    try {
      await interaction.editReply({ embeds });
    } catch (e) {
      if (e.code === 50027) {
        // Interaction webhook token went stale while fetching invites. The
        // follow-up uses the same token, so it would fail too — post to the
        // channel with the bot token instead so the result still lands.
        await interaction.channel.send({ embeds }).catch(() => {});
      } else {
        throw e;
      }
    }
  },
};
