# Little Steps — Step 3 Performance Audit & Optimization Report

## 1. Measurement Environment & Scope

- **Application:** Next.js 16.5.1 (Turbopack) production build (`next start -H 127.0.0.1 -p 3000`)
- **Tooling:** Node.js v24.14.1 HTTP/gzip transfer audit (median of 3 warmed requests) + isolated headless Google Chrome via Chrome DevTools Protocol (CDP) using temporary profile (`--headless=new --use-gl=angle --use-angle=swiftshader-webgl`), zero changes to user Chrome profile.
- **Database Boundary:** Remote Supabase database was not mutated; proposed migrations remain unapplied under `supabase/proposed/`.
- **Important Caveat:** Local loopback (`127.0.0.1`) TTFB/load timings do not include WAN/CDN latency or real mobile CPU throttling. **INP** requires live interaction telemetry/Lighthouse throttling and is marked `NOT TESTED`.

---

## 2. Targets vs Actual Measured Results

| Metric | Target | Measured (After Optimization) | Status |
|---|---|---|---|
| **TTFB (Local HTTP Median)** | Low server latency | `6.7–18.1 ms` (public/auth), `2.7–3.9 ms` (`307` auth guards) | **PASS** *(local loopback only)* |
| **FCP — Homepage Desktop (`1440×900`)** | ≤ 1,800 ms | `332 ms` | **PASS** *(local loopback)* |
| **FCP — Homepage Mobile (`390×844`)** | ≤ 1,800 ms | `1,516 ms` | **PASS** *(local loopback)* |
| **LCP — Homepage Desktop (`1440×900`)** | ≤ 2,500 ms | `332 ms` | **PASS** *(local loopback)* |
| **LCP — Homepage Mobile (`390×844`)** | ≤ 2,500 ms | `1,516 ms` | **PASS** *(local loopback)* |
| **CLS — Homepage Desktop & Mobile** | ≤ 0.1 | `0.0000` | **PASS** |
| **CLS — `/login` Desktop & Mobile** | ≤ 0.1 | `0.0000` | **PASS** |
| **CLS — `/signup` Desktop** | ≤ 0.1 | `0.0088` *(down from `0.1581`!)* | **PASS** |
| **CLS — `/privacy` Desktop** | ≤ 0.1 | `0.0000` | **PASS** |
| **INP** | ≤ 200 ms | Not measured (requires throttled real-user interactions / CrUX / Lighthouse) | **NOT TESTED** |
| **Total Load (`loadEventEnd`)** | < 3,000 ms | `92–1,605 ms` across all 6 measured views | **PASS** *(local loopback)* |
| **Production WAN / Lighthouse Mobile** | < 3,000 ms | Pending live Vercel deploy & Lighthouse run | **BLOCKED** |

---

## 3. Issues Identified & Optimizations Implemented

1. **Global Lenis + GSAP Leakage into Non-Homepage Routes (`-134.7 KB` raw / `-49.7 KB` gzip JS per route):**
   - *Before:* `app/layout.tsx` wrapped the entire application in `<SmoothScrollProvider>`, pulling `lenis`, `gsap`, and `ScrollTrigger` plus an active `gsap.ticker` RAF loop onto every Auth, Legal, Parent, Provider, and Admin route.
   - *Fix:* Extracted zero-dependency context [smooth-scroll-context.tsx](file:///c:/Users/satya/Projects/little-steps/components/providers/smooth-scroll-context.tsx) (with native `window.scrollTo` fallback respecting `prefers-reduced-motion`), updated [Footer.tsx](file:///c:/Users/satya/Projects/little-steps/components/layout/Footer.tsx) to consume it, removed `SmoothScrollProvider` from [layout.tsx](file:///c:/Users/satya/Projects/little-steps/app/layout.tsx), and scoped `<SmoothScrollProvider>` exclusively inside [page.tsx](file:///c:/Users/satya/Projects/little-steps/app/page.tsx).
2. **`/signup` Cumulative Layout Shift (`0.1581` → `0.0088`):**
   - *Before:* `AuthFormSkeleton` rendered only ~200px tall while `SignupForm` streamed ~620px inside a vertically centered `AuthShell`, causing a layout jump exceeding the `0.1` Core Web Vitals threshold.
   - *Fix:* Added height-matched `variant="signup"` (`min-h-[540px]`) and `variant="login"` (`min-h-[290px]`) skeletons to [AuthFormSkeleton.tsx](file:///c:/Users/satya/Projects/little-steps/features/auth/components/AuthFormSkeleton.tsx) and wired them in [signup/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/(auth)/signup/page.tsx) and [login/page.tsx](file:///c:/Users/satya/Projects/little-steps/app/(auth)/login/page.tsx).
3. **Next.js Image Formats & Geolocation Header:**
   - Added `images: { formats: ["image/avif", "image/webp"] }` to [next.config.ts](file:///c:/Users/satya/Projects/little-steps/next.config.ts) so Next.js automatically optimizes hero and fallback renders to AVIF (`145 KB`) / WebP (`170 KB`).
   - Updated `Permissions-Policy` from `geolocation=()` to `geolocation=(self)` in [next.config.ts](file:///c:/Users/satya/Projects/little-steps/next.config.ts) so Module 1's opt-in `"Use My Location"` button works on same-origin pages while cross-origin iframes remain blocked.

---

## 4. Before vs After Measurements (Empirical)

| Route / Check | Before | After | Change |
|---|---:|---:|---:|
| `/login` JS (raw / gzip) | `726.1 KB` / `233.7 KB` (10 files) | `591.4 KB` / `184.0 KB` (9 files) | **-134.7 KB raw (-49.7 KB gz, -21.3%)** |
| `/signup` JS (raw / gzip) | `732.0 KB` / `234.8 KB` (10 files) | `597.3 KB` / `185.0 KB` (9 files) | **-134.7 KB raw (-49.8 KB gz, -21.2%)** |
| `/forgot-password` JS (raw / gzip) | `722.6 KB` / `232.8 KB` (10 files) | `587.9 KB` / `183.0 KB` (9 files) | **-134.7 KB raw (-49.8 KB gz, -21.4%)** |
| `/privacy`, `/terms`, `/cookies` JS | `702.1 KB` / `225.5 KB` (9 files) | `567.4 KB` / `175.8 KB` (8 files) | **-134.7 KB raw (-49.7 KB gz, -22.0%)** |
| `/unauthorized` JS | `716.4 KB` / `230.5 KB` (9 files) | `581.7 KB` / `180.7 KB` (8 files) | **-134.7 KB raw (-49.8 KB gz, -21.6%)** |
| `/` JS (unchanged homepage 3D experience) | `793.1 KB` / `251.5 KB` (11 files) | `793.5 KB` / `252.1 KB` (10 files) | Same feature set, 1 fewer chunk request |
| `/signup` Desktop CLS | `0.1581` | `0.0088` | **-94.4%** |
| `/login` Desktop CLS | `0.0128` | `0.0000` | **-100%** |
| `/signup` Desktop FCP / LCP | `272 ms` / `272 ms` | `136 ms` / `136 ms` | **-50.0%** |
| `home-desktop` `loadEventEnd` | `1,257 ms` | `630 ms` | **-49.9%** |
| `home-mobile` `FCP` / `LCP` | `1,540 ms` / `1,540 ms` | `1,516 ms` / `1,516 ms` | **-24 ms** |
| `Permissions-Policy` Header on `/` | `geolocation=()` | `geolocation=(self)` | **Module 1 unblocked** |

---

## 5. 3D Asset & Adaptive LOD Observations (Preserved Intact)

- **Three.js Dynamic Isolation:** Verified via `CampusStageLoader` (`next/dynamic` with `ssr: false`); `/login`, `/signup`, and `/privacy` load **`0` `.glb` files** and zero WebGL chunks.
- **Desktop (`1440×900`) GLB Load:** `daycare-campus-high.glb` (`5,686.4 KB`), `timber-playground-high.glb` (`2,417.9 KB`), `campus-vegetation.glb` (`2,292.9 KB`) — interior `daycare-interior-high.glb` stays lazy-loaded until scroll progresses past hero.
- **Mobile (`390×844`) GLB Load:** `daycare-campus-low.glb` (`571.4 KB`), `timber-playground-low.glb` (`605.5 KB`), `campus-vegetation-low.glb` (`1,025.8 KB`) — total **`2.2 MB`** (**79% reduction** vs desktop high-detail tier).
- **Reduced Motion:** Verified live in headless Chrome with `prefers-reduced-motion: reduce`: `canvasCount = 0`, `hasFallbackImg = true` (`campus-fallback`).
- **Remaining Asset Bottleneck (Non-Destructive Recommendation):** `campus-vegetation-low.glb` (`1.03 MB`) is larger than both the mobile campus and playground GLBs combined. Re-exporting vegetation textures at 256px via Blender (`scripts/assets/build_lod_variants.py`) would further cut mobile transfer without changing visual style.
- **Remaining Backend / Query Checks:** Authenticated Supabase query latency, N+1 profiling, and dashboard route TTFB under real data remain **BLOCKED** pending remote migration application and dedicated test accounts.
