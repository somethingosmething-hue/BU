const db = require('../database/db');
const { parseReply } = require('../utils/parser');
const { isTagEquipped, sendEquipMessage, countTagUsers } = require('../utils/tagrep');

module.exports = {
  name: 'guildMemberUpdate',
  async execute(oldMember, newMember, client) {
    const guildId = newMember.guild.id;

    // ── Tag rep: equip / unequip the role when the user sets / unsets this
    // guild as their primary guild (represented guild) with identity enabled ──
    try {
      const config = await db.getTagrepConfig(guildId);
      if (config?.enabled) {
        const oldEquipped = isTagEquipped(oldMember, guildId);
        const newEquipped = isTagEquipped(newMember, guildId);

        if (!oldEquipped && newEquipped) {
          if (config.roleId) {
            await newMember.roles.add(config.roleId).catch(() => {});
          }
          const count = await countTagUsers(newMember.guild);
          await sendEquipMessage(newMember.guild, newMember);
        } else if (oldEquipped && !newEquipped && config.roleId) {
          await newMember.roles.remove(config.roleId).catch(() => {});
        }
      }
    } catch (e) {
      console.error('[tagrep] equip/unequip error:', e.message);
    }

    if (oldMember.premiumSince?.getTime() === newMember.premiumSince?.getTime() || !newMember.premiumSince) return;

    const settings = await db.getServerSettings(guildId);
    const channelId = settings.boostChannel;
    const messageTemplate = settings.boostMessage;

    if (!channelId || !messageTemplate) return;

    const channel = newMember.guild.channels.cache.get(channelId);
    if (!channel) return;

    const context = {
      member: newMember,
      guild: newMember.guild,
      guildId,
      user: newMember.user,
      message: null,
    };

    const parsed = await parseReply(messageTemplate, context);

    const payload = {};
    if (parsed.text) payload.content = parsed.text;
    if (parsed.embed) payload.embeds = [parsed.embed];
    if (parsed.rows.length) payload.components = parsed.rows;

    if (Object.keys(payload).length > 0) {
      await channel.send(payload).catch(e => console.error('Boost message send error:', e.message));
    }
  },
};
