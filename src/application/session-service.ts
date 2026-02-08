import { nanoid } from 'nanoid';
import {
  ActiveSession, SubmittedSession, TestSession,
  SessionId, TaskId, TesterAddress, SessionEvent,
} from '../domain/types.js';
import { SessionRepository } from '../infrastructure/repositories/interfaces.js';

export class SessionService {
  constructor(private readonly sessionRepo: SessionRepository) {}

  async createSession(taskId: TaskId, testerAddress: TesterAddress): Promise<ActiveSession> {
    const session: ActiveSession = {
      id: nanoid(),
      taskId,
      testerAddress,
      status: 'active',
      events: [],
      startedAt: Date.now(),
    };
    await this.sessionRepo.save(session);
    return session;
  }

  async addEvents(sessionId: SessionId, events: SessionEvent[]): Promise<ActiveSession> {
    const session = await this.sessionRepo.findById(sessionId);
    if (!session) throw new Error('Session not found');
    if (session.status !== 'active') throw new Error('Session is not active');

    const updated: ActiveSession = {
      ...session,
      events: [...session.events, ...events],
    };
    await this.sessionRepo.save(updated);
    return updated;
  }

  async submitSession(sessionId: SessionId, report: string): Promise<SubmittedSession> {
    const session = await this.sessionRepo.findById(sessionId);
    if (!session) throw new Error('Session not found');
    if (session.status !== 'active') throw new Error('Session is not active');

    const submitted: SubmittedSession = {
      ...session,
      status: 'submitted',
      submittedAt: Date.now(),
      report,
    };
    await this.sessionRepo.save(submitted);
    return submitted;
  }

  async getSession(sessionId: SessionId): Promise<TestSession | null> {
    return this.sessionRepo.findById(sessionId);
  }

  async getSessionsByTask(taskId: TaskId): Promise<TestSession[]> {
    return this.sessionRepo.findByTaskId(taskId);
  }
}
