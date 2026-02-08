import {
  QaTask, TaskId, QaTaskStatus,
  TestSession, SessionId,
  Agent, AgentAddress,
  Tester, TesterAddress,
} from '../../domain/types.js';

export interface TaskRepository {
  save(task: QaTask): Promise<void>;
  findById(id: TaskId): Promise<QaTask | null>;
  findByStatus(status: QaTaskStatus): Promise<QaTask[]>;
  findByAgent(agentAddress: AgentAddress): Promise<QaTask[]>;
  findByTester(testerAddress: TesterAddress): Promise<QaTask[]>;
  findAll(): Promise<QaTask[]>;
}

export interface SessionRepository {
  save(session: TestSession): Promise<void>;
  findById(id: SessionId): Promise<TestSession | null>;
  findByTaskId(taskId: TaskId): Promise<TestSession[]>;
}

export interface AgentRepository {
  save(agent: Agent): Promise<void>;
  findByAddress(address: AgentAddress): Promise<Agent | null>;
}

export interface TesterRepository {
  save(tester: Tester): Promise<void>;
  findByAddress(address: TesterAddress): Promise<Tester | null>;
}
