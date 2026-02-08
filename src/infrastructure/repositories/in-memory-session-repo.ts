import { TestSession, SessionId, TaskId } from '../../domain/types.js';
import { SessionRepository } from './interfaces.js';

export class InMemorySessionRepository implements SessionRepository {
  private sessions = new Map<SessionId, TestSession>();

  async save(session: TestSession): Promise<void> {
    this.sessions.set(session.id, session);
  }

  async findById(id: SessionId): Promise<TestSession | null> {
    return this.sessions.get(id) ?? null;
  }

  async findByTaskId(taskId: TaskId): Promise<TestSession[]> {
    return [...this.sessions.values()].filter(s => s.taskId === taskId);
  }
}
