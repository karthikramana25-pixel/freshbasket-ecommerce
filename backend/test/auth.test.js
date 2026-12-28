import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import session from 'express-session';
import { createApp } from '../src/app.js';

function createFakePool() {
  const users = new Map();
  const byEmail = new Map();
  return {
    async query(sql, values = []) {
      if (sql.includes('INSERT INTO users')) {
        const [name, email, phone, passwordHash] = values;
        if (byEmail.has(email)) {
          const error = new Error('duplicate email');
          error.code = '23505';
          error.constraint = 'users_email_key';
          throw error;
        }
        const row = { id: randomBytes(16).toString('hex'), name, email, phone, password_hash: passwordHash, role: 'customer', is_active: true };
        users.set(row.id, row);
        byEmail.set(email, row);
        return { rows: [{ id: row.id, name, email, phone, role: row.role }] };
      }
      if (sql.includes('FROM users WHERE email = $1')) {
        const user = byEmail.get(values[0]);
        return { rows: user ? [user] : [] };
      }
      if (sql.includes('FROM users WHERE id = $1')) {
        const user = users.get(values[0]);
        return { rows: user?.is_active ? [{ id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role }] : [] };
      }
      throw new Error(`Unexpected auth SQL: ${sql}`);
    },
    getUserByEmail(email) { return byEmail.get(email); },
  };
}

test('cookie authentication supports registration, duplicate prevention, login, me, logout, CSRF, and rate limiting', async () => {
  const fakePool = createFakePool();
  const app = createApp({
    databasePool: fakePool,
    sessionStore: new session.MemoryStore(),
    sessionSecret: randomBytes(32).toString('hex'),
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const getCsrf = async (cookie) => {
    const response = await fetch(`${baseUrl}/api/auth/csrf`, { headers: cookie ? { Cookie: cookie } : {} });
    const data = await response.json();
    return { token: data.data.csrfToken, cookie: response.headers.get('set-cookie')?.split(';')[0] || cookie, setCookie: response.headers.get('set-cookie') };
  };
  const post = (path, body, auth, extraHeaders = {}) => fetch(`${baseUrl}/api/auth/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(auth?.token ? { 'X-CSRF-Token': auth.token } : {}),
      ...(auth?.cookie ? { Cookie: auth.cookie } : {}),
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });

  try {
    assert.equal((await fetch(`${baseUrl}/api/auth/me`)).status, 401);
    const csrfless = await post('login', { email: 'shopper@example.test', password: 'nope' });
    assert.equal(csrfless.status, 403);

    let auth = await getCsrf();
    const registered = await post('register', {
      name: 'FreshBasket Customer',
      email: 'shopper@example.test',
      phone: null,
      password: 'CorrectHorseBattery123!',
    }, auth);
    assert.equal(registered.status, 201);
    const registerResult = (await registered.json()).data;
    assert.equal(registerResult.user.email, 'shopper@example.test');
    assert.match(fakePool.getUserByEmail('shopper@example.test').password_hash, /^\$argon2id\$/);
    assert.notEqual(fakePool.getUserByEmail('shopper@example.test').password_hash, 'CorrectHorseBattery123!');
    assert.equal(Object.hasOwn(registerResult.user, 'password_hash'), false);
    assert.equal(Object.hasOwn(registerResult.user, 'passwordHash'), false);
    assert.match(registered.headers.get('set-cookie'), /HttpOnly/i);
    assert.match(registered.headers.get('set-cookie'), /SameSite=Lax/i);
    auth = { cookie: registered.headers.get('set-cookie').split(';')[0], token: registerResult.csrfToken };

    const duplicate = await post('register', {
      name: 'Another Customer', email: 'SHOPPER@example.test', password: 'CorrectHorseBattery123!',
    }, auth);
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).error.code, 'EMAIL_ALREADY_REGISTERED');

    const badPassword = await post('login', { email: 'shopper@example.test', password: 'wrong-password' }, auth);
    const badPasswordPayload = await badPassword.json();
    assert.equal(badPassword.status, 401);
    assert.equal(badPasswordPayload.error.code, 'INVALID_CREDENTIALS');
    const unknownEmail = await post('login', { email: 'unknown@example.test', password: 'wrong-password' }, auth);
    const unknownEmailPayload = await unknownEmail.json();
    assert.equal(unknownEmail.status, 401);
    assert.equal(unknownEmailPayload.error.message, badPasswordPayload.error.message);

    const loggedIn = await post('login', { email: 'SHOPPER@example.test', password: 'CorrectHorseBattery123!' }, auth);
    assert.equal(loggedIn.status, 200);
    const loginData = (await loggedIn.json()).data;
    auth = { cookie: loggedIn.headers.get('set-cookie').split(';')[0], token: loginData.csrfToken };
    const current = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: auth.cookie } });
    assert.equal(current.status, 200, 'the store resolves the same session in a separate request');
    assert.equal((await current.json()).data.user.id, loginData.user.id);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      assert.equal((await post('login', { email: 'unknown@example.test', password: 'wrong-password' }, auth, { 'X-Forwarded-For': '203.0.113.44' })).status, 401);
    }
    const limited = await post('login', { email: 'unknown@example.test', password: 'wrong-password' }, auth, { 'X-Forwarded-For': '203.0.113.44' });
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).error.code, 'LOGIN_RATE_LIMITED');

    const logout = await post('logout', {}, auth);
    assert.equal(logout.status, 200);
    assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: auth.cookie } })).status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
