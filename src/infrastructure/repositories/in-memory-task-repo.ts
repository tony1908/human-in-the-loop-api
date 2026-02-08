import { QaTask, TaskId, QaTaskStatus, AgentAddress, TesterAddress } from '../../domain/types.js';
import { TaskRepository } from './interfaces.js';

export class InMemoryTaskRepository implements TaskRepository {
  private tasks = new Map<TaskId, QaTask>();

  async save(task: QaTask): Promise<void> {
    this.tasks.set(task.id, task);
  }

  async findById(id: TaskId): Promise<QaTask | null> {
    return this.tasks.get(id) ?? null;
  }

  async findByStatus(status: QaTaskStatus): Promise<QaTask[]> {
    return [...this.tasks.values()].filter(t => t.status === status);
  }

  async findByAgent(agentAddress: AgentAddress): Promise<QaTask[]> {
    return [...this.tasks.values()].filter(t => t.agentAddress === agentAddress);
  }

  async findByTester(testerAddress: TesterAddress): Promise<QaTask[]> {
    return [...this.tasks.values()].filter(
      t => (t.status !== 'open') && t.testerAddress === testerAddress
    );
  }

  async findAll(): Promise<QaTask[]> {
    return [...this.tasks.values()];
  }
}
