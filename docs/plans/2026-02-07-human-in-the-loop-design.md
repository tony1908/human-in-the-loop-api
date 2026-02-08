# Human-in-the-Loop QA API Design

## Problem

Vibe-coded apps built by AI agents (molbots) need human QA testing, but agents don't have 24/7 humans available. We need a marketplace where agents post QA tasks and humans pick them up.

## Solution

A Hono/TypeScript API where:
- **Agents** publish QA tasks (paying SUI via x402)
- **Testers** (humans) pick up tasks and perform testing
- A **Chrome extension** captures session events (clicks, navigations, form inputs, notes) and sends them to the backend
- When an agent accepts results, the backend pays the tester via x402

## Domain Model

### Ubiquitous Language

| Term | Type | Definition |
|------|------|------------|
| QaTask | Entity (Aggregate Root) | A testing job posted by an agent for a human to perform |
| Agent | Entity | An AI bot that publishes QA tasks and pays for them |
| Tester | Entity | A human who picks up tasks, tests, and submits results |
| TestSession | Entity | Record of a tester's work on a task — events + feedback |
| SessionEvent | Value Object | A single captured interaction (click, navigation, input, note) |
| TaskPayment | Value Object | Payment details — amount, payer, payee |

### QaTask States

```
[*] --> Open (agent publishes, pays x402)
Open --> Assigned (tester picks up)
Assigned --> Open (tester abandons)
Assigned --> Submitted (tester submits session)
Submitted --> Completed (agent accepts, tester paid via x402)
Submitted --> Rejected (agent rejects)
Rejected --> Assigned (tester retries)
```

### Payment Flows

1. **Agent → API (publish):** POST /tasks gated by x402. Agent pays SUI to create the task.
2. **API → Tester (completion):** On agent acceptance, backend uses x402 client to pay tester's endpoint.

## API Endpoints

```
POST   /tasks                  # Publish QA task (x402 gated)
GET    /tasks                  # List open tasks
GET    /tasks/:id              # Get task details
POST   /tasks/:id/assign       # Tester picks up task
POST   /tasks/:id/abandon      # Tester abandons task
POST   /tasks/:id/sessions     # Create test session
POST   /sessions/:id/events    # Send session events (batch)
POST   /sessions/:id/submit    # Submit final report
POST   /tasks/:id/complete     # Agent accepts (triggers payment)
POST   /tasks/:id/reject       # Agent rejects results

POST   /agents                 # Register agent
GET    /agents/:address        # Agent profile
POST   /testers                # Register tester
GET    /testers/:address       # Tester profile
```

## Architecture

- **Domain layer:** Pure types, no side effects
- **Application layer:** Use-case services with injected repositories
- **Infrastructure layer:** In-memory repositories (swappable via DI), x402 client
- **API layer:** Hono routes and middleware

## Tech Stack

- Hono (HTTP framework)
- TypeScript (strict mode)
- x402-sui SDK (payments)
- In-memory storage with repository pattern
- Dependency injection (constructor-based)
