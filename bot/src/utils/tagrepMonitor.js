const db = require('../database/db');
const { sendEquipMessage, countTagUsers, isTagEquipped } = require('./tagrep');

// in-memory state: guildId -> Set of userIds currently equipped (primary guild = this guild, identity enabled)
const equippedState = new Map();
const initialized = new Set(); // guildIds that have had their first poll (avoid startup spam)
let interval = null;

function getState(guildId) {
  if (!equippedState.has(guildId)) equippedState.set(guildId, new Set());
  return equippedState.get(guildId);
}

// Process a single member's equip/unequip state change in a guild.
async function processMemberChange(guild, member, config) {
  const state = getState(guild.id);
  const equipped = isTagEquipped(member, guild.id);
  const wasEquipped = state.has(member.id);

  if (!wasEquipped && equipped) {
    // newly equipped
    if (config.roleId) {
      await member.roles.add(config.roleId).catch(() => {});
    }
    await sendEquipMessage(guild, member, await countTagUsers(guild));
    state.add(member.id);
  } else if (wasEquipped && !equipped) {
    // unequipped
    if (config.roleId) {
      await member.roles.remove(config.roleId).catch(() => {});
    }
    state.delete(member.id);
  }
}

async function pollGuild(guild) {
  const config = await db.getTagrepConfig(guild.id);
  if (!config?.enabled) return;

  try { await guild.members.fetch(); } catch (e) { return; }

  const state = getState(guild.id);
  const currentlyEquipped = new Set();

  for (const member of guild.members.cache.values()) {
    if (member.user.bot) continue;
    if (isTagEquipped(member, guild.id)) currentlyEquipped.add(member.id);
  }

  if (!initialized.has(guild.id)) {
    // First poll — just record state, don't fire (avoid startup spam)
    equippedState.set(guild.id, currentlyEquipped);
    initialized.add(guild.id);
    return;
  }

  // Newly equipped → grant role + send announcement
  for (const userId of currentlyEquipped) {
    if (!state.has(userId)) {
      const member = guild.members.cache.get(userId);
      if (member) await processMemberChange(guild, member, config);
    }
  }

  // No longer equipped → remove role
  for (const userId of state) {
    if (!currentlyEquipped.has(userId)) {
      const member = guild.members.cache.get(userId);
      if (member) await processMemberChange(guild, member, config);
    }
  }

  equippedState.set(guild.id, currentlyEquipped);
}

// Near-instant handler: fires when user.primaryGuild changes (userUpdate gateway event).
async function handleUserUpdate(client, oldUser, newUser) {
  const oldPg = oldUser.primaryGuild;
  const newPg = newUser.primaryGuild;

  const oldId = oldPg?.identityGuildId || null;
  const newId = newPg?.identityGuildId || null;
  const oldEnabled = oldPg?.identityEnabled === true;
  const newEnabled = newPg?.identityEnabled === true;

  if (oldId === newId && oldEnabled === newEnabled) return; // nothing relevant changed

  // Only guilds where this guild id is the old or new primary guild can be affected
  const targetGuildIds = new Set([oldId, newId]).filter(Boolean);

  for (const guildId of targetGuildIds) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild) continue;
    const config = await db.getTagrepConfig(guild.id);
    if (!config?.enabled) continue;

    const member = guild.members.cache.get(newUser.id)
      || await guild.members.fetch(newUser.id).catch(() => null);
    if (!member) continue;

    await processMemberChange(guild, member, config).catch(() => {});
  }
}

async function pollAll(client) {
  const guilds = [...client.guilds.cache.values()];
  for (const guild of guilds) {
    try { await pollGuild(guild); } catch {}
    // shorter delay between guilds
    await new Promise(r => setTimeout(r, 300));
  }
}

function startMonitor(client) {
  if (interval) return;
  // immediate first poll, then every 10 seconds (was 30s)
  pollAll(client).catch(() => {});
  interval = setInterval(() => pollAll(client).catch(() => {}), 10000);
}

function stopMonitor() {
  if (interval) {
    clearInterval(interval);
    interval = null;
  }
}

module.exports = { startMonitor, stopMonitor, handleUserUpdate };
