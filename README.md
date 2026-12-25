# EduVoid – Full-stack student learning website

## Requirements
- Node.js 18 or newer
- A computer or hosting service that can run Node.js

## Run locally
1. Extract this ZIP.
2. Open a terminal in the `EduVoid-FullStack` folder.
3. Run `npm install`.
4. Copy `.env.example` to `.env`.
5. Set a long random `SESSION_SECRET` in `.env`.
6. Run `npm start`.
7. Open `http://localhost:3000`.

## Important: Acode and Android
Acode can edit `public/index.html` and other project files. Acode's HTML preview only runs the frontend; it does not start the Node.js backend. To test the complete website, run Node.js in a supported Android terminal environment or deploy the project to a Node.js hosting provider.

## Deploy online
Deploy this repository to a Node.js hosting provider that supports persistent disk storage. Set the start command to `npm start` and configure `SESSION_SECRET`. Keep the SQLite `data/` directory and `uploads/` directory on persistent storage. Do not commit `.env`, database files, or private API keys.

## Admin access
The first registered account is a student. To grant admin access, run this one-time command from the project folder after registering:
`node -e "const D=require('better-sqlite3');const d=new D('data/edavoid.sqlite');d.prepare('UPDATE users SET role=? WHERE email=?').run('admin','YOUR_EMAIL');console.log('Admin role updated')"`
Replace `YOUR_EMAIL` with the account email. Admin upload API: `POST /api/admin/resources` using multipart form fields `title`, `subject`, `level`, `language`, `description`, and optional `file`.

## AI setup
The AI endpoint is disabled until you set `AI_API_URL`, `AI_API_KEY`, and `AI_MODEL` in the server environment. Use a compatible chat-completions API. Never put API keys in frontend HTML or JavaScript.

## Included
- Responsive HTML/CSS/JavaScript frontend
- Express backend and SQLite database
- Student registration/login with bcrypt password hashing and sessions
- Resource search and file downloads
- Bookmarks and study goals
- Student forum
- Support ticket endpoint
- Optional server-side AI adapter
- Admin resource upload and overview endpoints

This is a starter project. Before production launch, add HTTPS, backups, stronger admin management, moderation, privacy/terms pages, and test the deployment and file persistence. Sample resources are placeholders, not official textbook files.
