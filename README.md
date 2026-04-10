# 🏠 Household Vault

A secure Progressive Web App for storing key household information — insurance policies, motoring details, utilities, subscriptions, pets, and more.

## Deploy to Railway

### Option A — GitHub (recommended)
1. Push this folder to a GitHub repo
2. Go to [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub repo**
3. Select your repo — Railway auto-detects Node.js and deploys
4. Click **Generate Domain** in the Settings tab to get your public URL

### Option B — Railway CLI
```bash
npm install -g @railway/cli
railway login
railway init
railway up
railway domain
```

## Install as PWA
Once live on Railway:
- **iPhone/iPad**: Open in Safari → Share → Add to Home Screen
- **Android**: Open in Chrome → menu → Add to Home Screen  
- **Desktop Chrome/Edge**: Click the install icon in the address bar

## Local development
```bash
npm install
npm start
# Open http://localhost:3000
```

## Security note
All data is held in-memory for the session only. Nothing is written to a database or stored on the server. A PIN protects access on each session open. For persistent storage across sessions, use the **Export Data** button to save a JSON backup.
