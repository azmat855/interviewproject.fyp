# Frontend

The frontend is a React application built with Vite. For the complete project setup, including backend configuration, Firebase, MongoDB, and SMTP, see the [project README](../README.md).

## Local Setup

From the project root, install dependencies and create `Frontend/.env`:

```powershell
cd Frontend
npm install
```

```dotenv
VITE_API_BASE_URL=http://localhost:3000
VITE_FIREBASE_API_KEY=your-firebase-web-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-firebase-project-id.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-firebase-project-id
VITE_FIREBASE_APP_ID=your-firebase-web-app-id
```

Start the development server:

```powershell
npm run dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`. The backend must also be running for API and live-interview features.

## Checks

```powershell
npm run lint
npm run build
npm run preview
```
