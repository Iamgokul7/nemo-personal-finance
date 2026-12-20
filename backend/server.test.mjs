import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';

import protocol from './intentProtocol.json' with { type: 'json' };
import { createAssistantServer, defaultGeminiModel, sanitizeAndCheckAssistantText } from './server.mjs';

const testKey = 'stub-server-credential';

async function openServer(t, options) {
  const server = createAssistantServer(options);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}${protocol.path}`;
}

function post(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function geminiReply(text, finishReason = 'STOP') {
  return Response.json({ candidates: [{ finishReason, content: { parts: [{ text }] } }] });
}

test('sends one question to Gemini and returns only a validated intent', async (t) => {
  const calls = [];
  const url = await openServer(t, {
    apiKey: testKey,
    fetchRequest: async (upstream, options) => {
      calls.push({ upstream, options });
      return geminiReply('{"intent":"spending"}');
    },
  });
  const response = await post(url, { question: '  Show my outflows  ' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { intent: 'spending' });
  assert.equal(calls.length, 1);
  const [{ upstream, options }] = calls;
  assert.equal(upstream, `https://generativelanguage.googleapis.com/v1beta/models/${defaultGeminiModel}:generateContent`);
  assert.equal(options.headers['x-goog-api-key'], testKey);
  assert.equal(options.redirect, 'error');
  const payload = JSON.parse(options.body);
  assert.deepEqual(payload.contents, [{ role: 'user', parts: [{ text: 'Show my outflows' }] }]);
  assert.equal(payload.tools, undefined);
  assert.deepEqual(payload.generationConfig.responseJsonSchema.properties.intent.enum, Object.keys(protocol.intents));
});

test('rejects wrong methods, extra financial fields and invalid or oversized questions', async (t) => {
  let calls = 0;
  const url = await openServer(t, {
    apiKey: testKey,
    fetchRequest: async () => { calls += 1; return geminiReply('{"intent":"balance"}'); },
  });
  assert.equal((await fetch(url)).status, 405);
  assert.equal((await fetch(`${url}/invalid`)).status, 404);
  const wrongType = await fetch(url, { method: 'POST', body: 'question' });
  assert.equal(wrongType.status, 415);
  for (const payload of ['{broken', { question: ' ' }, { question: 'x'.repeat(protocol.maxQuestionLength + 1) },
    { question: 'How much is left?', balance: 500 }]) {
    assert.equal((await post(url, payload)).status, 400);
  }
  assert.equal((await post(url, 'x'.repeat(5000))).status, 413);
  assert.equal(calls, 0);
});

test('missing credentials never reach Gemini', async (t) => {
  let calls = 0;
  const url = await openServer(t, { fetchRequest: async () => { calls += 1; } });
  const response = await post(url, { question: 'Show my outflows' });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'provider_unavailable' });
  assert.equal(calls, 0);
});

test('upstream errors and malformed or blocked Gemini outputs return a generic error', async (t) => {
  const replies = [
    () => new Response('private upstream details', { status: 429 }),
    () => Response.json({ candidates: [] }),
    () => geminiReply('{"intent":"budget"}', 'MAX_TOKENS'),
    () => geminiReply('{"intent":"transfer-money"}'),
    () => geminiReply('{"intent":"budget","answer":"untrusted free text"}'),
    () => geminiReply('not JSON'),
    () => { throw new Error('private upstream error'); },
  ];
  const url = await openServer(t, { apiKey: testKey, fetchRequest: async () => replies.shift()() });
  for (let remaining = replies.length; remaining > 0; remaining -= 1) {
    const response = await post(url, { question: 'Explain my budget' });
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: 'provider_unavailable' });
  }
});

test('aborts a slow upstream request and limits repeated calls', async (t) => {
  const url = await openServer(t, {
    apiKey: testKey, timeoutMs: 30, requestsPerMinute: 1,
    fetchRequest: (_, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }),
  });
  const timeout = await post(url, { question: 'Explain my budget' });
  assert.equal(timeout.status, 504);
  const limited = await post(url, { question: 'Explain my budget' });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '60');
});

async function openBase(t, options) {
  const server = createAssistantServer(options);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

test('health endpoint reports status, database, and AI configuration', async (t) => {
  const base = await openBase(t, { apiKey: testKey });
  const response = await fetch(`${base}/health`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.databaseConnected, true);
  assert.equal(body.aiConfigured, true);
  assert.equal(body.model, defaultGeminiModel);
});

test('chat endpoint returns grounded multi-turn Gemini reply after automated text check', async (t) => {
  const seen = [];
  const base = await openBase(t, {
    apiKey: testKey,
    fetchRequest: async (upstream, options) => {
      seen.push({ upstream, body: JSON.parse(options.body) });
      return geminiReply('### Summary\n**You have ₹25,000 left.**\n- Keep saving ₹10,000/mo.');
    },
  });
  const response = await post(`${base}/v1/assistant/chat`, {
    question: 'Can I afford a ₹5,000 trip?',
    history: [{ role: 'user', content: 'Hi Nemo' }, { role: 'assistant', content: 'Hello!' }],
    financialContext: { currency: 'INR', monthlyIncome: 50000, remainingBalance: 25000 },
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.checked, true);
  assert.equal(data.reply, 'Summary\nYou have ₹25,000 left.\n• Keep saving ₹10,000/mo.');
  assert.equal(seen[0].body.contents.length, 3);

  assert.equal(sanitizeAndCheckAssistantText('Leaked USER_FINANCIAL_CONTEXT').ok, false);
});

test('workspace sync enforces Firebase Bearer auth and isolates user workspaces', async (t) => {
  const base = await openBase(t, {
    apiKey: testKey,
    verifyToken: async (token) => (token === 'token-alice' ? { uid: 'uid-alice' } : token === 'token-bob' ? { uid: 'uid-bob' } : null),
  });
  assert.equal((await fetch(`${base}/v1/sync/workspace`)).status, 401);
  assert.equal((await fetch(`${base}/v1/sync/workspace`, { headers: { Authorization: 'Bearer bad' } })).status, 401);

  const putAlice = await fetch(`${base}/v1/sync/workspace`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-alice' },
    body: JSON.stringify({
      profile: { name: 'Alice' },
      incomeSources: [{ id: '1', name: 'Freelance', amountCents: 1500000, frequency: 'Monthly' }],
    }),
  });
  assert.equal(putAlice.status, 200);

  const getAlice = await fetch(`${base}/v1/sync/workspace`, { headers: { Authorization: 'Bearer token-alice' } });
  assert.equal(getAlice.status, 200);
  const aliceData = await getAlice.json();
  assert.equal(aliceData.workspace.profile.name, 'Alice');
  assert.equal(aliceData.workspace.incomeSources.length, 1);

  const getBob = await fetch(`${base}/v1/sync/workspace`, { headers: { Authorization: 'Bearer token-bob' } });
  assert.equal(getBob.status, 200);
  assert.equal((await getBob.json()).workspace, null);
});
