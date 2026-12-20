const { handleMemberAdd } = require('../utils/tagrepMonitor');

module.exports = {
  name: 'guildMemberAdd',
  async execute(member, client) {
    await handleMemberAdd(member).catch(() => {});
  },
};
