# Nemo

Nemo is an Android-first, local-first personal finance companion. The app includes onboarding, a financial snapshot, Budget, Goals, and Ask Nemo.

## Local development

Use Node.js 22.13 or newer and npm. From this folder in PowerShell, run:

```powershell
npm install
npm run typecheck
npm run lint
npx expo-doctor
npm run start
```

Open the project in a compatible Expo Go client. With an Android emulator running or an authorized USB device connected, use `npm run android` to open the project from the terminal.

`app.json` declares the Nemo app name, portrait orientation, Android package `com.gokulp.nemo`, and Expo Router plugin. `app/` contains file-based routes and `src/` is reserved for shared code. The `assets/` and `docs/` directories are reserved for local assets and project documentation. Git tracks directories once they contain files.

The `preview` profile in `eas.json` selects an Android APK for internal distribution. An EAS project and Android signing configuration can be linked when the first build is needed.

## Optional online mode for Ask Nemo

Ask Nemo works offline by default. Online mode sends the current question to a separate Nemo server, which asks Gemini to classify it. Nemo builds the answer on-device from the saved financial records. The request excludes those records, profile data, and earlier messages. Online consent lasts for the current app session. Timeouts, missing configuration, and provider errors use the offline answer.

### Run the server locally

1. Create an ignored `backend/.env` file and set `GEMINI_API_KEY` there. The server defaults to `gemini-3.5-flash-lite`. Set `GEMINI_MODEL` to override it and `NEMO_ASSISTANT_PORT` to change the default port of 8787.
2. Run `npm run assistant:server`. It binds to `127.0.0.1`. Without a key it returns an unavailable response, which the app handles offline.
3. In a separate PowerShell window, set the mobile endpoint and start Expo. For the Android emulator, use:

```powershell
$env:EXPO_PUBLIC_NEMO_ASSISTANT_URL = 'http://10.0.2.2:8787/v1/assistant/intent'
npm run start
```

4. Open **Ask Nemo → Online options → Enable for this session**. Use a question such as “How much are my outflows?” to try online classification.

The endpoint is public configuration. Keep the Gemini credential in the server environment. Plain HTTP is limited to development loopback addresses and the Android emulator host alias. For a physical USB device in development, use `adb reverse tcp:8787 tcp:8787` and set the app endpoint to `http://127.0.0.1:8787/v1/assistant/intent`. If the development client blocks HTTP, use a privately reachable HTTPS endpoint. Release builds require HTTPS. Keep this development server behind a private or authenticated gateway if it needs to be accessed beyond loopback.

Run `npm run test:assistant:server` to exercise the HTTP server with a simulated Gemini API. The test suite requires no API key.

## Ask Nemo voice

Use **Read answer aloud** under a reply for manual playback. Open **Voice settings** to preview a voice or turn on automatic reading of new replies. Nemo starts with the voice style selected during onboarding. Changes here are saved separately, and automatic reading defaults to off.

On Android, Nemo chooses an English voice whose engine identifier indicates local playback. Voice styles depend on labels supplied by the engine. When the preferred style is unavailable, Nemo uses an eligible English voice. If the engine exposes no identifiable local English voice, text chat stays available. Nemo uses device text-to-speech with no microphone access or audio uploads.

Run `npm run test:voice` for speech lifecycle, sanitization, and settings tests with a simulated speech engine and local storage.

## Main navigation

After onboarding, Home, Budget, Goals, Ask Nemo, and Profile share one floating navigation bar. The bar contracts to icons as you scroll down and restores its labels when you scroll back up. While the keyboard is open, the bar clears the screen for forms and the chat composer.

Profile shows your saved name and currency, and lets you change the theme and voice settings. Open Ask Nemo to preview the selected voice. Run `npm run test:navigation` to check the route structure, scroll behavior, and theme persistence.

## Android pre-build QA

From the project root, run:

```powershell
npm install
npx expo install --check
npm run typecheck
npm run lint
npx expo-doctor
npm run test:navigation
npm run test:regression
npm run test:voice
npm run test:assistant:server
npx expo export --platform android --output-dir .expo/android-export
```

The export checks the production JavaScript bundle and assets. The EAS `preview` profile already targets an internal Android APK. An APK build still requires an EAS project and signing configuration.

Before creating an APK, test onboarding, all five tabs, Android Back, and persistence on a device. Check a small screen in Light and Dark with enlarged type and TalkBack. Open the keyboard across onboarding, Budget and Goals editors, and Ask Nemo. Verify that the active field, submit action and composer stay reachable. Listen to an assistant reply, replay it, and switch tabs or background the app while it is speaking. Test Ask Nemo offline and with the optional server unavailable.
