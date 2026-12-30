# KagazMukt

A private, account-free workspace for preparing repetitive paperwork. KagazMukt is designed so people review every value; it never submits a form automatically.

Profile details stay in tab memory unless you explicitly download an age-encrypted profile file. The file is protected by a passphrase you control; a lost passphrase cannot be recovered here.

## Requirements

- Node.js LTS `>=24.19.0` and npm `>=11.17.0`
- Tested in this workspace with Node.js `v24.19.0` and npm `11.17.0`

Install the current Node.js LTS on Windows with the official WinGet package:

```powershell
winget install --id OpenJS.NodeJS.LTS -e
```

If you use nvm-windows instead, choose the tested Node version:

```powershell
nvm install 24.19.0
nvm use 24.19.0
```

Open a new PowerShell window after installing Node, then from `D:\KagazMukt`:

```powershell
node --version
npm.cmd --version
npm.cmd ci
npm.cmd run dev
```

Open `http://127.0.0.1:5173/`. Stop the local development server with `Ctrl+C` in the PowerShell window where it is running.

## Verification

Run the complete local checks:

```powershell
npm.cmd run verify
```

This runs ESLint, TypeScript checking, Vitest once, and the production build. To run one check:

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run test
npm.cmd run build
```

Dependencies are pinned in `package.json` and `package-lock.json`; use `npm.cmd ci` for a reproducible install.
