# The Lost & Found Detective

An intelligent campus and community recovery platform pairing multimodal AI attribute extraction, spatial-temporal match scoring, privacy-sealed found-item photos, blind ownership verification, and an animated real-world Leaflet GPS & Satellite map backed by Cloud SQL (PostgreSQL + Drizzle ORM).

---

## Key Features

- **Multimodal Vision & Intake Pipeline** (`src/agents/geminiService.ts`): Automatically extracts structured brand, color, category, estimated value, and non-obvious hidden security questions from item photos and descriptions, with deterministic offline fallback when the AI service is unavailable or times out.
- **Client-Side Image Compression** (`src/services/imageOptimizer.ts`): Resizes uploaded photos (max 1024px) and compresses to JPEG in browser memory via offscreen canvas before base64 upload.
- **Spatial-Temporal Match Engine** (`src/agents/matchingLogic.ts`): Ranks lost/found candidates using multimodal cosine similarity, Haversine GPS distance decay, and chronological loss-before-found alignment.
- **Privacy-Sealed Found Evidence & Blind Verification** (`src/agents/verificationLogic.ts`): Redacts found-item photos and serial numbers server-side until a claimant passes blind verification questions generated from hidden intake clues.
- **Realistic Animated GPS & Satellite Map** (`src/components/RealGpsMap.tsx`, `src/components/SpatialExplorer.tsx`): Live Leaflet + OpenStreetMap / Aerial Satellite base-layer switcher, animated pulsing GPS beacons, curved geodesic match arcs, smooth camera fly-over tour, cached place search, and watch-zone geofence alerts.
- **Animated Brand Splash, Ambient Backdrop & 3D Tilt Cards** (`src/components/SplashIntro.tsx`, `src/components/BrandLogo.tsx`, `src/components/AnimatedBackdrop.tsx`, `src/components/TiltCard3D.tsx`): Custom brushed-gold compass crest splash intro on startup, GPU-composited drifting obsidian-gold backdrop, pointer/gyro 3D tilt cards, Case Dossier modal (`ItemDetailModal.tsx`), bookmarks, and Calm/3D Tilt toggle.
- **Username/Password Accounts & Campus Security Dispute Desk** (`src/lib/passwordAuth.ts`, `src/components/SecurityPortal.tsx`): Salted scrypt password hashing, HMAC-signed session tokens, QR handoff passes, and escalated claim arbitration.

---

## Architecture Overview

```text
├── server.ts                        # Express + Vite server entry, REST API & Drizzle orchestration
├── vitest.config.ts                 # Vitest runner configuration targeting tests/
├── src/
│   ├── App.tsx                      # Root layout, MotionConfig transitions & modal coordinator
│   ├── types.ts                     # Shared TypeScript domain interfaces
│   ├── agents/
│   │   ├── geminiService.ts         # Multimodal Gemini intake, embeddings & timeout fallbacks
│   │   ├── pipeline.ts              # Server-side intake, matching & verification workflows
│   │   ├── matchingLogic.ts         # Spatial, temporal & vector similarity scoring
│   │   ├── verificationLogic.ts     # Privacy redaction & blind Q&A evaluation
│   │   └── locationLogic.ts         # GPS-to-3D projection & deterministic QR grid generator
│   ├── components/
│   │   ├── BrandLogo.tsx            # Custom SVG brushed-gold compass shield emblem
│   │   ├── SplashIntro.tsx          # Animated opening logo splash with immediate skip support
│   │   ├── AnimatedBackdrop.tsx     # GPU-composited drifting obsidian-gold ambient backdrop
│   │   ├── AppHeader.tsx            # Top navigation & branded header
│   │   ├── WorkspaceBar.tsx         # Auth session, 3D tilt toggle, watchlist badge & alerts bar
│   │   ├── TiltCard3D.tsx           # Hardware-accelerated pointer/gyro 3D tilt & sheen wrapper
│   │   ├── ItemDetailModal.tsx      # 3D-sprung Case Dossier, timeline & share modal
│   │   ├── SpatialExplorer.tsx      # Memoized Real GPS & Satellite map shell
│   │   ├── LiveFeed.tsx             # Debounced search, sort, bookmarks & O(1) lookup maps
│   │   ├── FeedItemCard.tsx         # Memoized 3D-tilting lost/found report card
│   │   ├── MatchCandidateCard.tsx   # Memoized 3D-tilting match card & animated confidence meter
│   │   ├── IntakeForm.tsx           # Report form with validation, GPS pin-drop & sample presets
│   │   ├── PhotoDropzone.tsx        # Image validator & canvas compression uploader
│   │   ├── AttributePreviewCard.tsx # Structured AI/fallback attribute tag preview
│   │   ├── RealGpsMap.tsx           # Animated Street/Satellite Leaflet map, beacons, arcs & tour
│   │   ├── VerificationModal.tsx    # Blind Q&A modal for ownership verification
│   │   ├── RecoveryPassModal.tsx    # QR handoff pass dialog
│   │   ├── ProfileView.tsx          # User profile & preferred handoff settings
│   │   ├── SecurityPortal.tsx       # Security admin queue for escalated claims
│   │   └── AuthModal.tsx            # Username/password login & registration modal
│   ├── hooks/
│   │   ├── useDetectiveWorkspace.ts # Centralized feed state, memoized selectors & actions
│   │   ├── useMotionPreferences.ts  # 3D tilt mode, passive gyro tilt & saved case bookmarks
│   │   └── useDebouncedValue.ts     # Debounce hook & pure debounce scheduler
│   ├── services/
│   │   ├── apiClient.ts             # AbortController timeout fetch wrapper & TTL intake cache
│   │   ├── cache.ts                 # Generic bounded LRU + TTL cache utility
│   │   ├── feedReducer.ts           # Deterministic client state machine
│   │   ├── imageOptimizer.ts        # Offscreen canvas downscaling & JPEG compression
│   │   ├── motionPhysics.ts         # Pure 3D tilt angles, sorting & deep-link hash helpers
│   │   └── validation.ts            # Pure validators for intake, uploads, auth & Q&A
│   ├── db/
│   │   ├── index.ts                 # PostgreSQL connection pool & Drizzle instance
│   │   ├── schema.ts                # PostgreSQL schema (users, items, matches, sessions, alerts)
│   │   ├── users.ts                 # Account queries & client projection
│   │   └── seed.ts                  # Idempotent demo items & starter matches
│   ├── lib/
│   │   └── passwordAuth.ts          # Salted scrypt password hashing & HMAC token signing
│   └── middleware/
│       └── auth.ts                  # Bearer token authentication middleware
└── tests/
    ├── matching.test.ts             # Spatial-temporal matching, embeddings & 3D projection tests
    ├── aiAnalysisAndFallback.test.ts# AI intake fallbacks, timeouts, verification & cache tests
    ├── validation.test.ts           # Form, file, credential & privacy redaction tests
    ├── stateAndEfficiency.test.ts   # Reducer states, error paths, debounce, image & timeout tests
    ├── motionAndFeatures.test.ts    # 3D tilt physics, sorting & case dossier share hash tests
    └── passwordAuth.test.ts         # Username normalization, scrypt & HMAC token verification tests
```

---

## Environment Variables

Configure environment variables via `.env` (see `.env.example`):

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Optional (Recommended) | Gemini API key for multimodal intake, embeddings, and Q&A evaluation; falls back cleanly to local deterministic extractors if unset |
| `SQL_HOST` | Yes | PostgreSQL / Cloud SQL host address |
| `SQL_USER` | Yes | PostgreSQL database username |
| `SQL_PASSWORD` | Yes | PostgreSQL database password |
| `SQL_DB_NAME` | Yes | PostgreSQL target database name |
| `SESSION_SECRET` | Optional (Recommended) | HMAC secret (16+ chars) for signing auth session tokens |
| `APP_URL` | Optional | Public origin URL of the running app |

---

## Getting Started

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Start development server (Express + Vite on port 3000)**

   ```bash
   npm run dev
   ```

3. **Build & run production bundle**

   ```bash
   npm run build
   npm start
   ```

---

## Running Tests & Type Checks

Run the complete Vitest unit and integration suite in `tests/`:

```bash
npm test
```

Watch tests interactively during development:

```bash
npm run test:watch
```

Run strict TypeScript type-checking:

```bash
npm run lint
```
