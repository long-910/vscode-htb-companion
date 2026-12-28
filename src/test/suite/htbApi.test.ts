import * as assert from 'assert';
import * as sinon from 'sinon';
import {
  HtbApiClient,
  HtbAuthError,
  HtbApiError,
  HtbRateLimitError,
  normalizeMachine,
  normalizeProfile,
  normalizeSherlock,
} from '../../services/htbApi.js';
import type { Logger } from '../../utils/logger.js';

const noopLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
  show: () => {},
  dispose: () => {},
};

type FetchStub = sinon.SinonStub<Parameters<typeof fetch>, ReturnType<typeof fetch>>;

function makeFetchResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

suite('HtbApiClient', function () {
  let fetchStub: FetchStub;

  setup(() => {
    fetchStub = sinon.stub(globalThis, 'fetch') as FetchStub;
  });

  teardown(() => sinon.restore());

  test('throws HtbAuthError when no token configured', async () => {
    const client = new HtbApiClient(async () => undefined, noopLogger);
    await assert.rejects(
      () => client.verifyToken(),
      (err: Error) => err.name === 'HtbAuthError',
    );
    assert.strictEqual(fetchStub.callCount, 0);
  });

  test('verifyToken returns profile on 200', async () => {
    const mockProfile = {
      id: 42,
      name: 'tester',
      rank: 'Hacker',
      points: 200,
      ownership: 30,
      subscription: 'vip',
    };
    fetchStub.resolves(makeFetchResponse({ info: mockProfile }));

    const client = new HtbApiClient(async () => 'test-token', noopLogger);
    const profile = await client.verifyToken();

    assert.strictEqual(profile.name, 'tester');
    assert.strictEqual(profile.rank, 'Hacker');
  });

  test('throws HtbAuthError on 401', async () => {
    fetchStub.resolves(makeFetchResponse({ message: 'Unauthenticated' }, 401));
    const client = new HtbApiClient(async () => 'bad-token', noopLogger);
    await assert.rejects(
      () => client.verifyToken(),
      (err: Error) => err.name === 'HtbAuthError',
    );
  });

  test('throws HtbRateLimitError on 429', async () => {
    fetchStub.resolves(makeFetchResponse({ message: 'Too Many Requests' }, 429));
    const client = new HtbApiClient(async () => 'token', noopLogger);
    await assert.rejects(
      () => client.verifyToken(),
      (err: Error) => err.name === 'HtbRateLimitError',
    );
  });

  test('throws HtbApiError on 500', async () => {
    fetchStub.resolves({
      ok: false,
      status: 500,
      text: async () => 'Internal Server Error',
    } as unknown as Response);
    const client = new HtbApiClient(async () => 'token', noopLogger);
    await assert.rejects(
      () => client.verifyToken(),
      (err: Error) => err.name === 'HtbApiError',
    );
  });

  test('getActiveMachine returns null on 404', async () => {
    fetchStub.resolves({
      ok: false,
      status: 404,
      text: async () => 'Not Found',
    } as unknown as Response);
    const client = new HtbApiClient(async () => 'token', noopLogger);
    const result = await client.getActiveMachine();
    assert.strictEqual(result, null);
  });

  test('listActiveMachines returns empty array on empty data', async () => {
    fetchStub.resolves(makeFetchResponse({ data: [] }));
    const client = new HtbApiClient(async () => 'token', noopLogger);
    const result = await client.listActiveMachines();
    assert.deepStrictEqual(result, []);
  });

  test('request sets Authorization header', async () => {
    fetchStub.resolves(makeFetchResponse({ info: { id: 1 } }));
    const client = new HtbApiClient(async () => 'my-secret-token', noopLogger);
    await client.verifyToken().catch(() => {});

    const headers = fetchStub.firstCall.args[1]?.headers as Headers;
    assert.ok(headers instanceof Headers);
    assert.strictEqual(headers.get('Authorization'), 'Bearer my-secret-token');
  });
});

suite('HtbApiClient machine actions', function () {
  let fetchStub: FetchStub;

  setup(() => {
    fetchStub = sinon.stub(globalThis, 'fetch') as FetchStub;
  });

  teardown(() => sinon.restore());

  const bodyOf = (call: number) =>
    JSON.parse(String(fetchStub.getCall(call).args[1]?.body ?? '{}')) as Record<string, unknown>;
  const urlOf = (call: number) => String(fetchStub.getCall(call).args[0]);

  test('VIP users spawn with POST /vm/spawn {machine_id}', async () => {
    fetchStub
      .onCall(0)
      .resolves(
        makeFetchResponse({ info: { id: 1, name: 'me', rank: 'Hacker', canAccessVIP: true } }),
      );
    fetchStub.onCall(1).resolves(makeFetchResponse({ message: 'Machine deployed' }));
    const client = new HtbApiClient(async () => 't', noopLogger);
    await client.verifyToken();
    assert.ok(client.isVip);
    await client.spawnMachine(42);
    assert.ok(urlOf(1).endsWith('/vm/spawn'));
    assert.deepStrictEqual(bodyOf(1), { machine_id: 42 });
  });

  test('free users spawn with POST /machine/play/{id}', async () => {
    fetchStub.resolves(makeFetchResponse({ message: 'Playing' }));
    const client = new HtbApiClient(async () => 't', noopLogger);
    await client.spawnMachine(42);
    assert.ok(urlOf(0).endsWith('/machine/play/42'));
  });

  test('terminate and reset send machine_id', async () => {
    fetchStub.resolves(makeFetchResponse({ message: 'ok' }));
    const client = new HtbApiClient(async () => 't', noopLogger);
    await client.terminateMachine(7);
    await client.resetMachine(7);
    assert.deepStrictEqual(bodyOf(0), { machine_id: 7 });
    assert.ok(urlOf(1).endsWith('/vm/reset'));
    assert.deepStrictEqual(bodyOf(1), { machine_id: 7 });
  });

  test('submitFlag scales the rating to 10–100 and reports success', async () => {
    fetchStub.resolves(makeFetchResponse({ message: 'Congratulations! User owned' }));
    const client = new HtbApiClient(async () => 't', noopLogger);
    const result = await client.submitFlag(9, 'a'.repeat(32), 4);
    assert.strictEqual(result.success, true);
    assert.deepStrictEqual(bodyOf(0), { id: 9, flag: 'a'.repeat(32), difficulty: 40 });
  });

  test('submitFlag treats a 400 "Incorrect flag" as a rejected flag, not an error', async () => {
    fetchStub.resolves(makeFetchResponse({ message: 'Incorrect flag!' }, 400));
    const client = new HtbApiClient(async () => 't', noopLogger);
    const result = await client.submitFlag(9, 'b'.repeat(32), 5);
    assert.strictEqual(result.success, false);
    assert.strictEqual(result.message, 'Incorrect flag!');
  });

  test('getStartingPoint reads data.machines', async () => {
    fetchStub.resolves(makeFetchResponse({ data: { machines: [{ id: 1, name: 'Meow' }] } }));
    const client = new HtbApiClient(async () => 't', noopLogger);
    const list = await client.getStartingPoint(1);
    assert.strictEqual(list[0]?.name, 'Meow');
  });

  test('network failures become HtbApiError with a readable message', async () => {
    fetchStub.rejects(new TypeError('fetch failed'));
    const client = new HtbApiClient(async () => 't', noopLogger);
    await assert.rejects(
      () => client.listActiveMachines(),
      (err: Error) => err.name === 'HtbApiError' && /Could not reach/.test(err.message),
    );
  });
});

suite('HTB API normalisation', () => {
  test('normalizeMachine prefers difficultyText over a numeric difficulty', () => {
    const m = normalizeMachine({
      id: 1,
      name: 'Box',
      os: 'Linux',
      difficulty: 30,
      difficultyText: 'Easy',
    });
    assert.strictEqual(m.difficulty, 'Easy');
    const m2 = normalizeMachine({ id: 2, name: 'Box2', difficulty_text: 'Hard' });
    assert.strictEqual(m2.difficulty, 'Hard');
  });

  test('normalizeProfile derives the subscription from canAccessVIP', () => {
    assert.strictEqual(normalizeProfile({ id: 1, name: 'a' }).subscription, 'free');
    assert.strictEqual(
      normalizeProfile({ id: 1, name: 'a', canAccessVIP: true }).subscription,
      'vip',
    );
    assert.strictEqual(
      normalizeProfile({ id: 1, name: 'a', canAccessVIP: true, isDedicatedVip: true }).subscription,
      'vip+',
    );
  });

  test('normalizeSherlock maps category_name and is_owned', () => {
    const s = normalizeSherlock(
      { id: 3, name: 'Brutus', category_name: 'DFIR', is_owned: true },
      'retired',
    );
    assert.strictEqual(s.category, 'DFIR');
    assert.strictEqual(s.isSolved, true);
    assert.strictEqual(s.state, 'retired');
  });
});

suite('Error classes', () => {
  test('HtbAuthError has correct name', () => {
    const err = new HtbAuthError('test');
    assert.strictEqual(err.name, 'HtbAuthError');
    assert.ok(err instanceof Error);
  });

  test('HtbApiError stores statusCode', () => {
    const err = new HtbApiError('test', 422);
    assert.strictEqual(err.statusCode, 422);
  });

  test('HtbRateLimitError has correct name', () => {
    const err = new HtbRateLimitError('test');
    assert.strictEqual(err.name, 'HtbRateLimitError');
  });
});
