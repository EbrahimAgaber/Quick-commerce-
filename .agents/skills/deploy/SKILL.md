---
name: deploy
description: Commit local changes, push to the remote Git repository (`origin/main`), and deploy hosting and Firestore rules/indexes to Firebase. Use when the user asks to deploy, ship, or commit + push + deploy to Firebase.
---

# Deploy (Commit, Push & Firebase Deploy)

Run this workflow to safely commit local changes, push them to the remote Git repository, and deploy the application to Firebase Hosting and Firestore.

## 1. Pre-flight & Safety Checks

1. Inspect the working tree:
   ```bash
   git status -sb
   ```
   - Verify no secrets or sensitive files (`.env`, private keys, `*.jks`, `*.keystore`, service-account JSON credentials) are untracked or staged. If any appear, stop and alert the user before staging.
2. Verify types and production build before committing:
   ```bash
   npm run lint
   npm run build
   ```
   - If either command fails, stop immediately and report the exact errors. Do not commit or deploy broken code.

## 2. Stage & Commit Local Changes

1. If `git status` shows uncommitted changes:
   - Stage all intended files:
     ```bash
     git add -A
     ```
   - Review the staged diff summary to confirm no unintended files are included:
     ```bash
     git diff --cached --stat
     ```
   - Commit with a concise conventional commit message describing the changes (e.g., `feat: ...`, `fix: ...`, `chore: ...`):
     ```bash
     git commit -m "<conventional commit message>"
     ```
2. If the working tree is already clean, skip committing and proceed to pushing.

## 3. Push to Remote Repository

1. Push the current branch (`main`) to `origin` without force-pushing:
   ```bash
   git push --progress origin main
   ```
   - Never use `--force` or `--force-with-lease` unless explicitly instructed by the user.
   - If GitHub HTTPS times out transiently, retry once. If it still fails, stop and report the network error along with the local commit hash.

## 4. Deploy to Firebase

1. Run the project's Firebase deployment script (builds `dist/` and deploys Hosting + Firestore rules/indexes):
   ```bash
   npm run deploy
   ```
   - If `firebase-tools` reports an authentication or permission error, stop and report the exact error so the user can re-authenticate (`npx firebase-tools login`).

## 5. Final Report

Report back concisely with:
- **Commit**: short hash and commit message (or note that the tree was already clean)
- **Remote Push**: branch and ref range pushed to `origin`
- **Firebase Deploy**: targets deployed (`hosting`, `firestore:rules`, `firestore:indexes`) and live URL (`https://quick-ecommerce-saas-app.web.app`)
