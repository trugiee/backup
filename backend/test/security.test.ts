/**
 * One test per security hole fixed in the permissions review. The database and
 * email are mocked, so these run anywhere with `npm test`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcrypt';
import http from 'http';
import { AddressInfo } from 'net';
import { sign, decode, JwtPayload } from 'jsonwebtoken';
import { Server } from 'socket.io';
import { io as connectClient, Socket as ClientSocket } from 'socket.io-client';

const { prismaMock, sendEmailMock } = vi.hoisted(() => {
  const model = () => ({
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    createMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
    count: vi.fn(),
    groupBy: vi.fn(),
  });
  return {
    prismaMock: {
      admin: model(),
      exhibitor: model(),
      collector: model(),
      artwork: model(),
      artworkContributor: model(),
      soldArtwork: model(),
      achievement: model(),
      notification: model(),
      payment: model(),
      message: model(),
      report: model(),
      $transaction: vi.fn(),
      $queryRaw: vi.fn(),
    },
    sendEmailMock: vi.fn(),
  };
});

vi.mock('../src/lib/prisma', () => ({ default: prismaMock }));
vi.mock('../src/lib/mail', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/mail')>()),
  sendEmail: sendEmailMock,
}));

import { JWT_SECRET } from '../src/lib/config';
import authRoutes from '../src/routes/auth';
import artworkRoutes from '../src/routes/artworks';
import collectorRoutes from '../src/routes/collectors';
import exhibitorRoutes from '../src/routes/exhibitors';
import myRoutes from '../src/routes/my';
import soldArtworkRoutes from '../src/routes/soldArtworks';
import achievementRoutes from '../src/routes/achievements';
import paymentRoutes from '../src/routes/payments';
import notificationRoutes from '../src/routes/notifications';
import messageRoutes from '../src/routes/messages';
import { setUpRealtime } from '../src/lib/realtime';

function makeApp() {
  const app = express();
  app.use(express.json());
  for (const router of [
    authRoutes, artworkRoutes, collectorRoutes, exhibitorRoutes, myRoutes,
    soldArtworkRoutes, achievementRoutes, paymentRoutes, notificationRoutes, messageRoutes,
  ]) {
    app.use('/api', router);
  }
  return app;
}

function tokenFor(id: string, role: 'admin' | 'exhibitor' | 'collector', extra: Record<string, unknown> = {}) {
  return sign({ id, email: `${id}@example.com`, role, ...extra }, JWT_SECRET, { expiresIn: '1h' });
}

const app = makeApp();
const asExhibitor = (id = 'ex1') => `Bearer ${tokenFor(id, 'exhibitor')}`;
const asCollector = (id = 'col1') => `Bearer ${tokenFor(id, 'collector')}`;

/** Keys that must never be sent about another user. */
const PRIVATE_KEYS = ['password', 'phone', 'address'];

beforeEach(() => {
  vi.clearAllMocks();
  for (const model of Object.values(prismaMock)) {
    if (typeof model === 'object') for (const fn of Object.values(model)) (fn as any).mockReset();
  }
  // Run transaction callbacks against the same mock client; a list of queries runs as is.
  prismaMock.$transaction.mockImplementation(async (arg: unknown) =>
    Array.isArray(arg) ? Promise.all(arg) : (arg as (tx: unknown) => unknown)(prismaMock)
  );
  prismaMock.admin.findUnique.mockResolvedValue(null);
  prismaMock.admin.findFirst.mockResolvedValue(null);
  prismaMock.exhibitor.findUnique.mockResolvedValue(null);
  prismaMock.collector.findUnique.mockResolvedValue(null);
  prismaMock.message.findMany.mockResolvedValue([]);
  // Like the real sendEmail, resolve once "sent".
  sendEmailMock.mockResolvedValue(undefined);
});

describe('profiles: no account takeover', () => {
  it('refuses to edit another exhibitor', async () => {
    const res = await request(app).put('/api/exhibitors/ex2').set('Authorization', asExhibitor('ex1')).send({ name: 'x' });
    expect(res.status).toBe(403);
    expect(prismaMock.exhibitor.update).not.toHaveBeenCalled();
  });

  it('refuses to edit another collector', async () => {
    const res = await request(app).put('/api/collectors/col2').set('Authorization', asCollector('col1')).send({ name: 'x' });
    expect(res.status).toBe(403);
    expect(prismaMock.collector.update).not.toHaveBeenCalled();
  });

  it('refuses a collector editing an exhibitor profile', async () => {
    const res = await request(app).put('/api/exhibitors/ex1').set('Authorization', asCollector('col1')).send({ name: 'x' });
    expect(res.status).toBe(403);
  });

  it('ignores password and email in a self-edit', async () => {
    prismaMock.exhibitor.update.mockResolvedValue({ id: 'ex1', name: 'New' });
    const res = await request(app)
      .put('/api/exhibitors/ex1')
      .set('Authorization', asExhibitor('ex1'))
      .send({ name: 'New', bio: 'Hi', password: 'hacked', email: 'attacker@example.com', id: 'other' });
    expect(res.status).toBe(200);
    const call = prismaMock.exhibitor.update.mock.calls[0][0];
    expect(call.data).toEqual({ name: 'New', bio: 'Hi' });
    expect(call.select.password).toBeUndefined();
  });

  it('removed the unused create, delete and list routes', async () => {
    const token = asCollector();
    expect((await request(app).get('/api/collectors').set('Authorization', token)).status).toBe(404);
    expect((await request(app).post('/api/collectors').set('Authorization', token).send({})).status).toBe(404);
    expect((await request(app).delete('/api/collectors/col1').set('Authorization', token)).status).toBe(404);
    expect((await request(app).post('/api/exhibitors').set('Authorization', token).send({})).status).toBe(404);
    expect((await request(app).delete('/api/exhibitors/ex1').set('Authorization', token)).status).toBe(404);
  });

  it('keeps phone and address off the public collector profile', async () => {
    prismaMock.collector.findUnique.mockResolvedValue({ id: 'col1', name: 'C' });
    prismaMock.soldArtwork.findMany.mockResolvedValue([]);
    await request(app).get('/api/collectors/col1/profile');
    const select = prismaMock.collector.findUnique.mock.calls[0][0].select;
    for (const key of [...PRIVATE_KEYS, 'email']) expect(select[key]).toBeUndefined();
  });
});

describe('artwork lists: no password hashes', () => {
  function expectSafeExhibitorInclude(query: any) {
    const exhibitor = query.include.exhibitor;
    expect(exhibitor).not.toBe(true);
    for (const key of PRIVATE_KEYS) expect(exhibitor.select[key]).toBeUndefined();
  }

  it('GET /artworks selects only public exhibitor fields', async () => {
    prismaMock.artwork.findMany.mockResolvedValue([]);
    await request(app).get('/api/artworks').set('Authorization', asCollector());
    expectSafeExhibitorInclude(prismaMock.artwork.findMany.mock.calls[0][0]);
  });

  it('GET /my/artworks selects only public exhibitor fields', async () => {
    prismaMock.artwork.findMany.mockResolvedValue([]);
    await request(app).get('/api/my/artworks').set('Authorization', asExhibitor());
    for (const [query] of prismaMock.artwork.findMany.mock.calls) expectSafeExhibitorInclude(query);
  });

  it('sale records are admin-only', async () => {
    expect((await request(app).get('/api/sold-artworks').set('Authorization', asCollector())).status).toBe(403);
    expect((await request(app).post('/api/sold-artworks').set('Authorization', asExhibitor()).send({})).status).toBe(403);
    expect(prismaMock.soldArtwork.findMany).not.toHaveBeenCalled();
    expect(prismaMock.soldArtwork.create).not.toHaveBeenCalled();
  });
});

describe('artworks: only the owner can change them', () => {
  beforeEach(() => {
    prismaMock.artwork.findUnique.mockResolvedValue({ id: 'a1', status: 'Available', title: 'T', exhibitorId: 'ex1' });
    prismaMock.artwork.update.mockResolvedValue({ id: 'a1', status: 'Available', title: 'T' });
  });

  it('refuses edits from another exhibitor', async () => {
    const res = await request(app).put('/api/artworks/a1').set('Authorization', asExhibitor('ex2')).send({ price: 1 });
    expect(res.status).toBe(403);
    expect(prismaMock.artwork.update).not.toHaveBeenCalled();
  });

  it('refuses edits from a collector', async () => {
    const res = await request(app).put('/api/artworks/a1').set('Authorization', asCollector()).send({ price: 1 });
    expect(res.status).toBe(403);
  });

  it('refuses deletes from another exhibitor', async () => {
    const res = await request(app).delete('/api/artworks/a1').set('Authorization', asExhibitor('ex2'));
    expect(res.status).toBe(403);
    expect(prismaMock.artwork.update).not.toHaveBeenCalled();
  });

  it('never lets an edit move the artwork to someone else', async () => {
    const res = await request(app)
      .put('/api/artworks/a1')
      .set('Authorization', asExhibitor('ex1'))
      .send({ title: 'New', exhibitorId: 'ex2', id: 'x' });
    expect(res.status).toBe(200);
    expect(prismaMock.artwork.update.mock.calls[0][0].data).toEqual({ title: 'New' });
  });

  it('refuses statuses only the server sets', async () => {
    const res = await request(app).put('/api/artworks/a1').set('Authorization', asExhibitor('ex1')).send({ status: 'Deleted' });
    expect(res.status).toBe(400);
  });

  it('has no route to create artworks without paying', async () => {
    expect((await request(app).post('/api/artworks').set('Authorization', asExhibitor()).send({ title: 't' })).status).toBe(404);
    expect((await request(app).post('/api/my/artworks').set('Authorization', asExhibitor()).send({ title: 't' })).status).toBe(404);
    expect(prismaMock.artwork.create).not.toHaveBeenCalled();
  });
});

describe('listing fee: one payment, one artwork', () => {
  const artworkData = { title: 'Sunset', type: 'painting', contributorIds: [] };

  it("refuses someone else's payment", async () => {
    prismaMock.payment.findUnique.mockResolvedValue({ id: 'p1', exhibitorId: 'ex2', status: 'paid', artworkId: null });
    const res = await request(app)
      .post('/api/payments/confirm-and-create')
      .set('Authorization', asExhibitor('ex1'))
      .send({ paymentId: 'p1', artworkData });
    expect(res.status).toBe(403);
    expect(prismaMock.artwork.create).not.toHaveBeenCalled();
  });

  it('returns the existing artwork when the payment was already used', async () => {
    prismaMock.payment.findUnique
      .mockResolvedValueOnce({ id: 'p1', exhibitorId: 'ex1', status: 'paid', artworkId: 'a1' })
      .mockResolvedValueOnce({ artwork: { id: 'a1', title: 'Sunset' } });
    const res = await request(app)
      .post('/api/payments/confirm-and-create')
      .set('Authorization', asExhibitor('ex1'))
      .send({ paymentId: 'p1', artworkData });
    expect(res.status).toBe(200);
    expect(res.body.artwork.id).toBe('a1');
    expect(prismaMock.artwork.create).not.toHaveBeenCalled();
  });

  it('does not keep a second artwork when another request claimed the payment first', async () => {
    prismaMock.payment.findUnique
      .mockResolvedValueOnce({ id: 'p1', exhibitorId: 'ex1', status: 'paid', artworkId: null })
      .mockResolvedValueOnce({ artwork: { id: 'a-first' } });
    prismaMock.artwork.create.mockResolvedValue({ id: 'a-second' });
    prismaMock.payment.updateMany.mockResolvedValue({ count: 0 });
    const res = await request(app)
      .post('/api/payments/confirm-and-create')
      .set('Authorization', asExhibitor('ex1'))
      .send({ paymentId: 'p1', artworkData });
    expect(res.status).toBe(200);
    expect(res.body.artwork.id).toBe('a-first');
    // The claim is conditional on the payment still being unused, inside the same transaction.
    expect(prismaMock.payment.updateMany.mock.calls[0][0].where).toMatchObject({ id: 'p1', artworkId: null });
  });

  it('publishes once for a fresh paid payment', async () => {
    prismaMock.payment.findUnique.mockResolvedValue({ id: 'p1', exhibitorId: 'ex1', status: 'paid', artworkId: null });
    prismaMock.artwork.create.mockResolvedValue({ id: 'a1' });
    prismaMock.payment.updateMany.mockResolvedValue({ count: 1 });
    const res = await request(app)
      .post('/api/payments/confirm-and-create')
      .set('Authorization', asExhibitor('ex1'))
      .send({ paymentId: 'p1', artworkData });
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Artwork published!');
    expect(prismaMock.artwork.create.mock.calls[0][0].data.exhibitorId).toBe('ex1');
  });
});

describe('achievements: no changing owner or verification', () => {
  it('only saves the achievement details', async () => {
    prismaMock.achievement.findUnique.mockResolvedValue({ id: 'ach1', exhibitorId: 'ex1' });
    prismaMock.achievement.update.mockResolvedValue({ id: 'ach1' });
    const res = await request(app)
      .put('/api/achievements/ach1')
      .set('Authorization', asExhibitor('ex1'))
      .send({ title: 'Prize', exhibitorId: 'ex2', isVerified: true });
    expect(res.status).toBe(200);
    expect(prismaMock.achievement.update.mock.calls[0][0].data).toEqual({ title: 'Prize' });
  });
});

describe('Google sign-in: only tokens issued to this app', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const jsonResponse = (body: unknown, ok = true) => ({ ok, json: async () => body });

  it('refuses a token issued to another app', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ aud: 'some-other-app', email: 'victim@example.com', email_verified: 'true' }));
    const res = await request(app).post('/api/auth/google').send({ accessToken: 'tok' });
    expect(res.status).toBe(401);
    expect(prismaMock.collector.create).not.toHaveBeenCalled();
  });

  it('refuses an unverified email', async () => {
    const { GOOGLE_CLIENT_ID } = await import('../src/lib/config');
    fetchMock.mockResolvedValueOnce(jsonResponse({ aud: GOOGLE_CLIENT_ID, email: 'a@example.com', email_verified: 'false' }));
    const res = await request(app).post('/api/auth/google').send({ accessToken: 'tok' });
    expect(res.status).toBe(401);
  });

  it('signs in with a verified token for this app', async () => {
    const { GOOGLE_CLIENT_ID } = await import('../src/lib/config');
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ aud: GOOGLE_CLIENT_ID, email: 'new@example.com', email_verified: 'true' }))
      .mockResolvedValueOnce(jsonResponse({ name: 'New Person', picture: 'https://pic' }));
    prismaMock.collector.create.mockResolvedValue({ id: 'col9', name: 'New Person', email: 'new@example.com', password: null });
    const res = await request(app).post('/api/auth/google').send({ accessToken: 'tok' });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('new@example.com');
    expect(res.body.token).toBeTruthy();
  });
});

describe('forgot password: a link, not an instant reset', () => {
  let account: { id: string; name: string; email: string; password: string };

  beforeEach(async () => {
    account = { id: 'col1', name: 'Ana', email: 'ana@example.com', password: await bcrypt.hash('old-password', 4) };
    prismaMock.collector.findUnique.mockImplementation(async ({ where }: any) =>
      where.email === account.email || where.id === account.id ? { ...account } : null
    );
    prismaMock.collector.update.mockImplementation(async ({ data }: any) => {
      Object.assign(account, data);
      return { ...account };
    });
  });

  async function requestResetLink(): Promise<string> {
    const res = await request(app).post('/api/forgot-password').send({ email: account.email });
    expect(res.status).toBe(200);
    const html: string = sendEmailMock.mock.calls[0][2];
    const match = html.match(/\?reset=([^"&\s]+)/);
    expect(match).toBeTruthy();
    return decodeURIComponent(match![1]);
  }

  it('does not change the password when someone asks for a reset', async () => {
    await requestResetLink();
    expect(prismaMock.collector.update).not.toHaveBeenCalled();
    expect(await bcrypt.compare('old-password', account.password)).toBe(true);
  });

  it('sets the new password with the link, and the link works only once', async () => {
    const token = await requestResetLink();

    const first = await request(app).post('/api/reset-password').send({ token, newPassword: 'brand-new-pass' });
    expect(first.status).toBe(200);
    expect(await bcrypt.compare('brand-new-pass', account.password)).toBe(true);

    const second = await request(app).post('/api/reset-password').send({ token, newPassword: 'another-pass-1' });
    expect(second.status).toBe(400);
    expect(await bcrypt.compare('brand-new-pass', account.password)).toBe(true);
  });

  it('refuses short passwords', async () => {
    const token = await requestResetLink();
    const res = await request(app).post('/api/reset-password').send({ token, newPassword: 'short' });
    expect(res.status).toBe(400);
  });

  it('a reset link cannot be used to sign in', async () => {
    const token = await requestResetLink();
    const res = await request(app).get('/api/my/profile').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('a session token cannot be used as a reset link', async () => {
    const res = await request(app)
      .post('/api/reset-password')
      .send({ token: tokenFor('col1', 'collector', { purpose: 'reset' }), newPassword: 'brand-new-pass' });
    expect(res.status).toBe(400);
  });
});

describe('chat sockets: only your own messages', () => {
  let server: http.Server;
  let io: Server;
  let url: string;
  const clients: ClientSocket[] = [];

  beforeEach(async () => {
    server = http.createServer();
    io = new Server(server);
    setUpRealtime(io);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    url = `http://localhost:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    for (const c of clients.splice(0)) c.disconnect();
    io.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  function connect(token?: string): Promise<ClientSocket> {
    return new Promise((resolve, reject) => {
      const client = connectClient(url, {
        auth: token ? { token } : {},
        transports: ['websocket'],
        reconnection: false,
      });
      clients.push(client);
      client.on('connect', () => resolve(client));
      client.on('connect_error', reject);
    });
  }

  it('refuses a connection without a token', async () => {
    await expect(connect()).rejects.toThrow('Unauthorized');
  });

  it('refuses a connection with a forged token', async () => {
    const forged = sign({ id: 'ex1', role: 'exhibitor' }, 'not-the-real-secret-not-the-real-secret');
    await expect(connect(forged)).rejects.toThrow('Unauthorized');
  });

  it("delivers your messages and ignores attempts to join someone else's room", async () => {
    const client = await connect(tokenFor('col1', 'collector'));
    const received: string[] = [];
    client.on('newMessage', (m: { to: string }) => received.push(m.to));

    client.emit('join', 'col2'); // the old way to listen in on another user
    await new Promise((r) => setTimeout(r, 50));

    io.to('col2').emit('newMessage', { to: 'col2' });
    io.to('col1').emit('newMessage', { to: 'col1' });
    await new Promise((r) => setTimeout(r, 100));

    expect(received).toEqual(['col1']);
  });
});

describe('one dashboard: exhibitors who started as collectors', () => {
  const pendingCollector = {
    id: 'col1', name: 'Ana', email: 'col1@example.com', password: null, isPendingExhibitor: true,
  };

  it('refuses a session refresh without a sign-in', async () => {
    const res = await request(app).post('/api/auth/session');
    expect(res.status).toBe(401);
  });

  it('keeps a collector a collector while the request is pending', async () => {
    prismaMock.collector.findUnique.mockResolvedValue(pendingCollector);
    const res = await request(app).post('/api/auth/session').set('Authorization', asCollector('col1'));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: 'col1', role: 'collector', isPendingExhibitor: true });
    expect(res.body.user.password).toBeUndefined();
  });

  it('hands an approved collector the exhibitor session, ending no later than the old one', async () => {
    prismaMock.collector.findUnique.mockResolvedValue({ ...pendingCollector, isPendingExhibitor: false });
    prismaMock.exhibitor.findUnique.mockResolvedValue({ id: 'ex9', name: 'Ana', email: 'col1@example.com', password: null });
    const oldToken = tokenFor('col1', 'collector');
    const res = await request(app).post('/api/auth/session').set('Authorization', `Bearer ${oldToken}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: 'ex9', role: 'exhibitor', isDualRole: true });
    const fresh = decode(res.body.token) as JwtPayload;
    expect(fresh).toMatchObject({ id: 'ex9', role: 'exhibitor', collectorId: 'col1' });
    expect(fresh.exp).toBeLessThanOrEqual((decode(oldToken) as JwtPayload).exp!);
  });

  it('reads collector notifications through the linked collector account', async () => {
    prismaMock.collector.findUnique.mockResolvedValue({ createdAt: new Date(0) });
    prismaMock.notification.findMany.mockResolvedValue([]);
    const res = await request(app)
      .get('/api/notifications/collector')
      .set('Authorization', `Bearer ${tokenFor('ex1', 'exhibitor', { collectorId: 'col1' })}`);
    expect(res.status).toBe(200);
    expect(prismaMock.collector.findUnique.mock.calls[0][0].where).toEqual({ id: 'col1' });
    const where = prismaMock.notification.findMany.mock.calls[0][0].where;
    expect(where.OR).toContainEqual({ target: 'user', userId: 'col1' });
  });

  it('saves profile edits to the linked collector account too', async () => {
    prismaMock.exhibitor.update.mockResolvedValue({ id: 'ex1', name: 'New' });
    prismaMock.collector.update.mockResolvedValue({ id: 'col1', name: 'New' });
    const res = await request(app)
      .put('/api/exhibitors/ex1')
      .set('Authorization', `Bearer ${tokenFor('ex1', 'exhibitor', { collectorId: 'col1' })}`)
      .send({ name: 'New', password: 'hacked' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: 'ex1', name: 'New' });
    const call = prismaMock.collector.update.mock.calls[0][0];
    expect(call.where).toEqual({ id: 'col1' });
    expect(call.data).toEqual({ name: 'New' });
  });

  it('leaves collector accounts alone for an exhibitor without one', async () => {
    prismaMock.exhibitor.update.mockResolvedValue({ id: 'ex1', name: 'New' });
    const res = await request(app).put('/api/exhibitors/ex1').set('Authorization', asExhibitor('ex1')).send({ name: 'New' });
    expect(res.status).toBe(200);
    expect(prismaMock.collector.update).not.toHaveBeenCalled();
  });

  it('refuses artist-to-artist messages from an exhibitor without a collector account', async () => {
    const res = await request(app)
      .post('/api/messages')
      .set('Authorization', asExhibitor('ex1'))
      .send({ exhibitorId: 'ex2', content: 'Hello' });
    expect(res.status).toBe(403);
    expect(prismaMock.message.create).not.toHaveBeenCalled();
  });

  it('sends artist-to-artist messages from the linked collector account', async () => {
    prismaMock.message.create.mockResolvedValue({ id: 'm1', content: 'Hello', artworkId: null });
    const res = await request(app)
      .post('/api/messages')
      .set('Authorization', `Bearer ${tokenFor('ex1', 'exhibitor', { collectorId: 'col1' })}`)
      .send({ exhibitorId: 'ex2', content: 'Hello' });
    expect(res.status).toBe(201);
    expect(prismaMock.message.create.mock.calls[0][0].data).toMatchObject({ collectorId: 'col1', exhibitorId: 'ex2' });
  });
});
