const { handleUserUpdate } = require('../utils/tagrepMonitor');

module.exports = {
  name: 'userUpdate',
  async execute(oldUser, newUser, client) {
    await handleUserUpdate(client, oldUser, newUser).catch(() => {});
  },
};
