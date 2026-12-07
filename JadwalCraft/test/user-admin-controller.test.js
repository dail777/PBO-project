const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const UserController = require('../src/controllers/UserController');
const User = require('../src/models/User');
const Session = require('../src/models/Session');

test('admin user listing includes notification summary and pagination', async () => {
  const originalListUsers = User.listUsers;
  const originalAdminSummary = User.adminSummary;
  let response;
  try {
    User.listUsers = async () => [{ id: 'user-1' }];
    User.adminSummary = async () => ({ totalUsers: 4, pushEnabledUsers: 2 });
    await UserController.adminList({ query: { limit: '1', offset: '0' } }, {
      json(value) { response = value; },
    });
    assert.deepEqual(response.data.summary, { totalUsers: 4, pushEnabledUsers: 2 });
    assert.deepEqual(response.data.pagination, { limit: 1, offset: 0, hasMore: true });
  } finally {
    User.listUsers = originalListUsers;
    User.adminSummary = originalAdminSummary;
  }
});

test('admin password reset hashes the password and revokes user sessions', async () => {
  const originalUpdatePassword = User.updatePassword;
  const originalRevokeAllForUser = Session.revokeAllForUser;
  let savedPasswordHash;
  let revokedUserId;
  let response;
  try {
    User.updatePassword = async (id, passwordHash) => {
      assert.equal(id, 'user-2');
      savedPasswordHash = passwordHash;
      return { id };
    };
    Session.revokeAllForUser = async (id) => { revokedUserId = id; };
    await UserController.adminChangePassword({
      params: { id: 'user-2' },
      user: { id: 'admin-1' },
      body: { newPassword: 'new-password-123' },
    }, {
      json(value) { response = value; },
    });
    assert.equal(await bcrypt.compare('new-password-123', savedPasswordHash), true);
    assert.equal(revokedUserId, 'user-2');
    assert.equal(response.success, true);
  } finally {
    User.updatePassword = originalUpdatePassword;
    Session.revokeAllForUser = originalRevokeAllForUser;
  }
});

test('admin cannot manage their own password or delete their own account from user management', async () => {
  const req = { params: { id: 'admin-1' }, user: { id: 'admin-1' }, body: { newPassword: 'new-password-123' } };
  await assert.rejects(UserController.adminChangePassword(req, {}), { status: 400 });
  await assert.rejects(UserController.adminDelete(req, {}), { status: 400 });
});
