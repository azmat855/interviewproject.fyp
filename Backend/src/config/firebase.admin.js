const { applicationDefault, getApps, initializeApp } = require("firebase-admin/app")

const firebaseAdminApp = getApps()[0] || initializeApp({
    credential: applicationDefault(),
    projectId: process.env.FIREBASE_PROJECT_ID || "ai-interview-preparation-69ea7"
})

module.exports = firebaseAdminApp