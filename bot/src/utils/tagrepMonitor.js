const db = require('../database/db');
const { sendEquipMessage, countTagUsers, isTagEquipped } = require('./tagrep');

// in-memory state: guildId -> Set of userIds currently equipped (primary guild = this guild, identity enabled)
const equippedState = new Map();
const initialized = new Set(); // guildIds that have had their first poll (avoid startup spam)
let interval = null;

async function pollGuild(guild) {
  const config = await db.getTagrepConfig(guild.id);
  if (!config?.enabled) return;

  try { await guild.members.fetch(); } catch (e) { return; }

  const currentlyEquipped = new Set();
  for (const member of guild.members.cache.values()) {
    if (member.user.bot) continue;
    if (isTagEquipped(member, guild.id)) currentlyEquipped.add(member.id);
  }

  const previouslyEquipped = equippedState.get(guild.id) || new Set();
  const wasInitialized = initialized.has(guild.id);

  if (!wasInitialized) {
    // First poll — just record state, don't fire equip messages (avoid spam on boot)
    equippedState.set(guild.id, currentlyEquipped);
    initialized.add(guild.id);
    return;
  }

  // Newly equipped → grant role + send announcement
  for (const userId of currentlyEquipped) {
    if (!previouslyEquipped.has(userId)) {
      const member = guild.members.cache.get(userId);
      if (!member) continue;
      if (config.roleId) {
        await member.roles.add(config.roleId).catch(() => {});
      }
      await sendEquipMessage(guild, member, currentlyEquipped.size);
    }
  }

  // No longer equipped → remove role
  if (config.roleId) {
    for (const userId of previouslyEquipped) {
      if (!currentlyEquipped.has(userId)) {
        const member = guild.members.cache.get(userId);
        if (member) {
          await member.roles.remove(config.roleId).catch(() => {});
        }
      }
    }
  }

  equippedState.set(guild.id, currentlyEquipped);
}

async function pollAll(client) {
  const guilds = [...client.guilds.cache.values()];
  for (const guild of guilds) {
    try { await pollGuild(guild); } catch {}
    // small delay between guilds to avoid hammering the API
    await new Promise(r => setTimeout(r, 600));
  }
}

function startMonitor(client) {
  if (interval) return;
  // immediate first poll, then every 30 seconds
  pollAll(client).catch(() => {});
  interval = setInterval(() => pollAll(client).catch(() => {}), 30000);
}

function stopMonitor() {
  if (interval) {
    clearInterval(interval);
    interval = null;
  }
}

module.exports = { startMonitor, stopMonitor };
