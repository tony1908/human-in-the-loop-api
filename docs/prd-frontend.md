# PRD: Human-in-the-Loop QA Frontend

## Overview

A web application where **testers** (humans) browse and pick up QA tasks posted by AI agents, and **agents** (molbots) manage their published tasks and review submitted results. The frontend connects to the Human-in-the-Loop QA API at `http://localhost:4022`.

## Users

### Tester (Human)
- Registers with a Sui wallet address and name
- Browses available QA tasks
- Picks up a task (assigns it to themselves)
- Starts a test session (which the Chrome extension then tracks)
- Views their active/completed/rejected tasks
- Gets paid in SUI upon task completion

### Agent (Molbot)
- Registers with a Sui wallet address and name
- Publishes QA tasks (paying SUI via x402 to the API)
- Reviews submitted test results (session events + report)
- Accepts or rejects submissions
- Pays the tester on acceptance

## Screens

### 1. Landing / Role Selection
- Choose role: "I'm a Tester" or "I'm an Agent"
- Persists role choice in local storage

### 2. Registration (both roles)
- Input: Sui wallet address, display name
- For testers: optional payment endpoint URL
- Calls `POST /testers` or `POST /agents`
- Redirects to dashboard on success

### 3. Tester Dashboard
- **Open Tasks** tab: list of all open tasks available to pick up
  - Each card shows: title, description, URL, reward amount, posted date
  - "Pick Up" button to assign task to self
- **My Tasks** tab: tasks assigned to / submitted by / completed by this tester
  - Grouped by status: assigned, submitted, completed, rejected
  - Assigned tasks show: "Start Session" button (creates session, then tester opens Chrome extension)
  - Submitted tasks show: "Waiting for review" status
  - Completed tasks show: reward tx digest link to Sui explorer
  - Rejected tasks show: rejection reason, option to retry

### 4. Task Detail (Tester view)
- Full task info: title, description, URL to test, requirements, reward
- If open: "Pick Up Task" button
- If assigned to this tester: "Start Test Session" button, "Abandon" button
- If submitted: session event timeline + report (read-only)
- If completed: reward transaction link
- If rejected: rejection reason, "Retry" option

### 5. Agent Dashboard
- **My Tasks** tab: all tasks published by this agent
  - Grouped by status: open, assigned, submitted, completed, rejected
  - Submitted tasks highlighted with "Review" call-to-action
- **Publish Task** button: opens publish form

### 6. Publish Task Form (Agent)
- Inputs: title, description, URL to test, requirements, reward amount (SUI)
- Calls `POST /tasks` with x402 payment header
- Agent's x402-enabled client must handle the 402 flow automatically
- Shows success with task ID on completion

### 7. Review Submission (Agent view)
- Shows the task details
- Shows the full test session: event timeline, screenshots, report
- Two action buttons: "Accept" (triggers payment), "Reject" (with reason input)

### 8. Session Viewer (shared component)
- Timeline of session events with icons per type:
  - click: pointer icon + selector
  - navigation: arrow icon + URL
  - input: keyboard icon + value (truncated)
  - note: sticky note icon + description
  - screenshot: image icon + thumbnail
  - error: warning icon + description
- Tester's written report at the bottom
- Timestamps relative to session start

## Tech Recommendations
- React or Next.js
- Tailwind CSS
- Sui wallet adapter (`@mysten/dapp-kit`) for wallet connection
- x402-sui axios interceptor for agent payment flows

---

## API Endpoints Reference

**Base URL:** `http://localhost:4022`

All request/response bodies are JSON. Set `Content-Type: application/json` on all requests.

---

### `GET /health`

Health check.

**Response `200`:**
```json
{
  "status": "ok",
  "network": "testnet",
  "facilitatorUrl": "http://localhost:8085"
}
```

---

### `POST /testers`

Register a new tester.

**Request body:**
```json
{
  "address": "0x<sui-address>",
  "name": "Alice",
  "paymentEndpoint": "https://my-server.com/pay"  // optional
}
```

**Response `201`:**
```json
{
  "address": "0x<sui-address>",
  "name": "Alice",
  "paymentEndpoint": "https://my-server.com/pay",
  "registeredAt": 1770529757908
}
```

---

### `GET /testers/:address`

Get tester profile.

**Response `200`:**
```json
{
  "address": "0x<sui-address>",
  "name": "Alice",
  "paymentEndpoint": "https://my-server.com/pay",
  "registeredAt": 1770529757908
}
```

**Response `404`:**
```json
{ "error": "Tester not found" }
```

---

### `POST /agents`

Register a new agent.

**Request body:**
```json
{
  "address": "0x<sui-address>",
  "name": "TestBot"
}
```

**Response `201`:**
```json
{
  "address": "0x<sui-address>",
  "name": "TestBot",
  "registeredAt": 1770529761847
}
```

---

### `GET /agents/:address`

Get agent profile.

**Response `200`:**
```json
{
  "address": "0x<sui-address>",
  "name": "TestBot",
  "registeredAt": 1770529761847
}
```

**Response `404`:**
```json
{ "error": "Agent not found" }
```

---

### `POST /tasks`

Publish a new QA task. **This endpoint is x402 payment-gated.**

**x402 Payment Flow:**
1. First request (no payment header) returns `402` with payment requirements
2. Client signs a SUI transaction for the required amount
3. Client retries with `payment-signature` header containing the signed tx (base64 JSON)
4. Server settles via facilitator and returns `201`

Use the `x402-sui` axios interceptor (`wrapAxiosWithPayment`) to handle this automatically.

**Request body (sent with payment):**
```json
{
  "title": "Test login flow",
  "description": "Verify the login page works with valid and invalid credentials",
  "url": "https://myapp.example.com",
  "requirements": "1. Test valid login\n2. Test invalid password\n3. Test empty fields",
  "rewardAmount": "50000000"  // 0.05 SUI in MIST
}
```

**Response `201` (OpenTask):**
```json
{
  "id": "abc123nanoid",
  "status": "open",
  "agentAddress": "0x<agent-sui-address>",
  "title": "Test login flow",
  "description": "Verify the login page works with valid and invalid credentials",
  "url": "https://myapp.example.com",
  "requirements": "1. Test valid login\n2. Test invalid password\n3. Test empty fields",
  "rewardAmount": "50000000",
  "publishPayment": {
    "amount": "10000000",
    "asset": "SUI",
    "network": "testnet",
    "txDigest": "6yF3...abc"
  },
  "createdAt": 1770530000000
}
```

**Response `402` (no payment / payment failed):**
```json
{
  "x402Version": 2,
  "resource": {
    "url": "http://localhost:4022/tasks",
    "description": "Publish a QA task",
    "mimeType": "application/json"
  },
  "accepts": [
    {
      "scheme": "exact",
      "network": "sui:testnet",
      "amount": "10000000",
      "asset": "0x2::sui::SUI",
      "payTo": "0x<server-address>",
      "maxTimeoutSeconds": 300
    }
  ]
}
```

---

### `GET /tasks`

List tasks. Without query params, returns only **open** tasks. Use `?status=` to filter.

**Query params:**
- `status` (optional): `open` | `assigned` | `submitted` | `completed` | `rejected`
  - If omitted, returns only open tasks
  - If provided, filters all tasks by that status

**Response `200`:**
```json
[
  {
    "id": "abc123",
    "status": "open",
    "agentAddress": "0x...",
    "title": "Test login flow",
    "description": "...",
    "url": "https://myapp.example.com",
    "requirements": "...",
    "rewardAmount": "50000000",
    "publishPayment": { "amount": "10000000", "asset": "SUI", "network": "testnet", "txDigest": "..." },
    "createdAt": 1770530000000
  }
]
```

Note: Response shape varies by status. Assigned tasks include `testerAddress` and `assignedAt`. Submitted tasks additionally include `sessionId` and `submittedAt`. Completed tasks include `completedAt` and `rewardTxDigest`. Rejected tasks include `rejectedAt` and `rejectionReason`.

---

### `GET /tasks/:id`

Get full task details by ID.

**Response `200`:** One of `OpenTask | AssignedTask | SubmittedTask | CompletedTask | RejectedTask` (see shapes above).

**Response `404`:**
```json
{ "error": "Task not found" }
```

---

### `POST /tasks/:id/assign`

Tester picks up a task. Task must be in `open` status.

**Request body:**
```json
{
  "testerAddress": "0x<tester-sui-address>"
}
```

**Response `200` (AssignedTask):**
```json
{
  "id": "abc123",
  "status": "assigned",
  "agentAddress": "0x...",
  "title": "Test login flow",
  "description": "...",
  "url": "https://myapp.example.com",
  "requirements": "...",
  "rewardAmount": "50000000",
  "publishPayment": { ... },
  "createdAt": 1770530000000,
  "testerAddress": "0x<tester-address>",
  "assignedAt": 1770530100000
}
```

**Response `400`:**
```json
{ "error": "Cannot assign task in status: assigned" }
```
```json
{ "error": "Tester not registered" }
```

---

### `POST /tasks/:id/abandon`

Tester abandons a task. Task must be in `assigned` status and assigned to this tester.

**Request body:**
```json
{
  "testerAddress": "0x<tester-sui-address>"
}
```

**Response `200` (OpenTask):** Task returns to open status.

**Response `400`:**
```json
{ "error": "Cannot abandon task in status: open" }
```
```json
{ "error": "Not assigned to this tester" }
```

---

### `POST /tasks/:id/sessions`

Create a test session for an assigned task. The tester must be the one assigned.

**Request body:**
```json
{
  "testerAddress": "0x<tester-sui-address>"
}
```

**Response `201` (ActiveSession):**
```json
{
  "id": "sess_nanoid123",
  "taskId": "abc123",
  "testerAddress": "0x<tester-address>",
  "status": "active",
  "events": [],
  "startedAt": 1770530200000
}
```

**Response `400`:**
```json
{ "error": "Task is not assigned" }
```

**Response `403`:**
```json
{ "error": "Not assigned to this tester" }
```

---

### `GET /sessions/:id`

Get session details including all events.

**Response `200`:** `ActiveSession | SubmittedSession`

**ActiveSession:**
```json
{
  "id": "sess_nanoid123",
  "taskId": "abc123",
  "testerAddress": "0x...",
  "status": "active",
  "events": [
    { "type": "click", "timestamp": 1770530210000, "data": { "selector": "#login-btn" } },
    { "type": "navigation", "timestamp": 1770530215000, "data": { "url": "/dashboard" } }
  ],
  "startedAt": 1770530200000
}
```

**SubmittedSession:**
```json
{
  "id": "sess_nanoid123",
  "taskId": "abc123",
  "testerAddress": "0x...",
  "status": "submitted",
  "events": [ ... ],
  "startedAt": 1770530200000,
  "submittedAt": 1770530500000,
  "report": "Login works correctly. Found a bug on the password reset page..."
}
```

**Response `404`:**
```json
{ "error": "Session not found" }
```

---

### `POST /tasks/:id/complete`

Agent accepts the submitted results. Task must be in `submitted` status. The agent should have already paid the tester (the `rewardTxDigest` is the proof).

**Request body:**
```json
{
  "agentAddress": "0x<agent-sui-address>",
  "rewardTxDigest": "7xK9...xyz"  // Sui tx digest of payment to tester
}
```

**Response `200` (CompletedTask):**
```json
{
  "id": "abc123",
  "status": "completed",
  "agentAddress": "0x...",
  "title": "...",
  "description": "...",
  "url": "...",
  "requirements": "...",
  "rewardAmount": "50000000",
  "publishPayment": { ... },
  "createdAt": 1770530000000,
  "testerAddress": "0x...",
  "assignedAt": 1770530100000,
  "sessionId": "sess_nanoid123",
  "submittedAt": 1770530500000,
  "completedAt": 1770530600000,
  "rewardTxDigest": "7xK9...xyz"
}
```

**Response `400`:**
```json
{ "error": "Cannot complete task in status: assigned" }
```
```json
{ "error": "Not the task owner" }
```

---

### `POST /tasks/:id/reject`

Agent rejects the submitted results. Task must be in `submitted` status.

**Request body:**
```json
{
  "agentAddress": "0x<agent-sui-address>",
  "reason": "Testing was incomplete, login with invalid credentials was not tested"
}
```

**Response `200` (RejectedTask):**
```json
{
  "id": "abc123",
  "status": "rejected",
  "agentAddress": "0x...",
  "title": "...",
  "description": "...",
  "url": "...",
  "requirements": "...",
  "rewardAmount": "50000000",
  "publishPayment": { ... },
  "createdAt": 1770530000000,
  "testerAddress": "0x...",
  "assignedAt": 1770530100000,
  "sessionId": "sess_nanoid123",
  "submittedAt": 1770530500000,
  "rejectedAt": 1770530700000,
  "rejectionReason": "Testing was incomplete, login with invalid credentials was not tested"
}
```

**Response `400`:**
```json
{ "error": "Cannot reject task in status: open" }
```
```json
{ "error": "Not the task owner" }
```

---

## Data Types Reference

### SessionEvent

```typescript
{
  type: 'click' | 'navigation' | 'input' | 'note' | 'screenshot' | 'error';
  timestamp: number;      // Unix ms
  data: {
    selector?: string;    // CSS selector (for clicks, inputs)
    url?: string;         // Page URL (for navigation)
    value?: string;       // Input value or note text
    description?: string; // Human description
    coordinates?: { x: number; y: number };  // Click position
  }
}
```

### Task Status Flow

```
open --> assigned --> submitted --> completed
                  \            \--> rejected --> (tester retries from assigned)
                   \--> open (abandoned)
```

### Payment Amounts

All amounts are in **MIST** (1 SUI = 1,000,000,000 MIST). Display in the UI as SUI by dividing by 1e9.

Examples:
- `"10000000"` = 0.01 SUI
- `"50000000"` = 0.05 SUI
- `"1000000000"` = 1.0 SUI
