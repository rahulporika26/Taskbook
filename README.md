# Taskbook

A local task manager for Windows. Read PLAN.md for the assessment checklist. This implementation was developed with AI assistance. Review and test it before submission and check any rules in the invitation.

## Due dates and in-app reminders

1. Sign in, select **+ New task** and enter a title. Choose a local date and time under **Due date and time**, or leave it blank. Save the task.
2. Set the time more than one hour ahead to see **Upcoming**. Open **Schedule** to see every open dated task ordered by deadline, including tasks on other pages and outside the current search or filters.
3. Select **Edit**, move the deadline to two minutes ahead and save. A **Due soon** notification appears in the final hour. Dismiss it and keep the tab open. At the deadline a separate **Overdue** notification appears. Past dates are allowed and immediately overdue.
4. Complete the task to stop reminders. The saved date remains on the task. Reopen it to restore the reminder if applicable. To clear it entirely, choose **Edit → Remove due date → Save task**. Deleting a task also removes it from the schedule.

Notifications appear inside the signed-in app. No email, browser permissions, push service or external scheduler is needed. The UI checks time every five seconds, requests the schedule every 30 seconds and refreshes it after task changes and when the tab becomes visible. Dismissal applies to that task, deadline and reminder stage in the current tab session. If the app is closed, the next sign-in shows currently relevant reminders. No alerts are delivered while closed. Background tabs may be throttled.

The editor uses the browser time zone and previews the local time including its zone. The API accepts ISO date-times with Z or an explicit UTC offset and stores the instant in MongoDB. A nonexistent local time during a daylight-saving change is rejected. When clocks repeat a time, a new entry uses the earlier occurrence. An unchanged input preserves the original instant. The device clock must be accurate.

GraphQL TaskInput accepts an optional dueAt string such as `2030-06-01T10:00:00+05:30`. Omitting it on update preserves the date. Explicit null removes it. Old tasks require no migration. The authenticated schedule query returns only the owner's open dated tasks with id, title and dueAt. It is independent of task pagination and reads MongoDB directly.

## My profile

Sign in and select **My profile** in the task header. The dialog shows your saved name and email. Older accounts start with an empty name. Add a name of 1–80 characters and choose **Save profile**. No database migration or reset is needed.

To change the email, enter the new address and confirm your current password. Addresses are trimmed, lowercased and unique. A duplicate address returns an error without saving any part of the update. Check the address carefully because this local app does not verify ownership by email.

Choose **Change password** to enter the current password and type a different new one twice. Use at least eight characters, with a maximum of 72 UTF-8 bytes. Choose **Save password**. A successful password or email change keeps this tab signed in with a replacement token. Other sessions are rejected on their next protected request. A name-only change does not revoke sessions.

For a manual check, create a disposable account, add a task, then change all three profile fields. Select **Back to tasks**, sign out and sign in with the new email and password. Check that the saved name and task remain. Try a wrong current password, mismatched confirmation and a duplicate address to see the validation messages. Use the same workflow in a narrow window.

## Using priorities and pages

Choose Low (green), Medium (amber) or High (red) when creating or editing a task. Each badge includes text. Existing tasks without a priority appear as Medium, including when filtering. No migration or database reset is required.

Search the title or description and combine the results with the completion and priority menus. Previous and Next move through 10 tasks per page, newest first. Changing a filter or submitting a search returns to page one. Creating a task clears filters to show it. If the last item on a page disappears, the server moves the view to the last available page.

## 1. Open the project

Open VS Code. Choose File → Open Folder and select Assessment_project. Explorer on the left should show package.json. Choose Terminal → New Terminal. Use PowerShell. Paste one command at a time and press Enter. Leave out the surrounding Markdown fences.

```powershell
Get-Location
node -v
npm.cmd -v
git --version
docker compose version
```

The first line shows your current folder. Each remaining command prints a version. Use Node.js LTS (22.12 or newer), npm for packages, Git for history and Docker Desktop with WSL 2 for Linux services. If a command is missing and no installer is running, use the corresponding installation line. WinGet downloads and installs the named package. Review Windows prompts, then restart VS Code to refresh its list of commands.

```powershell
winget install --exact --id OpenJS.NodeJS.LTS
winget install --exact --id Git.Git
winget install --exact --id Docker.DockerDesktop
```

Start Docker Desktop and wait for its engine. Use Linux containers. If it requests a WSL update, run `wsl --update` and follow the restart instructions.

## 2. Prepare the workspace

```powershell
npm.cmd ci
Test-Path .env
```

The first command installs the versions in package-lock.json. Keep optional dependencies enabled so esbuild can use the platform binary from the lock file. The project declines two unnecessary postinstall scripts on npm versions supporting allowScripts. Using npm.cmd avoids the PowerShell script wrapper. The second command checks for the local configuration. Only if it returns False, generate a private signing key once.

```powershell
node -e "require('fs').writeFileSync('.env','JWT_SECRET='+require('crypto').randomBytes(48).toString('hex'),{flag:'wx'})"
```

This creates .env without overwriting an existing file. The API uses this secret to sign login tokens. Never share it.

## 3. Start the data services

```powershell
docker compose up -d
docker compose ps
Invoke-RestMethod http://127.0.0.1:9200/_cluster/health
docker compose exec redis redis-cli ping
docker compose exec mongo mongosh --quiet --eval "db.runCommand({ping:1})"
```

Compose reads compose.yaml, downloads images on first use and starts the three containers in the background. The second command lists them. Wait for Elasticsearch to report yellow or green, Redis to reply PONG and MongoDB to return ok equal to 1. Elasticsearch may take a minute. Check `docker compose logs --tail 40 elastic` for its last 40 log lines if unavailable. Check Docker memory and ports 9200, 6379 and 27017 if startup fails. Local development only. Data ports bind to loopback and database authentication is disabled. Do not expose these services publicly.

## 4. Run the app

In the first terminal run `npm.cmd run api`. It loads .env and starts Express on port 4000 after connecting to the services. Wait for the ready message. If it fails, check step 3 and restart this command.

Use the plus button in the terminal panel for a second terminal. Run `npm.cmd run dev`. Vite serves React and forwards API requests to Express. Ctrl-click the Local URL printed in this terminal, usually http://localhost:5173. Keep both terminals running.

## 5. Test

Run `node --env-file=.env --test server/unit.test.js` for five checks without Docker. Node loads the secret and checks dates and reminder boundaries, GraphQL operations, model defaults, invalid input and JWT authentication.

Open a third terminal. Run `npm.cmd run build` to compile the React site into client/dist. Run `npm.cmd test` with the API and services running. Node counts ten tests including five unit tests, the integration workflow and four nested checks. The integration test creates temporary accounts and cleans up their records. Use the same .env file for the API and tests.

For the browser test, install Google Chrome if needed and run `npm.cmd run browser` with both servers running and Vite on port 5173. Playwright Core runs Chrome in the background and tests the user interface with a temporary account. Chrome is only needed for this test. If Vite chooses a different port, close any duplicate Vite process and restart it. See VERIFICATION.md for results and limits.

Run `npm.cmd audit` to check the dependency lock file for published advisories. The package.json override pins @graphql-tools/utils to the patched version tested with Apollo Server. Recheck compatibility before upgrading. The local Elasticsearch index uses zero replicas because this project runs a single node.

Try these manual checks too.

1. Create an account. Add “Buy milk” with description “Grocery store”. Reload, sign back in and confirm it remains. Login tokens stay in memory for up to two hours. Reloading clears them.
2. Search for milk and then grocery. Each should return the task. Clear the box. Edit the title, tick the checkbox and switch between Open and Completed. Untick to reopen.
3. Sign out and register a second email. Neither list nor search should show the first task. Return to account one, delete the task and confirm it disappears from search.
4. Try a wrong password, duplicate registration and blank title. Look for clear feedback. Narrow the browser to phone width and check the buttons and forms.
5. Press Ctrl+C in each running app terminal to stop it. Run `docker compose down` to stop containers. Named volumes retain MongoDB and Elasticsearch data. Repeat steps 3 and 4 to restart.

## How the files work

- package.json defines the commands and libraries. client/vite.config.js forwards local requests to avoid separate browser origins.
- server/models.js defines users and tasks. MongoDB is the permanent record. Mongoose checks field types and timestamps.
- server/auth.js handles REST requests to POST /api/register and POST /api/login. bcrypt hashes passwords. The JWT identifies the owner on protected requests.
- server/index.js connects services and mounts Apollo Server at /graphql. server/tasks.js implements the four queries and three mutations. Redis saves separate lists for ten minutes. Writes clear the owner's list. Direct Elasticsearch updates keep the design simple. Search uses the index for matching IDs and rechecks ownership in MongoDB.
- client/Profile.jsx calls server/profile.js with a bearer token. GET /api/profile returns only name and email. PATCH /api/profile accepts name, email, currentPassword and newPassword. Sensitive updates require currentPassword and return a replacement token. Confirmation is checked in the browser. The server uses the signed account ID and checks the session version in MongoDB for both profile and GraphQL requests. The profile routes share a Redis limit of 30 requests per account per minute.
- client/main.jsx uses React Context for the current account and Apollo Client for task requests. A fresh client on login keeps accounts separate. client/style.css handles small screens.

### Backend pagination

The original getTasks and searchTasks queries still work without paging. For page metadata and results together, use this query with an authenticated request to /graphql.

```graphql
query {
  taskPage(keywords: "meeting", completed: false, priority: High, page: 1, pageSize: 10) {
    total
    page
    items { id title description priority completed }
  }
}
```

Page numbers start at 1. Page size defaults to 10 and accepts 1 through 50. Omit filters for all values. The UI shares one backend read between paged searchTasks and taskPage metadata. MongoDB applies filters before counting and paging, with ID as a tie-breaker. Redis caches non-search pages by user, version, filters, page and size for 600 seconds. Writes rotate the owner's version so stale pages are unreachable until they expire.

Elasticsearch returns matching IDs in batches of 1,000. The API gathers those IDs before querying MongoDB, so very broad searches may use significant memory. MongoDB is the source of truth. After a successful write, a cache or index failure returns SYNC_FAILED. The change is already saved. Restore the services and refresh the search instead of submitting the task again. While the API remains running it retries every 15 seconds using the latest stored task. A process restart discards pending retries. In that case a missed update may need reindexing or a task edit. A Redis outage prevents rate checks, so requests receive HTTP 503 until Redis reconnects.

### Request limits

server/limits.js uses atomic Redis counters with a 60-second window beginning at the first request. Login and registration each allow 30 requests per client IP per window. GraphQL allows 500 requests per IP and 100 authenticated requests per account. The local Vite proxy can make clients share an IP. Limits count HTTP requests, including test traffic.

HTTP 429 means the window is full. Wait the number of seconds in Retry-After before retrying. RateLimit-Limit and RateLimit-Remaining describe the last counter checked. Running tests repeatedly within a minute can reach shared limits. Avoid clearing Redis because other users may have cached data.

## 6. Review the local repository

This project already has Git history. Review the working tree, latest commit and tracked file list before sharing.

```powershell
git status --short
git log -1 --oneline
git ls-files
```

An empty status means there are no pending changes. Confirm that client/Reminders.jsx and client/deadlines.js are tracked and .env, node_modules, client/dist and the assessment PDF are excluded. Share only the reviewed repository when ready. Do not send a copy of your entire development folder.
