# Nemo Personal Finance — AI-Powered Personal Finance Companion

> **Private Source Repository Notice:**  
> Source code for this project is kept **private** in accordance with assessment confidentiality. This repository serves as a **public showcase** containing the application overview, architecture summary, real-device screenshots, demo walkthrough video, and the compiled Android ARM64 APK release.

---

## Overview

**Nemo Personal Finance** is an AI-powered personal finance Android application designed to help users understand their income, track monthly expenses, manage budgets and savings goals, parse bank statements on-device, and have grounded conversations with an interactive 3D AI financial companion (**Nemo**).

- **Download Android APK (ARM64):** [Nemo.Personal.Finance.apk (v1.0.0)](https://github.com/Iamgokul7/nemo-personal-finance/releases/download/v1.0.0/Nemo.Personal.Finance.apk)
- **Watch Demo Video (3m 54s):** [Google Drive Walkthrough](https://drive.google.com/file/d/1vzAHqE-yddAeCKZV1fry10GLuaa0hEo7/view?usp=drive_link)
- **Live Backend Health Check:** https://nemo-finance-api-5sjp.onrender.com/health

---

## App Screenshots

| Splash & 3D Nemo | Voice & Manual Onboarding | Home Dashboard | 3D Spending Breakdown |
| :---: | :---: | :---: | :---: |
| ![Splash Screen](screenshots/01-splash-3d-nemo.jpg) | ![Onboarding](screenshots/02-onboarding-voice-manual.jpg) | ![Home Dashboard](screenshots/03-home-dashboard.jpg) | ![3D Spending Donut](screenshots/04-3d-spending-donut.jpg) |

| On-Device PDF Statement Import | 3D Goal Rings | Ask Nemo AI Companion | Profile & Settings |
| :---: | :---: | :---: | :---: |
| ![PDF Statement Import](screenshots/05-pdf-statement-import.jpg) | ![3D Goal Rings](screenshots/06-3d-goal-rings.jpg) | ![Ask Nemo AI](screenshots/07-ask-nemo-ai.jpg) | ![Profile](screenshots/08-profile-settings.jpg) |

---

## Key Features Implemented

- **Real-Time 3D Interactive Nemo Mascot:** Rendered natively at 60 FPS on Android using **Google Filament (`1.82.0`)** with 6 sculpted PBR `.glb` models (Wave & Glass Coin Jar across Official Mint, Pearl Mint, and Midnight finishes), supporting 360° touch orbit, tap-to-boing haptics, blinking, waving, and voice-reactive animation.
- **Authentication & Multi-Account Isolation:** Firebase Authentication supporting Email/Password, Password Reset, Google Sign-In, and SMS OTP with strict per-UID local and cloud workspace isolation.
- **Guided Onboarding (Voice & Manual):** 7-step setup supporting both manual input and hands-free Android voice mode (native `SpeechRecognizer` + `TextToSpeech`), multi-source income, fixed/variable expenses, debt/EMI tracking, and jump-to-edit review.
- **On-Device Bank Statement Import (PDF & CSV):** Custom native Android PDFBox + `PdfRenderer` module extracts transactions locally, renders a Page-1 visual preview, runs a digital text-layer check, auto-categorizes rows, detects duplicates, and supports per-file data deletion from Profile.
- **Financial Dashboard & Native 3D Charts:** Separates *Estimated* onboarding figures from *Actual* recorded transactions, featuring custom native Kotlin 3D Spending Donut, concentric 3D Goal Rings, and 3D Frosted-Glass vs. Actual-Spent category bars.
- **Grounded AI Companion (Ask Nemo):** Multi-turn conversations powered by **Gemini 3.5 Flash Lite** via a Node.js + PostgreSQL backend on Render, enforcing zero-hallucination context grounding, automated text sanitization, conversation history, and an offline deterministic fallback.
- **Daily Polish:** Button-origin circular GPU dark/light theme wipe (`PixelCopy`), reboot-persistent native Android reminder notifications (`AlarmManager` + `BOOT_COMPLETED`) with `nemo://` deep-links, and offline-first PostgreSQL sync.

---

## Tech Stack & Architecture

- **Mobile App:** React Native `0.88.2`, Expo `58.1.4`, Expo Router, TypeScript, Zustand, Zod, AsyncStorage
- **Custom Native Android Modules (Kotlin):**
  - `Nemo3DViewManager` — Google Filament `1.82.0` PBR `.glb` 3D mascot renderer
  - `NemoCharts3DViewManager` — Native 3D Donut, Concentric Goal Rings, and Glass-vs-Spent Bars
  - `StatementPdfPackage` — On-device Apache PDFBox extraction + `PdfRenderer` preview & text-layer check
  - `NemoVoicePackage` — Continuous Android `SpeechRecognizer` & `TextToSpeech` + mic RMS stream
  - `ThemeRevealPackage` — Hardware-accelerated `PixelCopy` circular dark/light theme transition
  - `NemoNotificationsPackage` — Reboot-persistent `AlarmManager` reminders with deep-linking
- **Backend & Database:** Node.js HTTP REST API (`node:http`, `node:crypto` Firebase JWT verification), PostgreSQL (`pg`), deployed on Render
- **AI & Auth:** Google Gemini `3.5 Flash Lite` + Firebase Authentication

---

## Author

**Gokul P**  
- **GitHub:** https://github.com/Iamgokul7  
- **Portfolio:** https://gokulp-portfolio.vercel.app/  
- **LinkedIn:** https://www.linkedin.com/in/gokulp0807/  
- **Email:** gokul.p0807@gmail.com
