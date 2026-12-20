const db = require('../database/db');
const { sendEquipMessage, isTagEquipped, countTagUsersCached } = require('./tagrep');

// in-memory state: guildId -> Set of userIds currently equipped (primary guild = this guild, identity enabled)
const equippedState = new Map();
const initialized = new Set(); // guildIds that have had their first fetch (avoid startup spam)
let interval = null;
let memberFetchedAt = new Map(); // guildId -> timestamp of last full member fetch

const REFETCH_INTERVAL = 120000; // re-fetch all members every 2 minutes (safety net)
const POLL_INTERVAL = 15000;     // cache-only poll every 15s (fast, no API calls)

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
    await sendEquipMessage(guild, member);
    state.add(member.id);
  } else if (wasEquipped && !equipped) {
    // unequipped
    if (config.roleId) {
      await member.roles.remove(config.roleId).catch(() => {});
    }
    state.delete(member.id);
  }
}

// Full member fetch + state rebuild. Called on init and every REFETCH_INTERVAL.
async function refreshGuildMembers(guild) {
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
    // First fetch — just record state, don't fire (avoid startup spam)
    equippedState.set(guild.id, currentlyEquipped);
    initialized.add(guild.id);
    memberFetchedAt.set(guild.id, Date.now());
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
  memberFetchedAt.set(guild.id, Date.now());
}

// Cache-only poll: check already-cached members for state changes. No API calls.
async function pollGuildCached(guild) {
  const config = await db.getTagrepConfig(guild.id);
  if (!config?.enabled) return;

  const state = getState(guild.id);
  const currentlyEquipped = new Set();

  for (const member of guild.members.cache.values()) {
    if (member.user.bot) continue;
    if (isTagEquipped(member, guild.id)) currentlyEquipped.add(member.id);
  }

  // Newly equipped
  for (const userId of currentlyEquipped) {
    if (!state.has(userId)) {
      const member = guild.members.cache.get(userId);
      if (member) await processMemberChange(guild, member, config);
    }
  }

  // No longer equipped
  for (const userId of state) {
    if (!currentlyEquipped.has(userId)) {
      const member = guild.members.cache.get(userId);
      if (member) await processMemberChange(guild, member, config);
    }
  }

  equippedState.set(guild.id, currentlyEquipped);
}

// Instant handler: fires when user.primaryGuild changes (userUpdate gateway event).
// This is the FAST PATH — no polling needed for this.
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

// Handle a new member joining — check if they already have the tag equipped.
async function handleMemberAdd(member) {
  try {
    const guild = member.guild;
    const config = await db.getTagrepConfig(guild.id);
    if (!config?.enabled) return;

    // Small delay to let Discord settle the member data
    await new Promise(r => setTimeout(r, 1000));

    // Re-fetch the member to get fresh primaryGuild data
    const freshMember = await guild.members.fetch(member.id).catch(() => member);
    if (!freshMember || freshMember.user.bot) return;

    await processMemberChange(guild, freshMember, config).catch(() => {});
  } catch (e) {
    console.error('[tagrep] memberAdd error:', e.message);
  }
}

async function pollAll(client) {
  const now = Date.now();

  for (const guild of client.guilds.cache.values()) {
    try {
      const config = await db.getTagrepConfig(guild.id);
      if (!config?.enabled) continue;

      const lastFetch = memberFetchedAt.get(guild.id) || 0;
      const needsFullFetch = (now - lastFetch) > REFETCH_INTERVAL;

      if (needsFullFetch) {
        // Full member fetch + state rebuild (every 2 minutes)
        await refreshGuildMembers(guild);
      } else {
        // Cache-only poll (fast, no API calls)
        await pollGuildCached(guild);
      }
    } catch {}
    // small delay between guilds to avoid hammering
    await new Promise(r => setTimeout(r, 200));
  }
}

function startMonitor(client) {
  if (interval) return;

  // Initial full fetch for all guilds
  (async () => {
    for (const guild of client.guilds.cache.values()) {
      try { await refreshGuildMembers(guild); } catch {}
      await new Promise(r => setTimeout(r, 300));
    }
  })().catch(() => {});

  // Poll every 15s (cache-only for most, full fetch every 2 min)
  interval = setInterval(() => pollAll(client).catch(() => {}), POLL_INTERVAL);
}

function stopMonitor() {
  if (interval) {
    clearInterval(interval);
    interval = null;
  }
}

module.exports = { startMonitor, stopMonitor, handleUserUpdate, handleMemberAdd };
