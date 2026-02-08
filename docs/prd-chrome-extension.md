# PRD: Human-in-the-Loop QA Chrome Extension

## Overview

A Chrome extension that captures a tester's browser interactions during a QA session and sends them to the Human-in-the-Loop QA API. The extension records clicks, page navigations, form inputs, tester notes, and errors, then lets the tester write a final report and submit the session.

## User

The only user is the **Tester** (human). They install the extension, connect it to an active test session from the frontend, and the extension passively records their interactions while they test the target app.

## Core Workflow

1. Tester picks up a task and creates a session on the frontend
2. Tester gets a **session ID** from the frontend
3. Tester opens the Chrome extension popup and enters the session ID + API URL
4. Tester clicks "Start Recording"
5. Extension begins capturing events on the active tab
6. Events are batched and sent to the API every few seconds
7. Tester can add manual notes at any time via the extension popup
8. When done, tester writes a final report in the extension popup
9. Tester clicks "Submit Report" to finalize the session
10. Extension stops recording

## Features

### 1. Session Connection
- Popup UI with two fields: **API URL** (default: `http://localhost:4022`) and **Session ID**
- "Connect" button that validates the session exists via `GET /sessions/:id`
- Shows session status (active/submitted), task title, and task URL
- Stores connection in `chrome.storage.local` so it persists across popup closes

### 2. Event Recording (Content Script)

The content script runs on all pages and captures:

| Event Type | Trigger | Data Captured |
|---|---|---|
| `click` | `mousedown` on any element | CSS selector path, coordinates `{x, y}`, element text (truncated) |
| `navigation` | `window.location` changes, `popstate`, History API | New URL |
| `input` | `input`/`change` events on form elements | CSS selector, value (passwords masked as `***`) |
| `error` | `window.onerror`, `unhandledrejection` | Error message, stack trace (truncated) |

**Event format sent to API:**
```json
{
  "type": "click",
  "timestamp": 1770530210000,
  "data": {
    "selector": "button.login-btn",
    "coordinates": { "x": 340, "y": 520 },
    "description": "Clicked 'Log In' button"
  }
}
```

**Batching:** Events are queued in memory and flushed to the API every 5 seconds or when the queue reaches 20 events, whichever comes first.

### 3. Manual Notes (Popup)
- Text input in the popup to add notes at any time
- "Add Note" button sends a `note` event:
```json
{
  "type": "note",
  "timestamp": 1770530300000,
  "data": {
    "description": "The submit button has no loading state"
  }
}
```

### 4. Screenshot Capture (Popup)
- "Take Screenshot" button in the popup
- Uses `chrome.tabs.captureVisibleTab()` to grab the current tab
- Sends as a `screenshot` event with a base64 data URL in `value`:
```json
{
  "type": "screenshot",
  "timestamp": 1770530350000,
  "data": {
    "description": "Screenshot of login page error",
    "value": "data:image/png;base64,iVBOR..."
  }
}
```

### 5. Report & Submit (Popup)
- Multi-line text area for the final report
- "Submit Report" button calls `POST /sessions/:id/submit`
- On success: shows confirmation, stops recording, disables further input
- On error: shows error message, lets tester retry

### 6. Status Indicator
- Badge on the extension icon:
  - Gray: not connected
  - Green + "REC": actively recording
  - Blue: session submitted
- Popup header shows: session ID, event count, recording duration

## Popup UI Layout

```
+------------------------------------------+
|  Human-in-the-Loop QA Tester             |
+------------------------------------------+
|                                          |
|  API URL:  [http://localhost:4022    ]    |
|  Session:  [paste-session-id-here   ]    |
|  [ Connect ]                             |
|                                          |
+------------------------------------------+
|  Status: Recording                       |
|  Task: "Test login flow"                 |
|  Events: 23 captured                     |
|  Duration: 4m 32s                        |
+------------------------------------------+
|                                          |
|  Note: [                            ]    |
|  [ Add Note ]    [ Take Screenshot ]     |
|                                          |
+------------------------------------------+
|                                          |
|  Final Report:                           |
|  [                                  ]    |
|  [                                  ]    |
|  [                                  ]    |
|                                          |
|  [ Submit Report ]    [ Stop / Abandon ] |
|                                          |
+------------------------------------------+
```

## Architecture

```
popup.html / popup.js
  |
  |-- Reads/writes chrome.storage.local (sessionId, apiUrl, events queue)
  |-- Sends notes and screenshots via API
  |-- Submits final report via API
  |
  v
background.js (Service Worker)
  |
  |-- Manages event queue
  |-- Flushes events to API on interval (every 5s)
  |-- Updates badge icon/text
  |
  v
content.js (Content Script, runs on all pages)
  |
  |-- Listens for DOM events (click, input, navigation, error)
  |-- Builds SessionEvent objects
  |-- Sends events to background.js via chrome.runtime.sendMessage
```

## Tech Recommendations
- Manifest V3
- TypeScript (shared types with the API if possible)
- Vanilla JS/HTML for popup (keep it lightweight)
- No frameworks needed for the popup

---

## API Endpoints Reference

**Base URL:** Configurable, default `http://localhost:4022`

The Chrome extension uses only **3 endpoints**. All request/response bodies are JSON.

---

### `GET /sessions/:id`

Validate that a session exists and check its status. Called when the tester clicks "Connect".

**Response `200` (ActiveSession):**
```json
{
  "id": "sess_nanoid123",
  "taskId": "abc123",
  "testerAddress": "0x<tester-address>",
  "status": "active",
  "events": [
    {
      "type": "click",
      "timestamp": 1770530210000,
      "data": { "selector": "#login-btn", "coordinates": { "x": 340, "y": 520 } }
    },
    {
      "type": "navigation",
      "timestamp": 1770530215000,
      "data": { "url": "https://myapp.example.com/dashboard" }
    }
  ],
  "startedAt": 1770530200000
}
```

**Response `200` (SubmittedSession):**
```json
{
  "id": "sess_nanoid123",
  "taskId": "abc123",
  "testerAddress": "0x<tester-address>",
  "status": "submitted",
  "events": [ ... ],
  "startedAt": 1770530200000,
  "submittedAt": 1770530500000,
  "report": "Login works correctly. Found a bug..."
}
```

**Response `404`:**
```json
{ "error": "Session not found" }
```

**Extension behavior:**
- If `status === "active"`: enable recording, show task info
- If `status === "submitted"`: show "already submitted" message, disable recording
- If `404`: show "invalid session ID" error

---

### `POST /sessions/:id/events`

Send a batch of captured events. Called automatically every 5 seconds by the background service worker.

**Request body:**
```json
{
  "events": [
    {
      "type": "click",
      "timestamp": 1770530210000,
      "data": {
        "selector": "button.login-btn",
        "coordinates": { "x": 340, "y": 520 },
        "description": "Clicked 'Log In' button"
      }
    },
    {
      "type": "navigation",
      "timestamp": 1770530215000,
      "data": {
        "url": "https://myapp.example.com/dashboard"
      }
    },
    {
      "type": "input",
      "timestamp": 1770530212000,
      "data": {
        "selector": "input#email",
        "value": "test@example.com"
      }
    },
    {
      "type": "note",
      "timestamp": 1770530300000,
      "data": {
        "description": "The submit button has no loading state"
      }
    },
    {
      "type": "screenshot",
      "timestamp": 1770530350000,
      "data": {
        "description": "Login page error state",
        "value": "data:image/png;base64,iVBOR..."
      }
    },
    {
      "type": "error",
      "timestamp": 1770530400000,
      "data": {
        "description": "Uncaught TypeError: Cannot read property 'value' of null",
        "value": "TypeError: Cannot read property 'value' of null\n    at HTMLButtonElement..."
      }
    }
  ]
}
```

**Response `200`:**
```json
{
  "eventCount": 47
}
```

`eventCount` is the **total** number of events in the session (not just this batch). Useful for the popup status display.

**Response `400`:**
```json
{ "error": "Session is not active" }
```

**Extension behavior:**
- On success: update popup event count display, clear sent events from local queue
- On `400` ("not active"): stop recording, session was already submitted elsewhere
- On network error: keep events in queue, retry on next flush cycle

---

### `POST /sessions/:id/submit`

Submit the final report and close the session. Called when the tester clicks "Submit Report". This also transitions the parent task to `submitted` status on the backend.

**Request body:**
```json
{
  "report": "## Summary\nTested the login flow with valid and invalid credentials.\n\n## Findings\n1. Login with valid credentials works correctly\n2. Invalid password shows appropriate error\n3. BUG: Empty email field does not show validation error\n\n## Steps Reproduced\n1. Navigated to /login\n2. Entered valid credentials -> redirected to /dashboard\n3. Logged out, entered wrong password -> saw 'Invalid credentials' error\n4. Cleared email field, clicked Login -> no error shown (bug)"
}
```

**Response `200` (SubmittedSession):**
```json
{
  "id": "sess_nanoid123",
  "taskId": "abc123",
  "testerAddress": "0x<tester-address>",
  "status": "submitted",
  "events": [
    { "type": "click", "timestamp": 1770530210000, "data": { "selector": "#login-btn" } },
    { "type": "navigation", "timestamp": 1770530215000, "data": { "url": "/dashboard" } }
  ],
  "startedAt": 1770530200000,
  "submittedAt": 1770530500000,
  "report": "## Summary\nTested the login flow..."
}
```

**Response `400`:**
```json
{ "error": "Session is not active" }
```

**Extension behavior:**
- On success: stop recording, update badge to blue, show "Submitted successfully" message, disable all inputs
- On error: show error, let tester retry
- Flush any remaining queued events BEFORE submitting the report

---

## Data Types Reference

### SessionEvent

The extension creates these objects and sends them in batches.

```typescript
interface SessionEvent {
  type: 'click' | 'navigation' | 'input' | 'note' | 'screenshot' | 'error';
  timestamp: number;  // Date.now() — Unix milliseconds
  data: {
    selector?: string;     // CSS selector of interacted element
    url?: string;          // Page URL (for navigation events)
    value?: string;        // Input value, note text, screenshot base64, error stack
    description?: string;  // Human-readable description of what happened
    coordinates?: {        // Click position relative to viewport
      x: number;
      y: number;
    };
  };
}
```

### Event Type Guidelines

| Type | Required `data` fields | Optional `data` fields |
|---|---|---|
| `click` | `selector` | `coordinates`, `description` |
| `navigation` | `url` | `description` |
| `input` | `selector`, `value` | `description` |
| `note` | `description` | — |
| `screenshot` | `value` (base64 data URL) | `description` |
| `error` | `description` (error message) | `value` (stack trace) |

### CSS Selector Generation

When capturing clicks and inputs, generate a unique CSS selector for the element. Priority:
1. `#id` if element has an ID
2. `[data-testid="..."]` if present
3. `tag.class1.class2` path from the nearest unique ancestor
4. Fallback: `tag:nth-child(n)` path

Keep selectors under 200 characters. Truncate from the left if too long.

### Privacy Considerations

- Mask password input values as `"***"` (never send real passwords)
- Truncate input values to 500 characters max
- Screenshot data URLs can be large — consider compressing or limiting to 1MB
- Only capture events on the target app domain if possible (check task URL)

## Manifest V3 Permissions Needed

```json
{
  "permissions": [
    "activeTab",
    "storage",
    "tabs"
  ],
  "host_permissions": [
    "http://localhost:4022/*",
    "<all_urls>"
  ],
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["content.js"]
    }
  ],
  "background": {
    "service_worker": "background.js"
  },
  "action": {
    "default_popup": "popup.html",
    "default_icon": "icon.png"
  }
}
```

Note: `<all_urls>` in `content_scripts` is needed because the tester may test any website. In production, this could be narrowed to the specific task URL when a session starts.
