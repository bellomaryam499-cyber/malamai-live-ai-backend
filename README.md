MalamAI – Smart Teaching Assistant
MalamAI is a school-support prototype designed to help teachers, school leaders, parents and pupils manage teaching and selected school activities through one interface. This repository bundle is a demonstration build, not a production-ready school information system.
Project scope
The interface is organised into seven zones:
Teacher Zone – teaching resources and teacher-facing classroom tools.
Head Teacher Zone – school oversight and review tools.
Parent Zone – parent-facing pupil and school information, including the secure Parent Wallet flow described below.
Teaching & AI Zone – AI-assisted teaching support.
Assessment & Learning Zone – assessment and learning activities.
Communication & School Zone – school communication and activities.
Business & Finance Zone – finance, records, inventory and related school operations.
The application interface is in English. The communication design uses exactly three teacher community areas: My School Chats, Country Teachers' Chats, and International Teachers' Community. The school noticeboard is separate.
Files in this bundle
File
Purpose
index.html
Main browser interface and prototype features.
server.js
Node.js/Express server, authentication and selected API endpoints.
package.json
Node.js package metadata, scripts and dependencies.
README.md
Project, setup, API and prototype-limitations guide.
Database scripts are not included in this ZIP bundle. Before deploying against a database, obtain and review the matching SQL schema and migrations from the maintained project source. Do not assume that creating a database connection automatically creates all required tables.
Technology
HTML, CSS and browser JavaScript
Node.js 20 or later
Express 4
PostgreSQL through the pg package
Neon PostgreSQL can be used as the hosted PostgreSQL provider
OpenAI API connection for the AI endpoint (optional; requires a server-side API key)
Run locally
Install Node.js 20 or later.
Place the four bundle files in the same project directory.
Open a terminal in that directory and run:
npm install
Set the required environment variables in your local environment. Do not put secrets in index.html, GitHub, screenshots or this README.
Start the server:
npm start
Open http://localhost:3000 in a browser, or use the port shown by the hosting platform.
Server environment variables
Variable
Required
Purpose
PORT
Hosting-dependent
Port supplied by the hosting platform; defaults to 3000.
DATABASE_URL
For database-backed features
PostgreSQL connection string. Keep it private.
SESSION_SECRET
For secure sign-in
Long, random server-side signing secret. The application requires at least 32 characters for login.
OPENAI_API_KEY
Only for AI requests
Secret API key used by the server. Never expose it in browser code.
OPENAI_MODEL
No
AI model name; defaults to gpt-4.1-mini.
Use the hosting provider's private environment-variable settings. Never commit real credentials or connection strings to the repository.
API endpoints present in this bundle
Method
Endpoint
Purpose
GET
/health
Basic service health check.
GET
/health/database
Checks the PostgreSQL connection.
GET
/health/database/tables
Reports the database tables visible to the connected database user. This is not a full application test.
POST
/api/register-school
Submits a school registration and creates a pending proprietor account.
POST
/api/login
Signs in an active account using the supplied school code and credentials.
GET
/api/auth/me
Checks the current authenticated session.
GET
/api/parent/wallet
Reads the authenticated parent's wallet and posted balance after the required parent and child-link checks.
POST
/api/parent/wallet/top-up
Creates a pending parent wallet top-up request; it does not process a payment.
GET
/api/parent/wallet/transactions
Reads transactions for the authenticated parent's wallet.
POST
/api/finance/wallet/top-ups/:transactionId/approve
Allows an authorised finance role to approve an eligible pending top-up.
POST
/api/ai-agent
Sends a teaching-support request to the server-side AI connector.
Parent Wallet safeguards
Parent sign-in requires an active Parent account.
Wallet access requires a school-verified parent-child link.
Wallet balance is calculated from posted transactions.
A top-up request remains pending until an authorised school finance user approves it.
This prototype does not receive or move real money and is not connected to a payment processor.
The payment-evidence file selector is a local preview only. The selected file is not uploaded by this bundle. A filename is not proof of payment.
Do not use this prototype to collect real payment credentials or sensitive financial information.
Prototype limitations and data handling
The main interface contains both local demonstration features and selected live API integrations. They must not be confused:
Many teaching, worksheet, assessment, attendance, chat, school-activity, inventory and Zone 7 records are saved in the browser's localStorage. They remain on that browser/device and do not automatically synchronise between users or devices.
Some legacy Parent/Pupil demo screens use browser-side demonstration access. They are not equivalent to the secure Parent sign-in flow.
The secure Parent Wallet screens call the server API, but this does not mean every feature in the Parent Zone or every finance feature is database-backed.
Biometric enrollment is a readiness record only. This bundle does not capture or store fingerprint data.
The application has not been fully verified for all roles, all workflows, multi-school isolation, accessibility, mobile/tablet/desktop behaviour or production security.
A successful health check confirms only the check being reported. It does not prove that registration, login, every API route, all database permissions or all user journeys work correctly.
Use dummy, non-identifying data for demonstrations and testing. Do not enter real pupil, parent, staff, health, biometric or payment information. Obtain appropriate school and guardian authorisation before any real-world pilot, and complete a privacy, safeguarding and security review first.
Database and deployment checklist
Before treating this as a connected school system:
Obtain the exact SQL schema and all required migrations that match this version of server.js.
Back up the database before applying any migration.
Confirm that all tables, columns, constraints, indexes, roles and policies referenced by the server exist in the target PostgreSQL database.
Confirm that the database application role has only the permissions it needs.
Review and test row-level security and school-tenant isolation. Do not assume that RLS is effective merely because it is enabled.
Test registration, account activation, login, session expiry, parent-child verification, wallet requests and finance approval using dummy accounts from more than one test school.
Verify that no parent can access another parent's pupils or wallet, and no school user can access another school's records.
Configure backups, monitoring, error handling and a documented recovery process.
Test the full interface on Android, tablet and desktop browsers.
School registration intentionally creates a pending account. A trusted administrative activation process is required; users must not be able to approve their own accounts.
AI use and review
The AI endpoint is an assistant for drafting teaching-support content. AI-generated lesson material, questions and explanations must be checked by a qualified teacher against the approved curriculum before classroom use. Do not submit identifiable pupil information or confidential school records to the AI endpoint.
Current release status
This bundle is suitable for controlled prototype demonstrations with dummy data. It is not yet certified or declared production-ready. Complete the database migration review, security tests, workflow tests and cross-device verification before using it with a real school community.