import { describe, it, expect, beforeEach } from 'vitest';
import { SessionService } from '../application/session-service.js';
import { InMemorySessionRepository } from '../infrastructure/repositories/in-memory-session-repo.js';

describe('SessionService', () => {
  let sessionService: SessionService;

  beforeEach(() => {
    sessionService = new SessionService(new InMemorySessionRepository());
  });

  it('should create an active session', async () => {
    const session = await sessionService.createSession('task1', '0xtester1');
    expect(session.status).toBe('active');
    expect(session.events).toHaveLength(0);
  });

  it('should add events to a session', async () => {
    const session = await sessionService.createSession('task1', '0xtester1');
    const updated = await sessionService.addEvents(session.id, [
      { type: 'click', timestamp: Date.now(), data: { selector: '#login-btn' } },
      { type: 'navigation', timestamp: Date.now(), data: { url: '/dashboard' } },
    ]);
    expect(updated.events).toHaveLength(2);
  });

  it('should submit a session with a report', async () => {
    const session = await sessionService.createSession('task1', '0xtester1');
    await sessionService.addEvents(session.id, [
      { type: 'click', timestamp: Date.now(), data: { selector: '#login-btn' } },
    ]);
    const submitted = await sessionService.submitSession(session.id, 'Login works fine');
    expect(submitted.status).toBe('submitted');
    expect(submitted.report).toBe('Login works fine');
  });

  it('should not add events to a submitted session', async () => {
    const session = await sessionService.createSession('task1', '0xtester1');
    await sessionService.submitSession(session.id, 'Done');
    await expect(
      sessionService.addEvents(session.id, [{ type: 'click', timestamp: Date.now(), data: {} }])
    ).rejects.toThrow('not active');
  });
});
