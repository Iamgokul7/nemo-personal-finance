# Nemo Personal Finance

Nemo Personal Finance is an AI-powered personal finance companion built with React Native (Expo), custom Android native Kotlin modules, a Node.js and PostgreSQL backend on Render, Firebase Authentication, and Gemini 3.5 Flash Lite.

## Download & Demo

- **Android APK (ARM64):** [Download from GitHub Releases (v1.0.0)](https://github.com/Iamgokul7/nemo-personal-finance/releases/latest)
- **Demo Video:** [Watch Walkthrough](https://drive.google.com/file/d/1vzAHqE-yddAeCKZV1fry10GLuaa0hEo7/view?usp=drive_link)
- **Live Backend Health Check:** https://nemo-finance-api-5sjp.onrender.com/health

## Key Capabilities

- **Authentication & Multi-Account Workspaces:** Firebase Authentication supporting Email/Password, Password Reset, Google Sign-In, and SMS OTP with strict per-UID workspace isolation.
- **Guided Financial Onboarding (Manual & Voice):** 7-step guided flow supporting both manual entry and hands-free Android voice onboarding (custom native TTS/STT bridge), optional debt/EMI and financial focus tracking, jump-to-edit review, and instant tap-to-edit overrides.
- **On-Device Bank Statement Upload (PDF & CSV):** Native Android PDFBox + `PdfRenderer` module extracts transactions, renders a Page-1 visual preview, runs a digital text-layer check, auto-categorizes spending, detects duplicates, supports inline row editing, and allows per-file data removal from Profile.
- **Personalized Dashboard & Native 3D Charts:** Separates actual recorded figures from setup estimates, featuring custom native Android 3D extruded spending breakdown donuts, Apple Fitness-style concentric 3D goal rings, 3D frosted-glass vs. actual-spent category bars, and personalized financial insights.
- **Income, Budget & Goals Management:** Multi-source income manager (Monthly, Bi-weekly, Weekly, Yearly), GPU-accelerated budget editor with finger-drag slider and quick-target pills, collapsible transaction ledger with period/type/category filters, and icon-driven swipe actions for goals.
- **AI Companion (Ask Nemo):** Grounded multi-turn conversations powered by Gemini 3.5 Flash Lite via the Render Node.js API, paired with an automated response guard, zero-hallucination offline fallback, voice chat, and multi-conversation history.
- **Daily Experience & Cloud Sync:** Interactive 3D Nemo mascot with three finishes, button-origin circular GPU light/dark theme transition, reboot-persistent native Android reminder notifications with deep-linking, and offline-first PostgreSQL cloud sync.

## Tech Stack

- **Mobile:** React Native 0.88, Expo 58, Expo Router, TypeScript, Zustand, Zod
- **Custom Android Native Modules (`android/app/src/main/java/com/gokulp/nemo/`):**
  - `NemoCharts3DViewManager.kt` — Native 3D Donut, Concentric 3D Goal Rings, and 3D Glass-vs-Spent Prism Bars
  - `ThemeRevealPackage.kt` — Hardware-accelerated button-origin circular dark/light theme wipe
  - `NemoVoicePackage.kt` — Continuous Android SpeechRecognizer & TextToSpeech bridge
  - `StatementPdfPackage.kt` — On-device PDFBox extraction + `PdfRenderer` Page-1 preview & text check
  - `NemoNotificationsPackage.kt` & `NemoReminderReceiver.kt` — Reboot-persistent `AlarmManager` reminders with `nemo://` deep-linking
- **Backend & Database (`backend/`):** Node.js HTTP REST API, PostgreSQL (`pg`), Firebase ID token JWT verification (`node:crypto`), Render Blueprint (`render.yaml`)
- **AI & Auth:** Gemini 3.5 Flash Lite (Google AI Studio) and Firebase Auth

## Project Structure

```text
app/            Expo Router screens (login, onboarding/*, (main)/*)
src/            Components, finance models, motion primitives, AI/sync/voice/notification services, Zustand stores, theme
backend/        Self-contained Node.js API + PostgreSQL store + Firebase token verifier + test suite
android/        Android native configuration, launcher assets, and custom Kotlin modules
MASCOT/         Studio 3D Nemo mascot renders (Mint, Pearl, Midnight)
tests/          Regression and navigation/WCAG contrast test suites
render.yaml     Render Blueprint for deploying the Node.js API
```

## Local Setup

### 1. Mobile App

```bash
npm install
cp .env.example .env
```

Configure `.env` with your local or hosted values (`EXPO_PUBLIC_FIREBASE_ENABLED`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_NEMO_API_URL`) and place your local `google-services.json` at `android/app/google-services.json` (git-ignored).

### 2. Backend Server (Node.js + PostgreSQL)

```bash
cd backend
npm install
```

Set `GEMINI_API_KEY`, `DATABASE_URL` (optional locally — falls back to in-memory store), and `FIREBASE_PROJECT_ID` in an ignored `backend/.env` file, then start:

```bash
npm run assistant:server
```

## Verification & Tests

```bash
npm run typecheck
npm run lint
npm run test:regression
npm run test:navigation
npm run test:assistant:server
```
