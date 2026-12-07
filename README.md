# Study HQ

A calm, editorial academic command center for university coursework, tasks, exams, spaced-repetition revision, focus sessions, notes, weekly resets, and real-data study analytics — designed for desktop browsers and iPhone Safari (PWA) with real-time Firebase Authentication and Cloud Firestore sync.

## Implemented Features

1. **Dashboard**: Prominent Next Up study recommendation with progress ring, Next Exam Countdown with quick date edit, real-data KPI cards (open/overdue tasks, study minutes, focus streak, due revisions, course mastery), Priority Queue, Next 7 Days chronological stream, and Active Course progress.
2. **Task Navigator**: Full CRUD with subtasks, tags, recurrence, reference URLs, search, multi-facet filters (course, category, priority, status, date window), sorting, grouping, overdue highlighting, bulk complete/delete with confirmation, and a transparent rule-based Smart Task Selector.
3. **Calendar**: Month, Week, Day, and Agenda views combining calendar events, task deadlines, and exams without duplicating recurring event occurrences.
4. **Courses & Semester**: Semester switcher and archiving plus per-course Overview, Tasks, Materials, Exams, Notes, Revision, Sessions, and Grades tabs (weighted averages strictly ignore ungraded assessments rather than treating null marks as zero).
5. **Exam Center**: Exam countdowns, single and bulk-paste syllabus checklists, distinct Covered vs. Confident tracking, past exam handling without negative countdowns, and an editable Draft Study Plan generator that deduplicates scheduled tasks via `sourcePlanKey`.
6. **Revision Engine**: Deterministic SM-2 spaced-repetition recall cards (`Again`, `Difficult`, `Good`, `Easy`) with overdue/due-today/upcoming buckets, focused flashcard review flow, and repeated-difficulty tracking.
7. **Focus Room**: Persistent timestamp-backed timer (`Focus`, `Short Break`, `Long Break`, `Custom`) that preserves elapsed/remaining state across reloads without counting paused time, linked to courses/tasks and session history.
8. **Knowledge Vault**: Searchable course-linked notes with tags, reference URLs, task links, clipboard copy, and debounced autosave with visible status.
9. **Progress & Analytics**: Real-data charts and tables (daily study minutes, weekly task completions, study time by course, exam syllabus confidence, 7-day workload) with date-range filters (`7D`, `14D`, `30D`, `All`).
10. **Weekly Reset**: Weekly reflection prompts and an editable Next Week Draft Planner supporting variable per-day study availability.
11. **Settings & Backups**: Instant Dark / Light / System themes, 4 accent presets (`amber`, `violet`, `teal`, `sage`), 12h/24h time, first day of week, timer durations, versioned JSON backup export and validated import (preview + merge/replace), optional sample CS data loader, and PWA install guidance.

## Architecture & Security

- **Authentication**: Firebase Authentication with Google Sign-In, Email/Password sign-in & sign-up, password reset, and an email-verification gate.
- **Database & Rules**: Cloud Firestore configured in `/firebase-applet-config.json` with hardened rules in `/firestore.rules` (verified against `/firebase-blueprint.json` and `/security_spec.md`), enforcing `request.auth.uid == ownerId`, verified emails, strict schema keys/limits, and relational parent checks.
- **Offline & PWA**: Configured via `vite-plugin-pwa` with Web App Manifest, Apple touch icon, and offline fallback page (`/public/offline.html`).

## Running Locally in VS Code

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Start the development server** (runs Vite on port 3000):
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.
3. **Run unit tests and checks**:
   ```bash
   npx --yes tsx --test tests/academics.test.ts tests/spacedRepetition.test.ts tests/backupAndDates.test.ts tests/analytics.test.ts tests/firestore.rules.test.ts
   npm run lint
   npx eslint firestore.rules
   npm run build
   ```

## Firebase Setup & Single-User Lockdown

1. **Configuration**: Firebase Web config and the provisioned Firestore database ID (`ai-studio-4857f1eb-178a-41d9-8134-d10f60adfc3e` on project `graphic-epsilon-tf6jr`) are stored in `/firebase-applet-config.json`.
2. **Email/Password Sign-In (Optional Manual Step)**: Google Sign-In is enabled by default. If you also want Email/Password login, enable **Email/Password** under **Firebase Console -> Authentication -> Sign-in method**.
3. **Restricting Registration to Only Your Account (Recommended for Single-User Use)**:
   - Sign in once with your personal email or Google account so your user record exists in Firebase Authentication.
   - In **Firebase Console -> Authentication -> Settings -> User actions**, uncheck **Enable create (sign-up)** so no new accounts can register.
   - Because `firestore.rules` scopes every document read and write to `request.auth.uid`, your academic data remains isolated to your verified account.

## Installing on Windows & iPhone 8 Plus

- **Windows (Chrome / Edge)**: Open the deployed app URL and click **Install App** in the header/Settings or the browser address bar install icon.
- **iPhone 8 Plus (iOS Safari)**: Open the deployed HTTPS URL in Safari, tap the **Share** button, scroll to **Add to Home Screen**, and confirm **Study HQ**.

## Deployment

Build the production bundle (`dist/`):
```bash
npm run build
```
Deploy `dist/` to Firebase Hosting (`firebase deploy --only hosting,firestore:rules`) or any static/HTTPS host (ensuring your production domain is added under **Firebase Console -> Authentication -> Settings -> Authorized domains** for Google Sign-In popups).

## Verification Notes & Current Scope

- **Automated verification**: Domain logic (`academics`, `spacedRepetition`, `backup`, `dateUtils`, `analytics`), Firestore rules ESLint security validation, TypeScript/Vite production builds, and headless Chromium desktop/mobile flows (using the local `?autostart=1` demo sandbox) are verified cleanly.
- **Manual verification required**: Live Google OAuth / multi-device real Firestore sync and physical iPhone 8 Plus Safari Home Screen installation require interactive testing on your personal Firebase account and iOS device.
