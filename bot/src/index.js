const { Client, GatewayIntentBits, Collection, Partials, REST, Routes } = require('discord.js');
const fs = require('fs');
const path = require('path');
require('dotenv').config();
const db = require('./database/db');
const { startMonitor: startTagrepMonitor, stopMonitor: stopTagrepMonitor } = require('./utils/tagrepMonitor');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessageReactions,
  ],
  partials: [Partials.Message, Partials.Reaction, Partials.User],
});

client.commands = new Collection();

// Load commands
const commandsPath = path.join(__dirname, 'commands');
const commandFiles = fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'));
for (const file of commandFiles) {
  const command = require(path.join(commandsPath, file));
  if (command.data && command.execute) {
    client.commands.set(command.data.name, command);
    // Register aliases (extra command names sharing the same handler)
    if (Array.isArray(command.aliasData)) {
      for (const aliasData of command.aliasData) {
        if (aliasData?.name) {
          client.commands.set(aliasData.name, { ...command, data: aliasData });
        }
      }
    }
  }
}

// Load events
const eventsPath = path.join(__dirname, 'events');
const eventFiles = fs.readdirSync(eventsPath).filter(f => f.endsWith('.js'));
for (const file of eventFiles) {
  const event = require(path.join(eventsPath, file));
  if (event.once) {
    client.once(event.name, (...args) => event.execute(...args, client));
  } else {
    client.on(event.name, (...args) => event.execute(...args, client));
  }
}
// Sanity: interactionCreate must have exactly 1 listener. More means this
// file was evaluated twice in one process (double-handling every click).
console.log(`Events loaded: ${eventFiles.length} files, interactionCreate listeners: ${client.listenerCount('interactionCreate')}`);





function buildEmbed(data) {
  const embed = {};
  if (data.color) embed.color = parseInt(data.color.replace('#', ''), 16);
  if (data.author) {
    embed.author = { name: data.author };
    if (data.authorIcon) embed.author.icon_url = data.authorIcon;
  }
  if (data.title) {
    embed.title = data.title;
    if (data.url) embed.url = data.url;
  }
  if (data.description) embed.description = data.description;
  if (data.fields?.length) embed.fields = data.fields;
  if (data.image) embed.image = { url: data.image };
  if (data.thumbnail) embed.thumbnail = { url: data.thumbnail };
  if (data.footer || data.timestamp) {
    embed.footer = { text: data.footer || '' };
    if (data.footerIcon) embed.footer.icon_url = data.footerIcon;
  }
  return { embeds: [embed] };
}

async function findBusiestChannel(guild) {
  let busiest = null;
  let bestTimestamp = 0;
  try { await guild.channels.fetch(); } catch {}
  const textChannels = guild.channels.cache.filter(c => c.type === 0);

  // Use lastMessageId (cached, instant, no API calls) to find most recently active channel
  for (const [, channel] of textChannels) {
    if (channel.lastMessageId) {
      try {
        const ts = Number(BigInt(channel.lastMessageId) >> 22n);
        if (ts > bestTimestamp) {
          bestTimestamp = ts;
          busiest = channel;
        }
      } catch {}
    }
  }
  return busiest;
}

function setupGracefulShutdown() {
  let shuttingDown = false;
  async function onShutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down gracefully...`);
    try {
      // Mark clean shutdown so next startup doesn't try anything
      await db.getCollection('botstatus').updateOne(
        { key: 'heartbeat' },
        { $set: { cleanShutdown: true, stoppedAt: Date.now() } },
        { upsert: true }
      );
    } catch (e) {
      console.error('Shutdown failed:', e.message);
    }
    stopTagrepMonitor();
    process.exit(0);
  }
  process.on('SIGINT', () => onShutdown('SIGINT'));
  process.on('SIGTERM', () => onShutdown('SIGTERM'));
  process.on('SIGHUP', () => onShutdown('SIGHUP'));
}

db.connectDB().then(async () => {
  console.log('Bot starting...');
  setupGracefulShutdown();
  await client.login(process.env.BOT_TOKEN);
}).catch(err => {
  console.error('Failed to connect to MongoDB:', err);
  process.exit(1);
});

client.once('clientReady', async () => {
  const rest = new REST({ version: '10' }).setToken(process.env.BOT_TOKEN);

  // Separate global commands (user app) from guild commands (server bot)
  const globalCommands = client.commands.filter(cmd =>
    ['eshowcurlist', 'enumcurlist', 'etotalnumcurlist'].includes(cmd.data.name)
  ).map(cmd => cmd.data.toJSON());

  const guildCommands = client.commands.filter(cmd =>
    !['eshowcurlist', 'enumcurlist', 'etotalnumcurlist'].includes(cmd.data.name)
  ).map(cmd => cmd.data.toJSON());

  // Register global commands (available everywhere as user app)
  try {
    await rest.put(Routes.applicationCommands(client.user.id), { body: globalCommands });
    console.log('Global (user app) commands registered.');
  } catch (e) {
    console.error('Global command registration failed:', e.message);
  }

  // Start the tag rep primary-guild monitor (polls for equip/unequip transitions
  // since GUILD_MEMBER_UPDATE does not fire for user.primaryGuild changes)
  startTagrepMonitor(client);

  // Clear and register guild commands for each server
  for (const guild of client.guilds.cache.values()) {
    try {
      await rest.put(Routes.applicationGuildCommands(client.user.id, guild.id), { body: guildCommands });
    } catch (e) {
      console.error(`Failed to register guild commands for ${guild.id}:`, e.message);
    }
  }
  console.log('Guild commands registered.');

  // Channel sync on ready
  for (const guild of client.guilds.cache.values()) {
    try {
      await guild.members.fetch();
      await guild.channels.fetch();
      const channels = guild.channels.cache
        .filter(c => c.type === 0)
        .map(c => ({ id: c.id, name: c.name, parentId: c.parentId }))
        .sort((a, b) => a.name.localeCompare(b.name));
      await db.getCollection('channels').updateOne(
        { guildId: guild.id },
        { $set: { guildId: guild.id, channels, updatedAt: Date.now() } },
        { upsert: true }
      );
    } catch (e) { console.error('Channel sync error:', e.message); }
    // Delay between guilds to avoid rate limits
    await new Promise(r => setTimeout(r, 2000));
  }
  console.log(`Synced channels for ${client.guilds.cache.size} guilds`);

  // Start intervals only after DB is connected
  // Channel sync interval
  let channelSyncRunning = false;
  setInterval(async () => {
    if (channelSyncRunning) return;
    channelSyncRunning = true;
    try {
    for (const guild of client.guilds.cache.values()) {
      try {
        await guild.channels.fetch();
        const channels = guild.channels.cache
          .filter(c => c.type === 0)
          .map(c => ({ id: c.id, name: c.name, parentId: c.parentId }))
          .sort((a, b) => a.name.localeCompare(b.name));
        await db.getCollection('channels').updateOne(
          { guildId: guild.id },
          { $set: { guildId: guild.id, channels, updatedAt: Date.now() } },
          { upsert: true }
        );
        // Delay to avoid rate limits
        await new Promise(r => setTimeout(r, 2000));
      } catch (e) {}
    }
    } finally { channelSyncRunning = false; }
  }, 60000);

  // Pending sends interval
  setInterval(async () => {
    try {
      const pending = await db.getPendingSends();
      for (const send of pending) {
        const channel = client.channels.cache.get(send.channelId);
        if (!channel) continue;
        const embedData = await db.getEmbed(send.guildId, send.name);
        if (!embedData) continue;
        const embed = buildEmbed(embedData);
        await channel.send(embed).catch(console.error);
        await db.deletePendingSend(send.guildId, send.name);
      }
    } catch (e) { console.error('Send loop error:', e.message); }
  }, 5000);

  // Bump reminder recovery (catch missed reminders after restart)
  const bumpHandler = require('./events/bumpHandler');
  try {
    const pendingReminders = await db.getPendingBumpReminders();
    for (const r of pendingReminders) {
      const remaining = r.remindAt - Date.now();
      if (remaining <= 0) {
        bumpHandler.sendReminder(client, r);
      } else {
        setTimeout(() => {
          bumpHandler.sendReminder(client, r);
        }, remaining);
      }
    }
    console.log(`Recovered ${pendingReminders.length} pending bump reminders`);
  } catch (e) { console.error('Bump reminder recovery error:', e.message); }

  // Giveaway recovery - resume timers for active giveaways after restart
  const giveawayHandler = require('./events/giveawayHandler');
  try {
    const activeGiveaways = await db.getAllActiveGiveaways();
    for (const gw of activeGiveaways) {
      const remaining = gw.endAt - Date.now();
      if (remaining <= 0) {
        giveawayHandler.endGiveaway(client, gw);
      } else {
        setTimeout(() => {
          giveawayHandler.endGiveaway(client, gw);
        }, remaining);
      }
    }
    console.log(`Recovered ${activeGiveaways.length} active giveaways`);
  } catch (e) { console.error('Giveaway recovery error:', e.message); }

  // Giveaway safety net - check every 15 seconds for any past-due giveaways
  setInterval(async () => {
    try {
      const active = await db.getAllActiveGiveaways();
      for (const gw of active) {
        if (Date.now() >= gw.endAt && !gw.ended) {
          await giveawayHandler.endGiveaway(client, gw);
        }
      }
    } catch (e) { console.error('Giveaway check error:', e.message); }
  }, 15000);

  // Regular reminder checker - runs every 30 seconds
  setInterval(async () => {
    try {
      const reminders = await db.getReminders();
      for (const [id, r] of Object.entries(reminders)) {
        if (Date.now() >= r.at) {
          const user = await client.users.fetch(r.userId).catch(() => null);
          if (user) {
            await user.send({ content: `⏰ **Reminder:** ${r.text}` }).catch(() => {});
          }
          delete reminders[id];
        }
      }
      await db.saveReminders(reminders);
    } catch (e) { console.error('Reminder check error:', e.message); }
  }, 30000);

  // Bump reminder checker - runs every 30 seconds
  setInterval(async () => {
    try {
      const reminders = await db.getPendingBumpReminders();
      for (const r of reminders) {
        if (Date.now() >= r.remindAt) {
          await bumpHandler.sendReminder(client, r);
        }
      }
    } catch (e) { console.error('Bump reminder check error:', e.message); }
  }, 30000);

  // Note sticky recovery - refresh notes that went missing after restart
  const noteSticky = require('./events/noteSticky');
  try {
    const guilds = client.guilds.cache.values();
    for (const guild of guilds) {
      const notes = await db.getAllNotes(guild.id);
      for (const note of notes) {
        const channel = client.channels.cache.get(note.channelId)
          || await client.channels.fetch(note.channelId).catch(() => null);
        if (!channel || !channel.messages) continue;
        const msg = note.messageId
          ? await channel.messages.fetch(note.messageId).catch(() => null)
          : null;
        if (!msg) {
          await noteSticky.refreshNote(guild.id, channel, note);
        }
        // Small delay to avoid hammering the API on boot with many notes
        await new Promise(r => setTimeout(r, 500));
      }
    }
    console.log('Recovered sticky notes after restart');
  } catch (e) { console.error('Note recovery error:', e.message); }

  // Autobumper — separate user-token session, auto-resumes if enabled
  try {
    const { manager: autoBumper, getConfig: getABConfig } = require('./autobumper/manager');
    const abCfg = await getABConfig();
    const hasToken = !!((process.env.USER_TOKEN || '').trim() || (abCfg.userToken || '').trim());
    if (abCfg.enabled && hasToken) {
      await autoBumper.start();
    } else if (abCfg.enabled) {
      console.log('[autobumper] enabled but no user token — idle.');
    }
    const _abStop = autoBumper.stop.bind(autoBumper);
    autoBumper.stop = async () => { await _abStop(); };
    process.once('SIGINT', () => autoBumper.stop().catch(() => {}));
    process.once('SIGTERM', () => autoBumper.stop().catch(() => {}));
  } catch (e) { console.error('[autobumper] autostart error:', e.message); }

  // Mark this instance as running
  await db.getCollection('botstatus').updateOne(
    { key: 'heartbeat' },
    { $set: { cleanShutdown: true, startedAt: Date.now(), busiestChannels: {} } },
    { upsert: true }
  );

  // Heartbeat: periodically save busiest channel per guild + mark as alive
  setInterval(async () => {
    try {
      const busiestChannels = {};
      for (const [guildId, guild] of client.guilds.cache) {
        const channel = await findBusiestChannel(guild);
        if (channel) {
          busiestChannels[guildId] = { channelId: channel.id, channelName: channel.name };
        }
      }
      await db.getCollection('botstatus').updateOne(
        { key: 'heartbeat' },
        { $set: { cleanShutdown: false, lastBeat: Date.now(), busiestChannels } },
        { upsert: true }
      );
    } catch (e) { console.error('Heartbeat error:', e.message); }
  }, 300000); // every 5 minutes
});

client.on('guildCreate', async (guild) => {
  try {
    const rest = new REST({ version: '10' }).setToken(process.env.BOT_TOKEN);
    const guildCommands = client.commands.filter(cmd =>
      !['eshowcurlist', 'enumcurlist', 'etotalnumcurlist'].includes(cmd.data.name)
    ).map(cmd => cmd.data.toJSON());
    await rest.put(Routes.applicationGuildCommands(client.user.id, guild.id), { body: guildCommands });
    console.log(`Registered guild commands for new guild ${guild.id}`);
  } catch (e) {
    console.error(`Failed to register guild commands for ${guild.id}:`, e.message);
  }

  try {
    await guild.channels.fetch();
    const channels = guild.channels.cache
      .filter(c => c.type === 0)
      .map(c => ({ id: c.id, name: c.name, parentId: c.parentId }))
      .sort((a, b) => a.name.localeCompare(b.name));
    await db.getCollection('channels').updateOne(
      { guildId: guild.id },
      { $set: { guildId: guild.id, channels, updatedAt: Date.now() } },
      { upsert: true }
    );
  } catch (e) { console.error('Channel sync error:', e.message); }
});
