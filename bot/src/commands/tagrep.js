const { SlashCommandBuilder, ChannelType } = require('discord.js');
const db = require('../database/db');
const { sendEquipMessage, countTagUsers } = require('../utils/tagrep');
const { botEmbed } = require('../utils/parser');

module.exports = {
  permissions: ['ManageGuild'],
  data: new SlashCommandBuilder()
    .setName('tagrep')
    .setDescription('Server tag reputation system')

    .addSubcommand(s => s
      .setName('toggle')
      .setDescription('Turn the tag rep system on or off')
      .addStringOption(o =>
        o.setName('state')
          .setDescription('on or off')
          .setRequired(true)
          .addChoices({ name: 'on', value: 'on' }, { name: 'off', value: 'off' })
      )
    )

    .addSubcommand(s => s
      .setName('scan')
      .setDescription('Scan all members for the tag and grant the role')
      .addStringOption(o =>
        o.setName('message')
          .setDescription('Send the equip message for each matched user (spammy)')
          .setRequired(false)
          .addChoices({ name: 'on', value: 'on' }, { name: 'off', value: 'off' })
      )
    )

    .addSubcommand(s => s
      .setName('config')
      .setDescription('Configure tag rep settings (tag, channel, role, messagecontent)')
      .addStringOption(o =>
        o.setName('setting')
          .setDescription('Which setting to change')
          .setRequired(true)
          .addChoices(
            { name: 'tag', value: 'tag' },
            { name: 'channel', value: 'channel' },
            { name: 'role', value: 'role' },
            { name: 'messagecontent', value: 'messagecontent' }
          )
      )
      .addChannelOption(o =>
        o.setName('channel')
          .setDescription('Channel where equip messages are sent')
          .addChannelTypes(ChannelType.GuildText)
      )
      .addRoleOption(o =>
        o.setName('role')
          .setDescription('Role given when a user equips the tag; removed when they unequip it')
      )
      .addStringOption(o =>
        o.setName('value')
          .setDescription('Text value for tag or messagecontent')
      )
    ),

  async execute(interaction, client) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guildId;
    const guild = interaction.guild;

    if (sub === 'toggle') {
      const state = interaction.options.getString('state');
      const config = await db.getTagrepConfig(guildId);

      if (state === 'on' && !config?.tag) {
        return interaction.reply({
          content: '❌ You must set a server tag first (`/tagrep config tag <tag>`) before turning the system on.',
          flags: 64,
        });
      }

      await db.setTagrepConfig(guildId, 'enabled', state === 'on');
      return interaction.reply({
        content: `✅ Tag rep system **${state === 'on' ? 'enabled' : 'disabled'}**.`,
        flags: 64,
      });
    }

    if (sub === 'scan') {
      const sendMessage = interaction.options.getString('message') === 'on';
      const config = await db.getTagrepConfig(guildId);

      if (!config?.tag) {
        return interaction.reply({ content: '❌ No server tag configured.', flags: 64 });
      }
      if (!config.roleId) {
        return interaction.reply({ content: '❌ No role configured — scan cancelled.', flags: 64 });
      }

      const role = guild.roles.cache.get(config.roleId);
      if (!role) {
        return interaction.reply({ content: '❌ The configured role no longer exists.', flags: 64 });
      }

      if (sendMessage && !config.channel) {
        return interaction.reply({ content: '❌ No channel configured — cannot send equip messages.', flags: 64 });
      }

      await interaction.deferReply({ flags: 64 });

      await guild.members.fetch().catch(() => {});
      const count = await countTagUsers(guild, config.tag);
      let scanned = 0;
      let given = 0;

      for (const member of guild.members.cache.values()) {
        if (member.user.bot) continue;
        scanned++;
        if (member.displayName && member.displayName.includes(config.tag)) {
          try {
            await member.roles.add(role);
            given++;
          } catch {}
          if (sendMessage && config.channel) {
            await sendEquipMessage(guild, member, count);
          }
        }
      }

      return interaction.followUp({
        content: `✅ Scan complete: checked **${scanned}** members, gave the tag role to **${given}**.`,
        flags: 64,
      });
    }

    if (sub === 'config') {
      const setting = interaction.options.getString('setting');
      let value;

      if (setting === 'channel') {
        const channel = interaction.options.getChannel('channel');
        if (!channel) {
          return interaction.reply({ content: '❌ Please provide a channel.', flags: 64 });
        }
        value = channel.id;
      } else if (setting === 'role') {
        const role = interaction.options.getRole('role');
        if (!role) {
          return interaction.reply({ content: '❌ Please provide a role.', flags: 64 });
        }
        value = role.id;
      } else {
        value = interaction.options.getString('value');
        if (!value) {
          return interaction.reply({ content: '❌ Please provide a value.', flags: 64 });
        }
      }

      await db.setTagrepConfig(guildId, setting, value);
      return interaction.reply({
        content: `✅ Tag rep **${setting}** set.`,
        flags: 64,
      });
    }
  },
};
