// === Value Objects ===

export type TaskId = string;
export type SessionId = string;
export type AgentAddress = string;
export type TesterAddress = string;
export type Timestamp = number;

export type SessionEventType = 'click' | 'navigation' | 'input' | 'note' | 'screenshot' | 'error';

export interface SessionEvent {
  readonly type: SessionEventType;
  readonly timestamp: Timestamp;
  readonly data: {
    readonly selector?: string;
    readonly url?: string;
    readonly value?: string;
    readonly description?: string;
    readonly coordinates?: { x: number; y: number };
  };
}

export interface TaskPayment {
  readonly amount: string;
  readonly asset: string;
  readonly network: string;
  readonly txDigest?: string;
}

// === QaTask Aggregate (Sum Type for States) ===

interface TaskBase {
  readonly id: TaskId;
  readonly agentAddress: AgentAddress;
  readonly title: string;
  readonly description: string;
  readonly url: string;
  readonly requirements: string;
  readonly publishPayment: TaskPayment;
  readonly rewardAmount: string;
  readonly createdAt: Timestamp;
}

export interface OpenTask extends TaskBase {
  readonly status: 'open';
}

export interface AssignedTask extends TaskBase {
  readonly status: 'assigned';
  readonly testerAddress: TesterAddress;
  readonly assignedAt: Timestamp;
}

export interface SubmittedTask extends TaskBase {
  readonly status: 'submitted';
  readonly testerAddress: TesterAddress;
  readonly assignedAt: Timestamp;
  readonly sessionId: SessionId;
  readonly submittedAt: Timestamp;
}

export interface CompletedTask extends TaskBase {
  readonly status: 'completed';
  readonly testerAddress: TesterAddress;
  readonly assignedAt: Timestamp;
  readonly sessionId: SessionId;
  readonly submittedAt: Timestamp;
  readonly completedAt: Timestamp;
  readonly rewardTxDigest: string;
}

export interface RejectedTask extends TaskBase {
  readonly status: 'rejected';
  readonly testerAddress: TesterAddress;
  readonly assignedAt: Timestamp;
  readonly sessionId: SessionId;
  readonly submittedAt: Timestamp;
  readonly rejectedAt: Timestamp;
  readonly rejectionReason: string;
}

export type QaTask = OpenTask | AssignedTask | SubmittedTask | CompletedTask | RejectedTask;
export type QaTaskStatus = QaTask['status'];

// === TestSession ===

export interface ActiveSession {
  readonly id: SessionId;
  readonly taskId: TaskId;
  readonly testerAddress: TesterAddress;
  readonly status: 'active';
  readonly events: readonly SessionEvent[];
  readonly startedAt: Timestamp;
}

export interface SubmittedSession {
  readonly id: SessionId;
  readonly taskId: TaskId;
  readonly testerAddress: TesterAddress;
  readonly status: 'submitted';
  readonly events: readonly SessionEvent[];
  readonly startedAt: Timestamp;
  readonly submittedAt: Timestamp;
  readonly report: string;
}

export type TestSession = ActiveSession | SubmittedSession;

// === Agent & Tester ===

export interface Agent {
  readonly address: AgentAddress;
  readonly name: string;
  readonly registeredAt: Timestamp;
}

export interface Tester {
  readonly address: TesterAddress;
  readonly name: string;
  readonly paymentEndpoint?: string;
  readonly registeredAt: Timestamp;
}
