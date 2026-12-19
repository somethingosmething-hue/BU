require('dotenv').config();
const { MongoClient } = require('mongodb');

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error('MONGODB_URI is not set in .env');
  process.exit(1);
}

let db;

async function connectDB() {
  const client = new MongoClient(MONGODB_URI, {
    tls: true,
    tlsAllowInvalidCertificates: false,
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });
  await client.connect();
  db = client.db('cutils');
  console.log('Bot connected to MongoDB');
  
  // Create indexes
  await db.collection('divembs').createIndex({ guildId: 1 });
  await db.collection('customcommands').createIndex({ guildId: 1 });
  await db.collection('globalvars').createIndex({ name: 1 });
  await db.collection('uservars').createIndex({ guildId: 1, userId: 1 });
  await db.collection('embeds').createIndex({ guildId: 1 });
  await db.collection('autoresponders').createIndex({ guildId: 1 });
  await db.collection('buttonresponders').createIndex({ guildId: 1 });
  await db.collection('reactiontriggers').createIndex({ guildId: 1 });
  await db.collection('polls').createIndex({ guildId: 1 });
  await db.collection('reactionroles').createIndex({ guildId: 1 });
  await db.collection('reminders').createIndex({ guildId: 1 });
  await db.collection('modlogs').createIndex({ guildId: 1 });
  await db.collection('cooldowns').createIndex({ key: 1 });
  await db.collection('levels').createIndex({ guildId: 1, userId: 1 });
  await db.collection('levels').createIndex({ guildId: 1, 'data.level': -1, 'data.xp': -1, userId: 1 });
  await db.collection('levels').createIndex({ userId: 1, 'data.level': -1, 'data.xp': -1 });
  await db.collection('levelsettings').createIndex({ guildId: 1 });
  await db.collection('levelsettings').createIndex({ 'data.enabled': 1 });
  await db.collection('levelrewards').createIndex({ guildId: 1 });
  await db.collection('trusted').createIndex({ guildId: 1 });
  await db.collection('serversettings').createIndex({ guildId: 1 });
  await db.collection('tagreps').createIndex({ guildId: 1 });
  await db.collection('curlists').createIndex({ guildId: 1, name: 1 });
  await db.collection('global_curlists').createIndex({ name: 1 });
  await db.collection('bumpcooldowns').createIndex({ key: 1 });
  await db.collection('bumpreminders').createIndex({ guildId: 1, serviceKey: 1 });
  await db.collection('bumplinks').createIndex({ guildId: 1, serviceKey: 1 });
  await db.collection('notes').createIndex({ guildId: 1, channelId: 1 });
  await db.collection('giveaways').createIndex({ guildId: 1, id: 1 });
  await db.collection('active_giveaways').createIndex({ guildId: 1, messageId: 1 });
  await db.collection('crmMenus').createIndex({ channelId: 1 });
  await db.collection('crmMenus').createIndex({ channelId: 1, messageId: 1 });
  await db.collection('revivecooldowns').createIndex({ key: 1 });
  await db.collection('revivemessages').createIndex({ messageId: 1 });
  await db.collection('botProfiles').createIndex({ guildId: 1 });
  await db.collection('autothreads').createIndex({ guildId: 1, channelId: 1 }, { unique: true });
    
  return db;
}

function getCollection(name) {
  return db.collection(name);
}

// Divembs
async function getDivembs(guildId) {
  const doc = await getCollection('divembs').findOne({ guildId });
  return doc?.data || {};
}

async function getDivemb(guildId, name) {
  const doc = await getCollection('divembs').findOne({ guildId });
  return doc?.data?.[name] || null;
}

async function saveDivemb(guildId, name, data) {
  await getCollection('divembs').updateOne({ guildId }, { $set: { [`data.${name}`]: data } }, { upsert: true });
}

async function deleteDivemb(guildId, name) {
  await getCollection('divembs').updateOne({ guildId }, { $unset: { [`data.${name}`]: 1 } });
}

// Custom Commands
async function getCustomCommands(guildId) {
  const doc = await getCollection('customcommands').findOne({ guildId });
  return doc?.data || {};
}

async function getCustomCommand(guildId, name) {
  const doc = await getCollection('customcommands').findOne({ guildId });
  return doc?.data?.[name] || null;
}

async function saveCustomCommand(guildId, name, data) {
  await getCollection('customcommands').updateOne({ guildId }, { $set: { [`data.${name}`]: data } }, { upsert: true });
}

async function deleteCustomCommand(guildId, name) {
  await getCollection('customcommands').updateOne({ guildId }, { $unset: { [`data.${name}`]: 1 } });
}

// Global Variables
async function getGlobalVar(varName) {
  const doc = await getCollection('globalvars').findOne({ name: varName });
  return doc?.value || null;
}

async function setGlobalVar(varName, value) {
  await getCollection('globalvars').updateOne({ name: varName }, { $set: { value } }, { upsert: true });
}

async function getGlobalVars() {
  const docs = await getCollection('globalvars').find({}).toArray();
  const result = {};
  docs.forEach(d => result[d.name] = d.value);
  return result;
}

async function deleteGlobalVar(varName) {
  await getCollection('globalvars').deleteOne({ name: varName });
}

// User Variables
async function getUserVar(guildId, userId, varName) {
  const doc = await getCollection('uservars').findOne({ guildId, userId });
  return doc?.data?.[varName] || null;
}

async function setUserVar(guildId, userId, varName, value) {
  await getCollection('uservars').updateOne({ guildId, userId }, { $set: { [`data.${varName}`]: value } }, { upsert: true });
}

async function getAllUserVars(guildId, userId) {
  const doc = await getCollection('uservars').findOne({ guildId, userId });
  return doc?.data || {};
}

async function deleteUserVar(guildId, userId, varName) {
  await getCollection('uservars').updateOne({ guildId, userId }, { $unset: { [`data.${varName}`]: 1 } });
}

// Embeds
async function getEmbeds(guildId) {
  const doc = await getCollection('embeds').findOne({ guildId });
  return doc?.data || {};
}

async function getEmbed(guildId, name) {
  const doc = await getCollection('embeds').findOne({ guildId });
  return doc?.data?.[name] || null;
}

async function saveEmbed(guildId, name, data) {
  await getCollection('embeds').updateOne({ guildId }, { $set: { [`data.${name}`]: data } }, { upsert: true });
}

async function deleteEmbed(guildId, name) {
  await getCollection('embeds').updateOne({ guildId }, { $unset: { [`data.${name}`]: 1 } });
}

// Autoresponders
async function getAutoresponders(guildId) {
  const doc = await getCollection('autoresponders').findOne({ guildId });
  return doc?.data || {};
}

async function saveAutoresponder(guildId, trigger, data) {
  await getCollection('autoresponders').updateOne({ guildId }, { $set: { [`data.${trigger}`]: data } }, { upsert: true });
}

async function deleteAutoresponder(guildId, trigger) {
  await getCollection('autoresponders').updateOne({ guildId }, { $unset: { [`data.${trigger}`]: 1 } });
}

// Button Responders
async function getButtonResponders(guildId) {
  const doc = await getCollection('buttonresponders').findOne({ guildId });
  return doc?.data || {};
}

async function getButtonResponder(guildId, name) {
  const doc = await getCollection('buttonresponders').findOne({ guildId });
  return doc?.data?.[name] || null;
}

async function saveButtonResponder(guildId, name, data) {
  await getCollection('buttonresponders').updateOne({ guildId }, { $set: { [`data.${name}`]: data } }, { upsert: true });
}

async function deleteButtonResponder(guildId, name) {
  await getCollection('buttonresponders').updateOne({ guildId }, { $unset: { [`data.${name}`]: 1 } });
}

// Reaction Triggers
async function getReactionTriggers(guildId) {
  const doc = await getCollection('reactiontriggers').findOne({ guildId });
  return doc?.data || {};
}

async function getReactionTrigger(guildId, msgId, emoji) {
  const doc = await getCollection('reactiontriggers').findOne({ guildId });
  return doc?.data?.[`${msgId}:${emoji}`] || null;
}

async function saveReactionTrigger(guildId, msgId, emoji, data) {
  await getCollection('reactiontriggers').updateOne({ guildId }, { $set: { [`data.${msgId}:${emoji}`]: data } }, { upsert: true });
}

async function deleteReactionTrigger(guildId, msgId, emoji) {
  await getCollection('reactiontriggers').updateOne({ guildId }, { $unset: { [`data.${msgId}:${emoji}`]: 1 } });
}

// Polls
async function savePoll(guildId, msgId, data) {
  await getCollection('polls').updateOne({ guildId }, { $set: { [`data.${msgId}`]: data } }, { upsert: true });
}

async function getPoll(guildId, msgId) {
  const doc = await getCollection('polls').findOne({ guildId });
  return doc?.data?.[msgId] || null;
}

// Reaction Roles
async function saveReactionRole(guildId, msgId, emoji, roleId) {
  await getCollection('reactionroles').updateOne({ guildId }, { $set: { [`data.${msgId}:${emoji}`]: roleId } }, { upsert: true });
}

async function getReactionRole(guildId, msgId, emoji) {
  const doc = await getCollection('reactionroles').findOne({ guildId });
  return doc?.data?.[`${msgId}:${emoji}`] || null;
}

async function getReactionRoles(guildId) {
  const doc = await getCollection('reactionroles').findOne({ guildId });
  return doc?.data || {};
}

async function deleteReactionRole(guildId, msgId, emoji) {
  await getCollection('reactionroles').updateOne({ guildId }, { $unset: { [`data.${msgId}:${emoji}`]: 1 } });
}

// Reminders
async function getReminders() {
  const doc = await getCollection('reminders').findOne({ guildId: 'global' });
  return doc?.data || {};
}

async function saveReminders(reminders) {
  await getCollection('reminders').updateOne({ guildId: 'global' }, { $set: { data: reminders } }, { upsert: true });
}

// Mod Logs
async function addModLog(guildId, entry) {
  const coll = getCollection('modlogs');
  const doc = await coll.findOne({ guildId });
  const ids = (doc?.data || []).map(l => l.id);
  const id = (ids.length ? Math.max(...ids) : 0) + 1;
  await coll.updateOne({ guildId }, { $push: { data: { id, timestamp: Date.now(), ...entry } } }, { upsert: true });
}

async function getUserModLogs(guildId, userId) {
  const doc = await getCollection('modlogs').findOne({ guildId });
  return (doc?.data || []).filter(l => l.userId === userId);
}

// Cooldowns
async function getCooldown(guildId, userId, trigger) {
  const doc = await getCollection('cooldowns').findOne({ key: `${guildId}:${userId}:${trigger}` });
  return doc?.timestamp || null;
}

async function setCooldown(guildId, userId, trigger, timestamp) {
  await getCollection('cooldowns').updateOne({ key: `${guildId}:${userId}:${trigger}` }, { $set: { timestamp } }, { upsert: true });
}

// Levels
function xpForLevel(level) { return 200 + 50 * level + 7 * level * level; }

// Per-message reads of these are on the hot path; they change rarely.
const LEVEL_SETTINGS_TTL_MS = 15000;
const LEVEL_REWARDS_TTL_MS = 60000;
const LEVEL_GUILDS_TTL_MS = 60000;
const _levelSettingsCache = new Map();
const _levelRewardsCache = new Map();
let _levelGuildsCache = { at: 0, ids: [] };

async function getLevelUser(guildId, userId) {
  const doc = await getCollection('levels').findOne({ guildId, userId });
  return doc?.data || { level: 0, xp: 0, messages: 0 };
}

async function setLevelUser(guildId, userId, data) {
  await getCollection('levels').updateOne({ guildId, userId }, { $set: { data } }, { upsert: true });
}

async function getLevelSettings(guildId) {
  const hit = _levelSettingsCache.get(guildId);
  if (hit && Date.now() - hit.at < LEVEL_SETTINGS_TTL_MS) return hit.data;
  const doc = await getCollection('levelsettings').findOne({ guildId });
  const data = doc?.data || {};
  _levelSettingsCache.set(guildId, { at: Date.now(), data });
  return data;
}

async function setLevelSettings(guildId, update) {
  const set = {};
  for (const [key, value] of Object.entries(update)) {
    if (value !== undefined) set[`data.${key}`] = value;
  }
  if (Object.keys(set).length) {
    await getCollection('levelsettings').updateOne({ guildId }, { $set: set }, { upsert: true });
    _levelSettingsCache.delete(guildId);
    _levelGuildsCache = { at: 0, ids: [] };
  }
}

// Guilds with leveling enabled. Cached so global ranks don't rescan settings.
async function getEnabledLevelGuildIds() {
  if (Date.now() - _levelGuildsCache.at < LEVEL_GUILDS_TTL_MS) return _levelGuildsCache.ids;
  const docs = await getCollection('levelsettings')
    .find({ 'data.enabled': true }, { projection: { guildId: 1 } })
    .toArray();
  const ids = docs.map(d => d.guildId);
  _levelGuildsCache = { at: Date.now(), ids };
  return ids;
}

// Everything ranked strictly above `level`/`xp` in `scope` (a guild filter).
// Ties break on userId so ranks stay distinct and stable across calls.
function aboveFilter(scope, level, xp, userId) {
  return {
    ...scope,
    $or: [
      { 'data.level': { $gt: level } },
      { 'data.level': level, 'data.xp': { $gt: xp } },
      { 'data.level': level, 'data.xp': xp, userId: { $lt: userId } },
    ],
  };
}

// Rank via countDocuments instead of loading + sorting the whole ladder.
async function getLevelRank(guildId, userId) {
  const data = await getLevelUser(guildId, userId);
  const ahead = await getCollection('levels')
    .countDocuments(aboveFilter({ guildId }, data.level || 0, data.xp || 0, userId));
  return ahead + 1;
}

async function getGlobalLevelRank(userId) {
  const ids = await getEnabledLevelGuildIds();
  if (!ids.length) return 0;
  // A user can appear in many guilds; their best entry is the one the old
  // findIndex picked (list is sorted level desc, xp desc).
  const top = await getCollection('levels')
    .find({ userId, guildId: { $in: ids } })
    .sort({ 'data.level': -1, 'data.xp': -1 })
    .limit(1)
    .toArray();
  if (!top.length) return 0;
  const level = top[0].data?.level || 0;
  const xp = top[0].data?.xp || 0;
  const ahead = await getCollection('levels')
    .countDocuments(aboveFilter({ guildId: { $in: ids } }, level, xp, userId));
  return ahead + 1;
}

const LEADERBOARD_LIMIT = 200; // pagination caps at 10 pages of 10

async function getLevelLeaderboard(guildId, limit = LEADERBOARD_LIMIT) {
  const docs = await getCollection('levels')
    .find({ guildId })
    .sort({ 'data.level': -1, 'data.xp': -1, userId: 1 })
    .limit(limit)
    .toArray();
  return docs.map(d => ({ userId: d.userId, ...(d.data || { level: 0, xp: 0, messages: 0 }) }));
}

async function getGlobalLevelLeaderboard(limit = LEADERBOARD_LIMIT) {
  const ids = await getEnabledLevelGuildIds();
  if (!ids.length) return [];
  const docs = await getCollection('levels')
    .find({ guildId: { $in: ids } })
    .sort({ 'data.level': -1, 'data.xp': -1, userId: 1 })
    .limit(limit)
    .toArray();
  return docs.map(d => ({ userId: d.userId, guildId: d.guildId, ...(d.data || { level: 0, xp: 0, messages: 0 }) }));
}

// Level rewards (setrewards / perks)
async function getLevelRewards(guildId) {
  const hit = _levelRewardsCache.get(guildId);
  if (hit && Date.now() - hit.at < LEVEL_REWARDS_TTL_MS) return hit.data;
  const doc = await getCollection('levelrewards').findOne({ guildId });
  const data = doc?.data || {};
  _levelRewardsCache.set(guildId, { at: Date.now(), data });
  return data;
}

async function setLevelReward(guildId, level, reward) {
  await getCollection('levelrewards').updateOne({ guildId }, { $set: { [`data.${level}`]: reward } }, { upsert: true });
  _levelRewardsCache.delete(guildId);
}

async function deleteLevelReward(guildId, level) {
  await getCollection('levelrewards').updateOne({ guildId }, { $unset: { [`data.${level}`]: 1 } });
  _levelRewardsCache.delete(guildId);
}

// Server Settings
async function getServerSettings(guildId) {
  const doc = await getCollection('serversettings').findOne({ guildId });
  return doc?.data || {};
}

async function setServerSetting(guildId, key, value) {
  await getCollection('serversettings').updateOne({ guildId }, { $set: { [`data.${key}`]: value } }, { upsert: true });
}

// ── Tag Rep ─────────────────────────────────────────────────────────────
// Stores per-server tag rep config: { guildId, tag, channel, roleId, messagecontent, enabled }
async function getTagrepConfig(guildId) {
  const doc = await getCollection('tagreps').findOne({ guildId });
  return doc || null;
}

async function setTagrepConfig(guildId, key, value) {
  await getCollection('tagreps').updateOne(
    { guildId },
    { $set: { guildId, [key]: value } },
    { upsert: true }
  );
}

async function getPrefix(guildId) {
  const doc = await getCollection('serversettings').findOne({ guildId });
  return doc?.prefix || null;
}

async function setPrefix(guildId, prefix) {
  await getCollection('serversettings').updateOne({ guildId }, { $set: { prefix } }, { upsert: true });
}

// Trusted
async function isTrusted(guildId, userId) {
  const doc = await getCollection('trusted').findOne({ guildId });
  return !!(doc?.data?.[userId]);
}

async function setTrusted(guildId, userId, value) {
  await getCollection('trusted').updateOne({ guildId }, { $set: { [`data.${userId}`]: value } }, { upsert: true });
}

// CurLists
async function getCurList(guildId, name) {
  const doc = await getCollection('curlists').findOne({ guildId, name });
  return doc ? { name: doc.name, elements: doc.elements || [] } : null;
}

async function saveCurList(guildId, name, elements) {
  await getCollection('curlists').updateOne(
    { guildId, name },
    { $set: { elements, updatedAt: Date.now() } },
    { upsert: true }
  );
}

async function addCurListElements(guildId, name, newElements) {
  await getCollection('curlists').updateOne(
    { guildId, name },
    { $push: { elements: { $each: newElements } } },
    { upsert: true }
  );
}

// Global CurLists (for GADD)
const GLOBAL_TRUSTED_IDS = ['1439442692269408306', '1486469966332170392', '594911859254100029', '1411613435543945361']; // Add globally trusted user IDs here

function isGloballyTrusted(userId) {
  return GLOBAL_TRUSTED_IDS.includes(userId);
}

async function getGlobalCurList(name) {
  const doc = await getCollection('global_curlists').findOne({ name });
  return doc ? { name: doc.name, elements: doc.elements || [] } : null;
}

async function saveGlobalCurList(name, elements) {
  await getCollection('global_curlists').updateOne(
    { name },
    { $set: { elements, updatedAt: Date.now() } },
    { upsert: true }
  );
}

async function addGlobalCurListElements(name, newElements) {
  await getCollection('global_curlists').updateOne(
    { name },
    { $push: { elements: { $each: newElements } } },
    { upsert: true }
  );
}

async function getAllGlobalCurLists() {
  const docs = await getCollection('global_curlists').find({}).toArray();
  return docs.map(doc => ({ name: doc.name, elements: doc.elements || [] }));
}

// Pending Sends
async function getPendingSends() {
  const docs = await getCollection('pending_sends').find({}).toArray();
  return docs;
}

async function deletePendingSend(guildId, name) {
  await getCollection('pending_sends').deleteOne({ guildId, name });
}

// Channels
async function getChannels(guildId) {
  const doc = await getCollection('channels').findOne({ guildId });
  return doc?.channels || [];
}

// Bump Reminder System
async function getBumpCooldown(guildId, serviceKey) {
  const doc = await getCollection('bumpcooldowns').findOne({ key: `${guildId}:${serviceKey}` });
  return doc?.timestamp || null;
}

async function setBumpCooldown(guildId, serviceKey, timestamp) {
  await getCollection('bumpcooldowns').updateOne(
    { key: `${guildId}:${serviceKey}` },
    { $set: { timestamp } },
    { upsert: true }
  );
}

async function setBumpUser(guildId, serviceKey, userId) {
  await getCollection('bumpcooldowns').updateOne(
    { key: `${guildId}:${serviceKey}` },
    { $set: { userId } },
    { upsert: true }
  );
}

async function getBumpUser(guildId, serviceKey) {
  const doc = await getCollection('bumpcooldowns').findOne({ key: `${guildId}:${serviceKey}` });
  return doc?.userId || null;
}

async function deleteBumpUser(guildId, serviceKey) {
  await getCollection('bumpcooldowns').updateOne(
    { key: `${guildId}:${serviceKey}` },
    { $unset: { userId: 1 } }
  );
}

async function saveBumpReminder(data) {
  await getCollection('bumpreminders').updateOne(
    { guildId: data.guildId, serviceKey: data.serviceKey },
    { $set: data },
    { upsert: true }
  );
}

async function getPendingBumpReminders() {
  return await getCollection('bumpreminders').find({}).toArray();
}

async function deleteBumpReminder(guildId, serviceKey) {
  await getCollection('bumpreminders').deleteOne({ guildId, serviceKey });
}

async function setBumpLink(guildId, serviceKey, url) {
  await getCollection('bumplinks').updateOne(
    { guildId, serviceKey },
    { $set: { url } },
    { upsert: true }
  );
}

async function deleteBumpLink(guildId, serviceKey) {
  await getCollection('bumplinks').deleteOne({ guildId, serviceKey });
}

async function getBumpLink(guildId, serviceKey) {
  const doc = await getCollection('bumplinks').findOne({ guildId, serviceKey });
  return doc?.url || null;
}

async function getAllBumpLinks(guildId) {
  const docs = await getCollection('bumplinks').find({ guildId }).toArray();
  const result = {};
  for (const doc of docs) result[doc.serviceKey] = doc.url;
  return result;
}

// ── Revive Cooldown & Message Mapping ──────────────────────────────────
async function getReviveCooldown(guildId, type) {
  const doc = await getCollection('revivecooldowns').findOne({ key: guildId + ':' + type });
  return doc?.timestamp || null;
}

async function setReviveCooldown(guildId, type, timestamp) {
  await getCollection('revivecooldowns').updateOne(
    { key: guildId + ':' + type },
    { $set: { timestamp } },
    { upsert: true }
  );
}

async function saveReviveMessage(messageId, guildId, roleId, type) {
  await getCollection('revivemessages').updateOne(
    { messageId },
    { $set: { messageId, guildId, roleId, type } },
    { upsert: true }
  );
}

async function getReviveMessage(messageId) {
  return await getCollection('revivemessages').findOne({ messageId });
}

// Notes (sticky message system)
async function saveNote(guildId, channelId, data) {
  // Strip Mongo's immutable _id (findOne results carry it; $set on _id throws
  // and silently broke every sticky repost, leaving DB pointed at old ids).
  const { _id, ...rest } = data || {};
  await getCollection('notes').updateOne(
    { guildId, channelId },
    { $set: { ...rest, guildId, channelId } },
    { upsert: true }
  );
}

async function getNote(guildId, channelId) {
  return await getCollection('notes').findOne({ guildId, channelId });
}

async function getAllNotes(guildId) {
  return await getCollection('notes').find({ guildId }).toArray();
}

async function deleteNote(guildId, channelId) {
  await getCollection('notes').deleteOne({ guildId, channelId });
}

// ── Giveaway Templates ────────────────────────────────────────────────
function resolveGiveawayData(doc) {
  return {
    id: doc.id || doc.data?.id || doc.title || '',
    ...(doc.data || {}),
  };
}

async function getGiveaway(guildId, id) {
  let doc = await getCollection('giveaways').findOne({ guildId, id });
  if (!doc) doc = await getCollection('giveaways').findOne({ guildId, title: id });
  return doc?.data || null;
}

async function getGiveawayById(guildId, id) {
  let doc = await getCollection('giveaways').findOne({ guildId, id });
  if (!doc) doc = await getCollection('giveaways').findOne({ guildId, title: id });
  return doc ? resolveGiveawayData(doc) : null;
}

async function saveGiveaway(guildId, id, data) {
  await getCollection('giveaways').updateOne(
    { guildId, id },
    { $set: { guildId, id, data, updatedAt: Date.now() } },
    { upsert: true }
  );
}

async function deleteGiveaway(guildId, id) {
  const result = await getCollection('giveaways').deleteOne({ guildId, id });
  if (result.deletedCount === 0) {
    await getCollection('giveaways').deleteOne({ guildId, title: id });
  }
}

async function getAllGiveaways(guildId) {
  const docs = await getCollection('giveaways').find({ guildId }).toArray();
  return docs.map(d => resolveGiveawayData(d));
}

// ── Active Giveaways ─────────────────────────────────────────────────
async function saveActiveGiveaway(data) {
  await getCollection('active_giveaways').updateOne(
    { guildId: data.guildId, messageId: data.messageId },
    { $set: data },
    { upsert: true }
  );
}

async function getActiveGiveaway(guildId, messageId) {
  return await getCollection('active_giveaways').findOne({ guildId, messageId });
}

async function getAllActiveGiveaways() {
  return await getCollection('active_giveaways').find({}).toArray();
}

async function getActiveGiveawaysByGuild(guildId) {
  return await getCollection('active_giveaways').find({ guildId, ended: { $ne: true } }).toArray();
}

async function deleteActiveGiveaway(guildId, messageId) {
  await getCollection('active_giveaways').deleteOne({ guildId, messageId });
}

async function claimGiveawayEnd(guildId, messageId) {
  const result = await getCollection('active_giveaways').findOneAndUpdate(
    { guildId, messageId, ended: { $ne: true } },
    { $set: { ended: true } },
    { returnDocument: 'before' }
  );
  return result;
}

async function addGiveawayEntrant(guildId, messageId, userId) {
  const existing = await getCollection('active_giveaways').findOne(
    { guildId, messageId, entrants: userId }
  );
  if (existing) return false;
  await getCollection('active_giveaways').updateOne(
    { guildId, messageId },
    { $addToSet: { entrants: userId } }
  );
  return true;
}

async function removeGiveawayEntrant(guildId, messageId, userId) {
  const result = await getCollection('active_giveaways').updateOne(
    { guildId, messageId },
    { $pull: { entrants: userId } }
  );
  return result.modifiedCount > 0;
}

async function removeUserFromAllGiveaways(guildId, userId) {
  const result = await getCollection('active_giveaways').updateMany(
    { guildId, ended: { $ne: true } },
    { $pull: { entrants: userId } }
  );
  return result.modifiedCount;
}

// ── AutoThread (auto-create threads per channel) ────────────────────────
async function getAutoThreadChannels(guildId) {
  const docs = await getCollection('autothreads').find({ guildId }).toArray();
  return docs.map(d => d.channelId);
}

async function isAutoThreadChannel(guildId, channelId) {
  const doc = await getCollection('autothreads').findOne({ guildId, channelId });
  return !!doc;
}

async function addAutoThreadChannel(guildId, channelId) {
  await getCollection('autothreads').updateOne(
    { guildId, channelId },
    { $set: { guildId, channelId, enabledAt: Date.now() } },
    { upsert: true }
  );
}

async function removeAutoThreadChannel(guildId, channelId) {
  await getCollection('autothreads').deleteOne({ guildId, channelId });
}

async function toggleAutoThreadChannel(guildId, channelId) {
  const existing = await getCollection('autothreads').findOne({ guildId, channelId });
  if (existing) {
    await getCollection('autothreads').deleteOne({ guildId, channelId });
    return false;
  }
  await getCollection('autothreads').updateOne(
    { guildId, channelId },
    { $set: { guildId, channelId, enabledAt: Date.now() } },
    { upsert: true }
  );
  return true;
}

// ── Bot Profiles (per-server) ───────────────────────────────────────────
async function getBotProfile(guildId) {
  const doc = await getCollection('botProfiles').findOne({ guildId });
  return doc ? {
    displayName: doc.displayName || null,
    avatar: doc.avatar || null,
    banner: doc.banner || null,
    about: doc.about || null,
  } : null;
}

async function saveBotProfile(guildId, profile) {
  await getCollection('botProfiles').updateOne(
    { guildId },
    { $set: { guildId, ...profile, updatedAt: Date.now() } },
    { upsert: true }
  );
}

// Legacy loadDB/saveDB shims for code not yet migrated from file-based storage
async function loadDB(collectionName) {
  const docs = await getCollection(collectionName).find({}).toArray();
  const result = {};
  for (const doc of docs) {
    result[doc.guildId] = doc.data || {};
  }
  return result;
}

async function saveDB(collectionName, data) {
  for (const [guildId, guildData] of Object.entries(data)) {
    await getCollection(collectionName).updateOne(
      { guildId },
      { $set: { data: guildData } },
      { upsert: true }
    );
  }
}

// ── CRM Menu Config ────────────────────────────────────────────────────────
async function saveCRMMenu(config) {
  await getCollection('crmMenus').updateOne(
    { _id: config.customId },
    { $set: config },
    { upsert: true }
  );
}

async function getCRMMenu(customId) {
  return await getCollection('crmMenus').findOne({ _id: customId });
}

async function getCRMMenuByMessage(channelId, messageId) {
  return await getCollection('crmMenus').findOne({ channelId, messageId });
}

async function getCRMMenusByChannel(channelId) {
  return await getCollection('crmMenus').find({ channelId }).toArray();
}

async function deleteCRMMenu(customId) {
  await getCollection('crmMenus').deleteOne({ _id: customId });
}

module.exports = {
  connectDB,
  getDivembs, getDivemb, saveDivemb, deleteDivemb,
  getCustomCommands, getCustomCommand, saveCustomCommand, deleteCustomCommand,
  getGlobalVar, setGlobalVar, getGlobalVars, deleteGlobalVar,
  getUserVar, setUserVar, getAllUserVars, deleteUserVar,
  getEmbeds, getEmbed, saveEmbed, deleteEmbed,
  getAutoresponders, saveAutoresponder, deleteAutoresponder,
  getButtonResponders, getButtonResponder, saveButtonResponder, deleteButtonResponder,
  getReactionTriggers, getReactionTrigger, saveReactionTrigger, deleteReactionTrigger,
  savePoll, getPoll,
  saveReactionRole, getReactionRole, getReactionRoles, deleteReactionRole,
  getReminders, saveReminders,
  addModLog, getUserModLogs,
  getCooldown, setCooldown,
  xpForLevel, getLevelUser, setLevelUser, getLevelSettings, setLevelSettings, getLevelLeaderboard,
  getGlobalLevelLeaderboard, getLevelRewards, setLevelReward, deleteLevelReward,
  getLevelRank, getGlobalLevelRank, getEnabledLevelGuildIds,
  getServerSettings, setServerSetting, getPrefix, setPrefix,
  getTagrepConfig, setTagrepConfig,
  isTrusted, setTrusted,
  getPendingSends, deletePendingSend,
  getBumpCooldown, setBumpCooldown,
  setBumpUser, getBumpUser, deleteBumpUser,
  saveBumpReminder, getPendingBumpReminders, deleteBumpReminder,
  setBumpLink, deleteBumpLink, getBumpLink, getAllBumpLinks,
  saveNote, getNote, getAllNotes, deleteNote,
  getGiveaway, getGiveawayById, saveGiveaway, deleteGiveaway, getAllGiveaways,
  saveActiveGiveaway, getActiveGiveaway, getAllActiveGiveaways, getActiveGiveawaysByGuild, deleteActiveGiveaway, claimGiveawayEnd,
  addGiveawayEntrant, removeGiveawayEntrant, removeUserFromAllGiveaways,
  getChannels, loadDB, saveDB,
  getCollection,
  getCurList, saveCurList, addCurListElements,
  isGloballyTrusted, getGlobalCurList, saveGlobalCurList, addGlobalCurListElements, getAllGlobalCurLists,
  saveCRMMenu, getCRMMenu, getCRMMenuByMessage, getCRMMenusByChannel, deleteCRMMenu,
  getReviveCooldown, setReviveCooldown, saveReviveMessage, getReviveMessage,
  getAutoThreadChannels, isAutoThreadChannel, addAutoThreadChannel, removeAutoThreadChannel, toggleAutoThreadChannel,
  getBotProfile, saveBotProfile,
};
