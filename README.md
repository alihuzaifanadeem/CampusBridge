# CampusBridge

CampusBridge is a responsive university networking prototype for students, faculty, and alumni. The interface follows the provided screen designs and the project report's role-based requirements. It uses React, FastAPI, and PostgreSQL.

## Run the application

The simplest setup uses Docker Compose. Generate private secrets with `python scripts/configure_security.py` (use `--rotate-existing` when upgrading an existing running database), then run:

```sh
docker compose up --build
```

Open [http://localhost:5173](http://localhost:5173). The API is available at [http://localhost:8000](http://localhost:8000), with interactive API documentation at [http://localhost:8000/docs](http://localhost:8000/docs).

A one-shot migration service creates/updates PostgreSQL tables. The API runs as a restricted database user; demo seeding and demo UI sign-in are disabled. Docker serves a built frontend through Caddy. See [SECURITY.md](SECURITY.md) for JWT/refresh sessions, OAuth setup, secrets, and HTTPS production deployment.

## Continuous integration

[GitHub Actions](.github/workflows/ci-cd.yml) runs on pull requests and pushes to `main`. It generates disposable secrets, builds the full Docker stack, runs the authentication and profile regression tests against PostgreSQL, and checks the frontend and proxied API. Test volumes are removed after each run. It has no production server credentials, does not publish images, and does not deploy or modify the local database. Deployment can be added after the production server, domain, and backup procedure are configured. Keep production secrets on that host, not in the repository or GitHub build logs.

### PostgreSQL data and schema

Docker Compose runs PostgreSQL 16 in the `database` service. FastAPI connects to it at `database:5432` on Compose's private network. The database is also available to desktop tools on `127.0.0.1:5433`; this alternate port avoids colliding with a locally installed PostgreSQL server on port 5432. The database files are kept in the named Docker volume `campusbridge-data`, not in a source-code folder. The PostgreSQL engine and session are configured in `backend/app/database/connection.py`, and ORM models are in `backend/app/database/models.py`. The migration service updates the schema before the API starts. To inspect the database from a terminal, run:

```sh
docker compose exec database psql -U campusbridge -d campusbridge
```

`docker compose down` stops the containers and preserves the database and uploaded-cover images. They remain available the next time you run `docker compose up`.

To use the pgAdmin 4 desktop app, first start the Compose services, then register a server in pgAdmin (**Object → Register → Server**). Set the server name to `CampusBridge Docker`; on the **Connection** tab use host `127.0.0.1`, port `5433`, maintenance database `campusbridge`, username `campusbridge`, and the generated `POSTGRES_PASSWORD` from your private `.env`. Expand **Servers → CampusBridge Docker → Databases → campusbridge → Schemas → public → Tables**. To view table contents, right-click a table and choose **View/Edit Data → All Rows**.

### Run services separately

Start PostgreSQL and configure `DATABASE_URL`, `JWT_SECRET`, `OAUTH_SESSION_SECRET`, `PUBLIC_ORIGIN`, and `APP_ENV` as described in SECURITY.md. Run the migration service before starting the API. Then, from `backend/`, create a Python virtual environment, install `requirements.txt`, and start the API:

```sh
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload
```

From `frontend/`, install the JavaScript packages and start Vite:

```sh
npm install
npm run dev
```

Vite proxies `/api` requests to `http://localhost:8000` by default. Set `VITE_API_TARGET` if the API runs at a different address.

## Authentication and accounts

Use an approved account with its own password. The former public demo password and one-click demo entry are retired. If upgrading, run `python scripts/rotate_demo_credentials.py`; replacement passwords for affected accounts are saved only to ignored `.local/account-credentials.json`.

Google/Microsoft sign-in appears when registered provider credentials are configured. Link an existing approved account from Settings first. See [SECURITY.md](SECURITY.md) for exact configuration and callback URLs.

### Sports Department HOD

University athlete status and sports records are managed only by the Sports Department HOD. Students cannot enable the athlete badge or change competition and medal counts in Profile settings. The HOD uses **Sports Department** in the sidebar to find a student, verify athlete status, enter sports, medals and yearly competition entries, and view totals across all active student athletes. The report uses the saved records; it shows empty states until the HOD enters data.

The HOD workspace has separate **Department report** and **Manage athletes** views. The report charts competition entries by sport and year, medals by sport, athletes by campus, and top athletes. **Download CSV** exports the current department totals and breakdowns. **Print / Save PDF** opens the browser print dialog with a report-only layout; choose a printer or Save as PDF there. The report contains actual saved records and therefore begins with zero values until athletes are verified and results entered.

For an existing local database, provision the requested Sheraz account once with `docker compose exec -T api python create_sports_hod.py > .local/sports-hod-credentials.txt`. The script generates a unique password and writes it only to that ignored local file. Sign in as `sheraz.sports@campusbridge.edu` with the password in the file. Keep the file private. Fresh development demo seeds also create Sheraz when `SEED_DEMO_DATA=true` and an explicit strong `DEMO_PASSWORD` is configured. Public registration does not grant the HOD role.

## Implemented modules

- University-approved registration, Argon2id password login, standard JWT access tokens, rotating HttpOnly refresh cookies, server-side logout, optional OAuth/OIDC with PKCE, role-aware navigation, and profile editing.
- Student, faculty, and alumni identity badges and profile views.
- Account signup requests are held for admin review before a user account is created; student requests require a university student ID and front/back card images that admins can inspect before approval. Card images are stored privately in PostgreSQL while pending and deleted after approval or rejection.
- Searchable faculty directory with department, expertise, campus, and availability filters.
- Academic feed with campus/category filtering, post creation, author-only post deletion, image and document attachments, comments, likes, saves, and a saved-discussions view. Uploaded images appear directly in feed posts; clicking one opens a same-page viewer with the post details and discussion. Posts without images keep a text-only layout. Images and documents can be up to 20 MB each, with up to five attachments per post. Attachments persist in the Docker `campusbridge-media` volume; their metadata is stored with each post in PostgreSQL.
- Post view counts start at zero and increase once per signed-in account when the post enters view. The feed's Like control offers Like, Celebrate, Support, Love, Insightful, and Funny reactions on hover or keyboard focus; reactions are stored per account, and choosing one plays a short animation. The former Join discussion button is removed; the comment icon opens the discussion.
- Uploaded PowerPoint (`.ppt` and `.pptx`) files appear as slide viewers inside posts, with left/right arrows on the slide, a compact slide count in the header, and an optional download link. The API converts presentations to cached slide previews on demand using LibreOffice and Poppler, including files uploaded before this feature was added. Local API runs need `libreoffice` and `pdftoppm`/`pdfinfo` installed; the Docker image includes them.
- Refresh the home feed without reloading the application with the feed refresh button or by double-clicking **Home feed**.
- Student consultation requests and faculty approval, decline, and reschedule actions. Faculty approval requires choosing a concrete 30-minute day and time matching the student's preferred day and/or time. The day dropdown shows day names only. When a weekly schedule exists, it lists only days with published consultation hours; the selected day's hours appear below it, and the meeting must fit inside one of those blocks. When no weekly schedule exists, Monday through Friday are available from 8:30 AM to 6:00 PM. A request for 1:00 PM cannot be approved if the consultation block ends at 1:00 PM; faculty can suggest another published time for the student to accept. The confirmed or proposed day and time appear on both accounts. Students can accept a suggestion, request another working day and time, or cancel.
- Older approved requests with no recorded meeting time show **Set meeting time** on the faculty Assistance requests page. This saves a confirmed day and time without changing the request's approved status.
- Faculty availability, weekly schedule blocks, and a student-facing profile preview.
- Faculty-only cross-department collaboration requests and responses.
- Account-specific notifications support opening the related request or collaboration, marking items read, deleting one notification, and clearing the inbox. Deletion hides only the notification; requests and posts remain available. Read and dismissed state persist in PostgreSQL.
- Admin account management, signup approval/rejection, verification and activation controls for every role, and post moderation. The account directory has a separate **Sports HOD** filter and opens each member's profile from its card. Content moderation supports searching and filtering posts by category and campus; selecting a post opens an in-page preview before removal.
- Each user can edit their own banner in **Profile settings → Profile banner**: choose a theme or upload a PNG, JPG, or WebP image (up to 2 MB; recommended 1600 × 300 px), set display width (320–2400 px) and height (100–500 px), then select **Save banner**. Images persist in `campusbridge-media` and each account's settings in PostgreSQL `users.profile_cover`. The authenticated `/api/auth/me/profile-cover` endpoint changes only the signed-in user's banner; the former admin shared-banner endpoint is removed.
- Each signed-in user can upload or remove their own PNG, JPG, or WebP profile photo (up to 10 MB); photos appear on avatars throughout the app and persist in `campusbridge-media`.
- Faculty and the Sports Department HOD can edit the title shown below their name (for example, “Senior Lecturer · Head, FYDP Committee”) in **Profile settings → Profile title**. Students update their semester and alumni update their class year in Profile settings; account roles are managed by administrators. On phone-width screens, the feed hides the example faculty/events/trends sidebar and keeps campus, sort, and refresh controls together. Personal profiles hide the Community members and Skills & interests cards, and Profile settings hides the Account security and Notifications side cards on phones.
- Role-specific sidebar navigation in a fixed-height, independently scrollable sidebar.

### Consultation time proposals

Students use the same **Request a consultation** form from the faculty directory, a faculty profile, or **Assistance requests → New request**. New request has a searchable verified-faculty picker backed by the API, so faculty beyond the first page of directory results can be found by name, department, or campus. After selecting a faculty member, the form shows the topic, message, preferred day, and preferred timing fields. If a weekly schedule is published, students must choose a day with a consultation block and one of its available 30-minute start times; Flexible is unavailable. A published schedule without consultation hours cannot receive a request until consultation hours are added. If no weekly schedule is published, students may choose Flexible with an optional time or choose Monday through Friday with a time between 8:30 AM and 5:30 PM. Faculty then confirms the concrete meeting time. The API enforces these rules as well as the form.

Faculty use **Assistance requests → Suggest new time** to choose a day and start time from their published consultation hours. The request then shows the proposed time to the student with **Accept faculty time**, **Request another time**, and **Cancel request** actions. **Accept faculty time** is on the request card; the **Request another time** dialog only submits an alternative. Its day list includes only days with published consultation blocks, and the chosen 30-minute start must fit inside one of those blocks. The API enforces the same rule. Accepting changes the request to Approved. A student's alternative returns it to Pending so faculty can respond again. The Assistance requests page checks for updates while open and focused, and **Refresh requests** fetches changes immediately without reloading the site.

After approval, either participant can cancel the consultation or request a different time. A student's new time returns the request to Pending for faculty review; a faculty member's new proposal changes it to Rescheduled for the student to accept. The previous approval is no longer active while the change is pending. New times must fit a 30-minute consultation block, or a weekday between 8:30 AM and 6:00 PM if the faculty member has no published schedule. Cancelled, declined, and completed requests have **Remove from history**. Removing history hides the request only for that participant; the other participant can still see their copy. When both remove it, the database row is deleted. Active requests must be cancelled before removal.

Either participant can mark an approved consultation **Completed** after the meeting. **Clear history** in Assistance/Consultation requests removes all cancelled, declined, and completed consultations from that participant's list in one action. Pending, approved, and rescheduled consultations remain. A confirmation shows how many records will be removed; the other participant's history is unaffected. Individual **Remove from history** also supports completed consultations.

During migration, older requests marked Rescheduled without a saved faculty day or time return to Pending. No faculty time can be recovered from those records; the faculty member must submit a new suggestion before the student can accept it.

## Project structure

```text
frontend/                  React application and Vite configuration
backend/
  app/main.py              FastAPI routes and application startup
  app/database/            PostgreSQL connection, sessions, and SQLAlchemy models
docs/                       Requirement analysis and design-to-implementation mapping
```

## Prototype boundaries

The provided report does not specify an approved university email domain, identity provider credentials, or a mail service. Registration therefore accepts a valid email address without domain verification; Google and Microsoft buttons explain that OAuth setup is pending; password recovery and outbound notifications are not connected to email. The current schedule editor stores weekly time blocks without conflict detection or calendar integration. Admin reports, announcements, database backup/recovery, and system monitoring are described in the report but are not implemented in this prototype. API schema creation uses SQLAlchemy `create_all`; production schema changes should use versioned migrations and an institution-approved deployment setup.

The page examples, profile numbers, events, and seeded accounts are demonstration data, not live university records.
