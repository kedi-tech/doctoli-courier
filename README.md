# DÔCTÔLI — courier

Phone app (Expo): web version on the server, Android APK through EAS.

| | |
|---|---|
| Open | `http://SERVER_IP:3007` |
| Backend | `http://SERVER_IP:3008`, or the organisation variable `API_URL` if set (repo `doctoli-backend`) |
| Deploy | every push to `main` (Actions › Deploy) |
| APK | Actions › Build Android APK › Run workflow (needs the `EXPO_TOKEN` secret) |

Secrets used (organisation): `SERVER_IP`, `SERVER_USER`, `SERVER_SSH_KEY`, `EXPO_TOKEN`.

This repository is exported from the DÔCTÔLI monorepo (`node deploy/export.mjs courier`).
`packages/` is a copy of the shared code: change it in the monorepo, then export again.

Run locally:

```
npm install
cd apps/courier && npx expo start
```
