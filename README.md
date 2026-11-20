# MalamAI – Smart Teaching Assistant

This package contains the MalamAI six-zone HTML preview and the Node.js server-side OpenAI Responses API connector.

## Deploy the AI connector
1. Create a Web Service connected to the private GitHub repository.
2. Runtime: Node.
3. Build command: `npm install`
4. Start command: `npm start`
5. Add server environment variables:
   - `OPENAI_API_KEY` = your secret key (paste only into the hosting provider's environment settings)
   - `OPENAI_MODEL` = `gpt-4.1-mini` (or another model you have access to)
6. Deploy, check `/health`, then open the service URL.

Never put a real API key in GitHub, HTML, screenshots or chat.

## Included in this build
- The existing six Zones and existing teaching, curriculum, assessment, parent/pupil and communication features.
- Integrated School Activities Management within the existing Head Teacher Zone: School Activities, School Events, Teachers' Duties, Prefects' Duties, Duty Roster, Sports & Clubs, Academic Activities, School Calendar, Supervision, Activity Reports, Parent Engagement and school notifications.
- Teacher assigned-duty and report views; parent-facing event and notice views; pupil class activity and individual prefect-duty views.
- Exactly three Teachers' Communication areas: My School Chats, Country Teachers' Chats and International Teachers' Community.
- English-only app interface and the existing live AI `/api/ai-agent` connection through this server.

## Important prototype limitations
- Activity, duty, supervision, notice and parent-request records are currently saved in the browser's local storage. They do not sync to other devices or users.
- Role visibility and parent/pupil filters in the HTML are demonstration controls, not secure authentication or authorisation. A user can alter browser data or client-side code.
- This package does not yet implement a school database, tenant isolation, verified parent-child linking, secure pupil PIN verification, server-side role permissions, audit logs or backups. Do not enter real pupil or family information in the preview.
- The AI connector has basic request-size, rate and likely-personal-data checks. These are not a substitute for a full safeguarding and privacy review.

Use sample, non-identifying classroom requests only during testing. Verify AI-generated material against the school's approved curriculum before classroom use.

## Multi-country, multi-school database foundation (draft)
- `db/001_school_data_schema.sql` defines a portable PostgreSQL schema for schools, users, school memberships, classes, pupils, verified parent-child links, activities, duties, reports, supervision, notices, parent engagement, notifications and audit logs.
- The schema includes school-level row-level security policies. The API must set `app.school_id` inside each database transaction only after verifying the signed-in user's active membership.
- This is a database foundation, not a completed live backend. Authentication endpoints, role-specific API authorisation, parent-child verification workflow, migrations execution, backups and deployment are still pending. Do not put real pupil/family data into the prototype until those controls are implemented and tested.
- The schema is country-neutral: `country_code`, region, district and timezone are stored per school; curriculum selection remains a separate school-level feature.
