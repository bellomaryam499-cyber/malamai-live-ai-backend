MalamAI – Smart Teaching Assistant

1. Project Overview

MalamAI is an AI-supported school management and teaching assistance platform designed to support teachers, school administrators, parents, and learners.

The platform aims to improve lesson delivery, school administration, communication, assessment, and school financial management through a unified digital system.

MalamAI is designed to support mobile phones, tablets, and desktop devices.

2. Main Platform Zones

MalamAI is organised into seven main zones:

1. Teacher Zone – Teacher profiles, lesson preparation, classroom activities, attendance, and teaching records.
2. Head Teacher Zone – School supervision, lesson review, staff oversight, and administrative activities.
3. Parent Zone – Parent access to linked pupils, homework, school information, and wallet records.
4. Teaching & AI Zone – AI-supported teaching assistance, lesson support, and inclusive learning.
5. Assessment & Learning Zone – Pupil assessment, results, worksheets, and learning progress.
6. Communication & School Zone – School notices and approved school communication channels.
7. Business & Finance Zone – School finance, fee records, inventory, and financial administration.

3. Communication Structure

The teacher communication areas are:

- My School Chats
- Country Teachers' Chats
- International Teachers' Community

The school Noticeboard is maintained separately from teacher chats.

4. Technology Stack

The project uses:

- HTML, CSS, and JavaScript
- Node.js
- Express.js
- PostgreSQL
- Neon PostgreSQL database
- "pg" PostgreSQL client
- OpenAI API for AI-supported features

5. Backend Requirements

- Node.js version 20 or later
- npm
- PostgreSQL database connection
- Environment variables configured on the hosting platform

6. Installation and Local Setup

Clone the repository:

git clone https://github.com/bellomaryam499-cyber/malamai-live-ai-backend.git

Enter the project folder:

cd malamai-live-ai-backend

Install dependencies:

npm install

Start the server:

npm start

The default local address is:

http://localhost:3000

7. Environment Variables

Configure the following environment variables in the deployment environment:

Variable| Purpose
"PORT"| Server port
"DATABASE_URL"| PostgreSQL connection string
"SESSION_SECRET"| Secret used for session security
"OPENAI_API_KEY"| Server-side OpenAI API key
"OPENAI_MODEL"| AI model name

Do not publish passwords, API keys, database credentials, or session secrets in this repository.

8. Backend API Routes

The backend currently includes the following routes:

Method| Endpoint| Purpose
GET| "/health"| Server health check
GET| "/health/database"| Database connection check
GET| "/health/database/tables"| Database table check
POST| "/api/register-school"| School registration
POST| "/api/login"| User login
GET| "/api/auth/me"| Current user information
GET| "/api/parent/wallet"| Parent wallet information
POST| "/api/parent/wallet/top-up"| Submit a wallet top-up request
GET| "/api/parent/wallet/transactions"| Parent wallet transactions
POST| "/api/finance/wallet/top-ups/:transactionId/approve"| Finance approval of a top-up request
POST| "/api/ai-agent"| AI assistance endpoint

The existence of an endpoint does not by itself confirm that every related user-interface workflow is fully operational. Each route must be tested with the appropriate account and permissions.

9. Database and Data Protection

MalamAI uses PostgreSQL and is configured to connect to Neon PostgreSQL through the "DATABASE_URL" environment variable.

Before production deployment:

- Confirm that all required database tables and migrations are present.
- Verify school-level data isolation.
- Apply and test Row-Level Security (RLS) policies where required.
- Protect user passwords and session credentials.
- Test access permissions for every user role.
- Maintain secure backups and a recovery procedure.

School data must not be accessible to unauthorised users from other schools.

10. Parent Wallet and Financial Controls

The Parent Wallet supports wallet information and top-up requests.

A submitted top-up request must remain pending until authorised finance personnel review and approve it.

The AI assistant must not independently approve payments, transfer money, or modify financial records.

The wallet interface must not be presented as a live payment gateway unless a verified payment provider has been integrated and tested.

11. Privacy and Biometric Protection

Pupil, parent, and staff information must be protected.

Fingerprint-related features should use secure biometric templates or references where legally and technically appropriate, rather than storing raw fingerprint images.

Appropriate consent, access controls, retention rules, and a non-biometric alternative must be provided.

12. Current Development Status

MalamAI is under active development.

The backend, database connection, and application interface require continued integration and end-to-end testing.

Some application features may still use browser local storage and may not synchronise across different devices.

A successful server health check or database connection does not mean that every application feature is production-ready.

Before public production release, the project requires:

- Complete frontend and backend integration.
- Authentication and role-permission testing.
- School-level data isolation testing.
- Verification of all seven zones.
- Cross-device testing.
- Financial workflow testing.
- Privacy and security review.

13. Project Objective

The objective of MalamAI is to provide a reliable, inclusive, and AI-supported educational platform that helps schools improve teaching, learning, communication, assessment, and administration.

Project Name: MalamAI – Smart Teaching Assistant

Repository: https://github.com/bellomaryam499-cyber/malamai-live-ai-backend