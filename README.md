# Pathforge Counselor Studio (Walnutech Round 2)

A full-stack demo feature for matching high school students to pre-college programs.

This build is designed to feel like a natural extension of an AI counselor workflow:
- goal-aware matching (not just keyword overlap),
- confidence + fit-tier explainability,
- responsive counselor dashboard UX,
- custom program creation through API,
- run history for session storytelling.

## Tech Stack

- Frontend: React + TypeScript + Vite
- Backend: Express + TypeScript (`tsx` runtime)
- Data: In-memory program catalog seeded from [`src/data/programs.ts`](src/data/programs.ts)

## Quick Start

```bash
cd /Users/deepnayak/Desktop/Walnutech/Software\ Developer/precollege-program-match
npm install
npm run dev
```

This starts:
- API: `http://localhost:8787`
- Web app: `http://localhost:5173`

Vite proxies `/api/*` requests to the backend.

## Scripts

```bash
npm run dev       # start frontend + API
npm run dev:web   # frontend only
npm run dev:api   # API only
npm run build     # typecheck + production build
npm run lint      # lint project
npm run preview   # preview production build
```

## API Endpoints

- `GET /api/health` - API health status
- `GET /api/programs` - list catalog programs
- `POST /api/programs` - add custom program
- `POST /api/match` - run profile-to-program matching
- `GET /api/sessions` - recent match runs
- `POST /api/reset` - reset catalog + run history

## What Improved In This Version

- More accurate matching:
  - token-based major matching,
  - dynamic scoring weights by student goal,
  - stronger logistics and affordability modeling,
  - competitiveness calibration by admission style.
- Better explainability:
  - per-result `fitTier` (`Best Fit`, `Target`, `Stretch`, `Exploratory`),
  - confidence score,
  - richer reasons + cautions.
- Better UX:
  - responsive layout refinements,
  - new score/cost/tier filters,
  - sort by score, confidence, affordability, duration,
  - clearer top recommendation and compare experience.

## 3-Minute Demo Script

1. Show the **Student Blueprint** and mention goal-aware scoring.
2. Click **Run Match API** and point to:
   - top recommendation,
   - fit tier,
   - confidence,
   - explanation bars.
3. Use filters:
   - raise minimum score,
   - change max cost,
   - toggle fit-tier chips,
   - switch sort mode.
4. Add 2-3 programs to **Compare Workbench**.
5. Create a custom program in **Program Builder API** and rerun matching.
6. Show **Recent API Runs** to demonstrate backend session history.
7. Click **Copy Brief** and use it as your narration summary.
