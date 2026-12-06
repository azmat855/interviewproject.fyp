# AI Interview Preparation

Yeh project resume aur target job description ke basis par personalized interview-preparation report banata hai. Isme account registration/login, Google sign-in ke saath email OTP verification, resume PDF generation, aur text-based live mock interview shamil hain.

## Tech Stack

- **Frontend:** React 19, Vite, React Router, Axios, Firebase Auth, Socket.IO Client
- **Backend:** Node.js, Express, Socket.IO, MongoDB/Mongoose
- **AI:** Google Gemini API, Zod response schemas
- **PDF:** `pdf-parse` se uploaded resume ka text; Puppeteer se generated resume PDF
- **Email:** Nodemailer SMTP ke zariye Google sign-in OTP

## Project Structure

```text
Backend/
  server.js                         # HTTP, Express, Socket.IO aur DB startup
  src/app.js                        # Express middleware aur API routes
  src/routes/                       # Auth aur interview endpoints
  src/controllers/                  # HTTP request validation/response handling
  src/middlewares/                  # JWT auth aur file upload middleware
  src/models/                       # MongoDB user, OTP, blacklist, report models
  src/services/                     # Gemini, OTP/email aur interview business logic
  src/sockets/interview.socket.js   # Live mock interview Socket.IO events
  test/ai.service.test.js           # AI service tests
Frontend/
  src/main.jsx                      # React app entry point
  src/App.jsx                       # Providers, error boundary, theme
  src/app.routes.jsx                # Public/protected page routes
  src/features/auth/                # Login, registration, Google OTP, auth state/API
  src/features/interview/           # Dashboard, report view, interview UI/API
```

## Local Setup

Requirements: Node.js/npm, MongoDB connection (local ya Atlas), Google Gemini API key. Google sign-in ke liye Firebase project, Firebase Web config, Firebase Admin Application Default Credentials, aur SMTP account bhi chahiye.

### 1. Backend environment

`Backend/.env` file banayein:

```dotenv
PORT=3001
MONGO_URI=mongodb://127.0.0.1:27017/interview-ai
JWT_SECRET=replace-with-a-long-random-secret
GOOGLE_GENAI_API_KEY=your-gemini-api-key

# OTP hash key kam az kam 32 bytes honi chahiye
OTP_HASH_SECRET=replace-with-at-least-32-random-bytes

# Google sign-in OTP email delivery
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-smtp-user
SMTP_PASS=your-smtp-password
SMTP_FROM=AI Interview Prep <no-reply@example.com>

# Optional; default project ID code mein configured hai
FIREBASE_PROJECT_ID=your-firebase-project-id
```

Firebase Admin `applicationDefault()` credentials use karta hai. Local machine par Firebase project ke liye Application Default Credentials configure karein, ya apne environment mein Google-supported ADC setup use karein. Service-account secrets ko repository mein commit na karein.

### 2. Frontend environment

`Frontend/.env` file banayein:

```dotenv
VITE_API_BASE_URL=http://localhost:3001
VITE_FIREBASE_API_KEY=your-firebase-web-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-firebase-project-id.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-firebase-project-id
VITE_FIREBASE_APP_ID=your-firebase-web-app-id
```

`VITE_API_BASE_URL` ko backend ke `PORT` ke saath match rakhein. Isi URL se frontend API calls aur live Socket.IO connection dono connect karte hain. `.env` files git-ignored hain; real keys/credentials commit na karein.

### 3. Install aur run

Do terminals khol kar project root se commands chalayein:

```powershell
cd Backend
npm install
npm run dev
```

```powershell
cd Frontend
npm install
npm run dev
```

Vite ka diya hua URL (aam tor par `http://localhost:5173`) browser mein kholein. Backend MongoDB se connect karta hai; API/Socket.IO ke liye backend terminal running rehna chahiye.

## Application Ka Flow

```mermaid
flowchart TD
    A[React app starts] --> B[AuthProvider restores token]
    B --> C{Signed in?}
    C -- No --> D[Login or Register]
    C -- Yes --> E[Protected dashboard]
    D --> F[Backend auth API]
    F --> G[JWT cookie and user response]
    G --> E
    E --> H[Job description and optional profile inputs]
    H --> I[POST interview report]
    I --> J[Backend reads optional resume and self-description]
    J --> K[Gemini creates structured report]
    K --> L[MongoDB saves report for user]
    L --> M[Report page]
    M --> N[Optional text mock interview over Socket.IO]
    N --> O[Gemini questions and final feedback]
```

### Authentication

- **Email/password:** `Register.jsx` / `Login.jsx` call `auth.api.js`; `auth.routes.js` forwards requests to `auth.controller.js`. Registration validates required fields and password strength, hashes the password with bcrypt, creates the user, then returns a one-day JWT in a cookie.
- **Google:** Firebase popup sign-in returns an ID token. Frontend sends it to `POST /api/auth/google`; backend verifies it with Firebase Admin, creates an expiring OTP challenge, stores only token/OTP hashes in MongoDB, and sends a six-digit code by SMTP email. `GoogleOtp.jsx` verifies/resends/cancels the code. A successful OTP verification links or creates the user and starts the app's JWT session.
- **Session restoration:** `AuthProvider` / `useAuth` call `/api/auth/get-me`; `Protected.jsx` redirects unauthenticated users to `/login`. Auth middleware accepts the cookie or a Bearer token and checks the logout blacklist.
- **Logout:** `/api/auth/logout` blacklists the current token and clears the cookie.

Relevant code: `Frontend/src/features/auth/`, `Backend/src/routes/auth.routes.js`, `Backend/src/controllers/auth.controller.js`, `Backend/src/middlewares/auth.middleware.js`, `Backend/src/services/googleOtp.service.js`.

### Interview Report

1. Dashboard `Home.jsx` collects the job description, self-description and resume file.
2. `useInterview.js` calls `interview.api.js`; the API sends `multipart/form-data` to `POST /api/interview/`.
3. Auth middleware identifies the user. The controller requires a job description and at least one profile input. If a PDF is present, `pdf-parse` extracts its text; `ai.service.js` then asks Gemini for JSON matching a Zod-derived schema.
4. The controller saves the report and its owner in MongoDB (`interviewReport.model.js`), then returns it. The frontend navigates to `/interview/:interviewId`.
5. The report page fetches only reports belonging to the signed-in user and displays technical/behavioral questions, sample answers, match score, skill gaps and preparation plan. `POST /api/interview/resume/pdf/:interviewReportId` asks Gemini for ATS-friendly HTML and Puppeteer renders it as a downloadable PDF.

Relevant code: `Frontend/src/features/interview/pages/Home.jsx`, `Frontend/src/features/interview/hooks/useInterview.js`, `Backend/src/routes/interview.routes.js`, `Backend/src/controllers/interview.controller.js`, `Backend/src/services/ai.service.js`.

### Live Mock Interview

1. Report page opens `LiveInterviewSession.jsx` and requests a short-lived mock-interview JWT from `POST /api/auth/socket-token`.
2. Socket.IO connects to the backend with that token. Socket middleware validates the JWT and its `mock-interview` scope.
3. Client emits `start-interview` with the report ID. The server verifies report ownership, creates an in-memory session, and sends the first `text-response` question.
4. Candidate answers are sent as `text-message`; the server stores the answer in that socket session and requests the next Gemini question. Duplicate questions are checked/retried.
5. `end-interview` triggers Gemini feedback; server emits `interview-ended`, and the UI displays score, summary, strengths and improvement areas. Disconnect removes the in-memory session.

This is currently a **text** interview, not audio/video. The active socket implementation is `Backend/src/sockets/interview.socket.js`, using the question/feedback functions in `Backend/src/services/ai.service.js`.

## API Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create email/password account |
| `POST` | `/api/auth/login` | Sign in with email/password |
| `POST` | `/api/auth/google` | Verify Firebase token and start email OTP |
| `GET` | `/api/auth/google/pending` | Read pending OTP challenge |
| `POST` | `/api/auth/google/resend` | Resend OTP, subject to cooldown/limit |
| `POST` | `/api/auth/google/verify` | Verify OTP and start session |
| `POST` | `/api/auth/google/cancel` | Cancel pending OTP challenge |
| `POST` | `/api/auth/socket-token` | Create short-lived token for mock interview (auth required) |
| `GET` | `/api/auth/get-me` | Get current session user |
| `GET` | `/api/auth/logout` | Blacklist token and log out |
| `POST` | `/api/interview/` | Generate and save interview report (auth required) |
| `GET` | `/api/interview/` | List current user's reports (auth required) |
| `GET` | `/api/interview/report/:interviewId` | Fetch owned report (auth required) |
| `POST` | `/api/interview/resume/pdf/:interviewReportId` | Generate resume PDF (auth required) |

## Data And Security Notes

- MongoDB stores users, pending Google OTP challenges, blacklisted JWTs and interview reports.
- Reports are queried with the authenticated user's ID so one user cannot fetch another user's report through the HTTP endpoints or start their mock interview.
- A resume PDF is optional; users can submit a resume, a self-description, or both, but cannot leave both profile inputs empty. Resume uploads are held in memory, must have a PDF filename/MIME type and PDF signature, and are limited to **3 MB**. MongoDB stores extracted resume text only when a PDF is supplied.
- Live mock-interview session state is held in server memory and is removed on disconnect. At completion, the active socket flow saves the transcript, final score, summary, strengths, improvement areas, and `Completed` status to the owner-scoped report before emitting feedback to the browser.
- CORS currently allows localhost/127.0.0.1 origins. Production deployment needs deliberate CORS, cookie, secret, Firebase and SMTP configuration.

## Checks

Backend tests:

```powershell
cd Backend
npm test
```

Frontend lint/build:

```powershell
cd Frontend
npm run lint
npm run build
```
