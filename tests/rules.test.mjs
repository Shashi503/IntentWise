// Run against the local suite with --project demo-intentwise --only auth,database.
// No production hosts, API keys, or real identities are used.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

const authBase = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:';
const namespace = 'demo-intentwise-default-rtdb';
const empty = JSON.stringify({ version: 1, blocks: [], categories: [], tasks: [] });

async function signIn(provider = 'google.com', sub = randomUUID()) {
  const method = provider === 'google.com' ? 'signInWithIdp' : 'signUp';
  const email = sub + '@example.test';
  const body = { returnSecureToken: true };
  if (provider === 'google.com') {
    body.requestUri = 'http://localhost';
    body.postBody = new URLSearchParams({
      providerId: provider,
      id_token: JSON.stringify({ sub, email, email_verified: true })
    }).toString();
  } else if (provider === 'password') {
    Object.assign(body, { email, password: randomUUID() });
  }
  const result = await fetch(authBase + method + '?key=demo-key', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const user = await result.json();
  assert.ok(result.ok, user.error?.message);
  assert.ok(user.localId && user.idToken);
  const claims = JSON.parse(Buffer.from(user.idToken.split('.')[1], 'base64url'));
  assert.equal(claims.aud, 'demo-intentwise');
  assert.equal(claims.firebase.sign_in_provider, provider);
  return user;
}

async function request(user, path, method = 'GET', value) {
  const url = new URL('http://127.0.0.1:9000/' + path + '.json');
  url.searchParams.set('ns', namespace);
  if (user) url.searchParams.set('auth', user.idToken);
  const response = await fetch(url, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value)
  });
  const data = await response.json();
  return { status: response.status, data };
}

async function denied(...args) {
  const { status, data } = await request(...args);
  assert.ok([401, 403].includes(status), 'Expected access denial, received HTTP ' + status);
  assert.match(data.error, /permission denied/i);
}

test('same Google account on two devices shares one private journal', async () => {
  const sub = randomUUID();
  const laptop = await signIn('google.com', sub);
  const phone = await signIn('google.com', sub);
  assert.equal(laptop.localId, phone.localId);
  const path = 'journals/' + laptop.localId;
  assert.equal((await request(laptop, path, 'PUT', empty)).status, 200);
  assert.equal((await request(phone, path)).data, empty);
  const other = await signIn();
  for (const user of [null, other]) {
    await denied(user, path);
    await denied(user, path, 'PUT', empty);
    await denied(user, path, 'DELETE');
  }
  await denied(laptop, 'journals');
  await denied(laptop, 'journals', 'PUT', { [laptop.localId]: empty });
  await denied(laptop, 'public', 'PUT', empty);
  assert.equal((await request(laptop, path)).data, empty);
  assert.equal((await request(phone, path, 'DELETE')).status, 200);
  assert.deepEqual(await request(laptop, path), { status: 200, data: null });
});

test('anonymous and password identities cannot access even their own UID', async () => {
  for (const provider of ['anonymous', 'password']) {
    const user = await signIn(provider);
    const path = 'journals/' + user.localId;
    await denied(user, path);
    await denied(user, path, 'PUT', empty);
  }
});

test('only bounded snapshot strings may be stored, even by the owner', async () => {
  const owner = await signIn();
  const path = 'journals/' + owner.localId;
  for (const value of [true, 3, { version: 1 }, '', 'bad', '{}']) {
    await denied(owner, path, 'PUT', value);
  }
  await denied(owner, path + '/child', 'PUT', empty);
  const prefix = '{"version":1,"text":"';
  const suffix = '"}';
  const value = prefix + 'x'.repeat(2_000_000 - prefix.length - suffix.length) + suffix;
  assert.equal((await request(owner, path, 'PUT', value)).status, 200);
  await denied(owner, path, 'PUT', value.replace('x', 'xx'));
  assert.equal((await request(owner, path)).data.length, 2_000_000);
  assert.equal((await request(owner, path, 'DELETE')).status, 200);
});
