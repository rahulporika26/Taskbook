# Taskbook

## Project overview

Taskbook is a full-stack task manager built for the KoderTroop assessment. Each user has a private task list and schedule.

AI assistance was used for implementation, testing and documentation. See the [implementation plan](PLAN.md) and [verification report](VERIFICATION.md).

## Technology stack

- **Frontend** — React, Vite, React Context and Apollo Client
- **Backend** — Node.js, Express, Apollo Server, GraphQL, JWT and bcryptjs
- **Data services** — MongoDB 7 with Mongoose, Redis 7 and Elasticsearch 8.17.3
- **Testing** — Node.js test runner and Playwright Core

## Project architecture

Vite serves the React app in `client/` and proxies `/api` and `/graphql` to Express in `server/`. MongoDB stores users and tasks. Redis caches task lists and counts requests. Elasticsearch indexes task titles and descriptions.

## Core features

- Register, sign in and sign out.
- Create, view, edit, complete, reopen and delete your own tasks.
- Search titles and descriptions and filter by completion status on desktop or mobile.

## Bonus features

- Browse 10 tasks per page, newest first.
- Assign and filter by Low, Medium or High priority.
- Update your name, email or password. Email and password changes require your current password and revoke older sessions.
- Set deadlines in local time. The schedule shows open dated tasks across all pages and filters. In-app reminders appear in the final hour and again at the deadline.
- Redis enforces API request limits. HTTP 429 responses include a `Retry-After` delay in seconds.

## Technical decisions

| Choice | Reason |
|---|---|
| React and Vite | React components share login state through Context. Vite provides a development proxy and builds the frontend. |
| Node.js and Express | One JavaScript server handles both APIs and shares authentication and rate-limiting middleware. |
| REST and GraphQL | REST keeps account operations simple. GraphQL lets the task view request filtered results and page counts together. |
| MongoDB and Mongoose | MongoDB is the source of truth. Mongoose validates records and links tasks to users by ID, so email changes preserve ownership. |
| Redis | A 10-minute cache reduces repeat database reads. Atomic counters with 60-second expiry enforce request limits. |
| Elasticsearch | Full-text search matches titles and descriptions. Task changes update the index using the MongoDB task ID. |
| JWT and bcrypt | Signed tokens identify the account. Session versions invalidate older tokens after credential changes. bcrypt hashes passwords at cost 12. |
| Docker Compose | One configuration starts all three data services and preserves MongoDB and Elasticsearch data in named volumes. |
| Cache invalidation and isolation | Writes clear the owner's task list and rotate the cache version for filtered pages. MongoDB checks ownership again when retrieving search results. |

## Prerequisites

These instructions use Windows PowerShell. You need Git, Node.js 22.18 or newer with npm, and Docker Desktop with Docker Compose and Linux containers. Google Chrome is required only for the browser test.

## Local installation and setup

### 1. Clone the repository

Install Git first if needed with `winget install --exact --id Git.Git`, then reopen PowerShell. On the shared GitHub repository, copy **Code → HTTPS**. Run the following in the parent folder and paste the URL when prompted.

```powershell
$repo = Read-Host "GitHub HTTPS clone URL"
git clone $repo Taskbook
Set-Location Taskbook
```

If you already have a checkout, open its root folder containing `package.json` and `compose.yaml`. Run the remaining commands from that folder in each terminal.

### 2. Install prerequisites and dependencies

Run only the installation commands for software you need.

```powershell
winget install --exact --id OpenJS.NodeJS.LTS
winget install --exact --id Docker.DockerDesktop
winget install --exact --id Google.Chrome
```

Start Docker Desktop, complete any WSL 2 setup it requests and wait for the Linux engine to start. Reopen PowerShell in the project root and run the following commands.

```powershell
git --version
node --version
npm.cmd --version
docker compose version
npm.cmd ci
```

### 3. Configure environment variables

`JWT_SECRET` is the only required variable. The API requires at least 32 characters. This command creates a private signing key from 48 random bytes in the root `.env` file. It leaves an existing file unchanged.

```powershell
if (-not (Test-Path .env)) {
    node -e "require('fs').writeFileSync('.env','JWT_SECRET='+require('crypto').randomBytes(48).toString('hex'),{flag:'wx'})"
}
```

If `.env` already exists, confirm it defines `JWT_SECRET`. Keep it private. The API and tests must use the same key.

### 4. Start MongoDB, Redis and Elasticsearch

```powershell
docker compose up -d
docker compose ps
```

Compose starts `mongo` on port 27017, `redis` on 6379 and `elastic` on 9200. All three bind to `127.0.0.1`.

### 5. Verify the data services

```powershell
docker compose exec -T mongo mongosh --quiet --eval "db.runCommand({ping:1})"
docker compose exec -T redis redis-cli ping
(Invoke-RestMethod http://127.0.0.1:9200/_cluster/health).status
```

Expect MongoDB to return `ok: 1`, Redis to return `PONG` and Elasticsearch to report `yellow` or `green`. Elasticsearch can take a minute to start. Retry the check or inspect `docker compose logs --tail 40 elastic`. If Docker cannot connect to its engine, check that Docker Desktop is running.

### 6. Start the backend

In terminal 1, run `npm.cmd run api`. Wait for `Taskbook API ready on port 4000`. Leave the terminal open.

### 7. Start the React frontend

In terminal 2, run `npm.cmd run dev`. Leave it running. The browser test expects port 5173. If Vite selects another port, free port 5173 and restart Vite.

### 8. Use Taskbook

Open [http://localhost:5173](http://localhost:5173). Select **Create an account**, register with an email and password, then select **+ New task**. Enter a title, description, priority and optional deadline. Save the task, search for it and use the checkbox to complete or reopen it.

Completing a task suppresses reminders. Reopening restores applicable reminders. To clear a deadline, select **Edit → Remove due date → Save task**. Use **My profile** to edit account details.

### 9. Run the tests

Use terminal 3. Integration and browser tests create temporary accounts and clean up their records.

| Command | Coverage and requirements |
|---|---|
| `node --env-file=.env --test server/unit.test.js` | Five unit tests. No running services required. |
| `npm.cmd test` | Unit and integration tests, 10 results including nested checks. Requires the API and data services. |
| `npm.cmd run browser` | One Chrome workflow. Requires both servers and the data services. |
| `npm.cmd audit` | Optional dependency check against the npm registry. Requires network access. |

The unit-only command repeats checks included in `npm.cmd test`. Repeated runs can reach rate limits. If you receive HTTP 429, wait for the indicated delay.

### 10. Build the production frontend

Run `npm.cmd run build` in terminal 3. Vite writes the compiled frontend to `client/dist/`. The API runs separately.

### 11. Stop the application

Press Ctrl+C in the frontend and backend terminals. Then run `docker compose down` from the project root. Omit `-v` to retain the named data volumes. To restart, repeat steps 4–7.

## API endpoints

The API listens on `http://127.0.0.1:4000`. Send JSON request bodies and include `Authorization: Bearer <token>` on protected requests. The browser keeps the two-hour token in memory. Reloading requires signing in again.

| Method and path | Purpose | Authentication |
|---|---|---|
| `POST /api/register` | Register with email and password | Public |
| `POST /api/login` | Obtain a JWT | Public |
| `GET /api/profile` | Read name and email | Required |
| `PATCH /api/profile` | Update profile or password | Required |
| `POST /graphql` | Query or change tasks | Required |

Queries include `getTasks`, `searchTasks`, `taskPage` and `schedule`. Mutations include `createTask`, `updateTask` and `deleteTask`.

```graphql
query {
  taskPage(keywords: "meeting", completed: false, priority: High, page: 1, pageSize: 10) {
    total
    page
    items { id title priority dueAt }
  }
}
```

Use an ISO date-time with `Z` or a UTC offset for `dueAt`. On update, omit it to preserve the deadline or send `null` to remove it.

## Known limitations

- The data services run locally without authentication. Do not expose their ports publicly.
- Reminders require an open, signed-in app. Background tabs can delay notifications.
- Broad searches collect matching IDs in memory. The schedule loads all open dated tasks.
- `SYNC_FAILED` means MongoDB saved the change. The API retries synchronization every 15 seconds while running. Restarting it discards pending retries. A Redis outage returns HTTP 503 until rate limiting recovers.
- Email verification and password recovery are unavailable.
