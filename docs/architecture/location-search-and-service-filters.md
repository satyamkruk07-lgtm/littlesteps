# Module 1 & Module 2: Location-Based Daycare Search & Service Schedule Filters

## Overview

Modules 1 and 2 extend public and Parent daycare discovery without sacrificing neighborhood privacy, database cost control, or compatibility with the Phase 11 Batch 1 safe public views (`public_daycare_centers`, `public_availability_slots`, `public_pricing_plans`, `public_reviews`, `public_caregivers`).

---

## Module 1 — Maps & Location-Based Search

### Privacy & Cost Architecture
- **Zero Paid External Keys:** Uses zero-cost client/server geographic primitives in [geo.ts](file:///c:/Users/satya/Projects/little-steps/lib/location/geo.ts) plus an interactive SVG neighborhood map ([DaycareLocationMap.tsx](file:///c:/Users/satya/Projects/little-steps/features/parent/components/DaycareLocationMap.tsx)). No Google Maps or paid geocoding API dependency was added.
- **Parent Location Privacy:** Opt-in browser `navigator.geolocation` runs transiently inside `DaycareFilters.tsx` only when the Parent explicitly clicks **Use My Location** and grants browser permission. Coordinates are forwarded strictly as ephemeral search URL query parameters (`lat`, `lng`, `radiusKm`) and are **never saved** to `profiles` or analytics tables.
- **Exact Street/GPS Masking:**
  - `daycare_centers.latitude` and `daycare_centers.longitude` remain private base-table columns accessible to the owning Provider and Admin, never exposed directly on `public_daycare_centers`.
  - The proposed SECURITY DEFINER RPC `public.search_public_daycare_locations(p_lat, p_lng, p_city, p_locality, p_postal_code, p_radius_km)` validates input latitude `[-90, 90]`, longitude `[-180, 180]`, and radius `[1, 250]`, computes great-circle distance server-side, filters published & admin-approved centres within radius, and returns **neighborhood-rounded coordinates** (`ROUND(..., 2)` ~ 1.1 km precision via `maskNeighborhoodCoordinate()`) alongside `postal_prefix` and `approximate_km` (`~X.X km away`).
- **Pre-Migration Compatibility:** Until `20261224040000_step2_marketplace_modules.sql` is applied remotely, [queries.ts](file:///c:/Users/satya/Projects/little-steps/lib/parent/queries.ts) gracefully falls back to curated city/locality/postal centroid resolution in `resolveLocationQuery()` + Haversine distance (`calculateHaversineKm()`).

### Key Files
- Schema & RPC: [20261224040000_step2_marketplace_modules.sql](file:///c:/Users/satya/Projects/little-steps/supabase/proposed/20261224040000_step2_marketplace_modules.sql)
- Pure Geo & Privacy Math: [geo.ts](file:///c:/Users/satya/Projects/little-steps/lib/location/geo.ts)
- Provider Coordinate Capture: [CenterForm.tsx](file:///c:/Users/satya/Projects/little-steps/features/provider/components/CenterForm.tsx), [validation.ts](file:///c:/Users/satya/Projects/little-steps/lib/provider/validation.ts), [actions.ts](file:///c:/Users/satya/Projects/little-steps/features/provider/actions.ts)
- Parent Search & Map UI: [DaycareFilters.tsx](file:///c:/Users/satya/Projects/little-steps/features/parent/components/DaycareFilters.tsx), [DaycareLocationMap.tsx](file:///c:/Users/satya/Projects/little-steps/features/parent/components/DaycareLocationMap.tsx), [DaycareDiscoveryResults.tsx](file:///c:/Users/satya/Projects/little-steps/features/parent/components/DaycareDiscoveryResults.tsx), [DaycareCard.tsx](file:///c:/Users/satya/Projects/little-steps/components/parent/DaycareCard.tsx), [page.tsx](file:///c:/Users/satya/Projects/little-steps/app/parent/daycare/page.tsx)

---

## Module 2 — Day, Night & Emergency Service Filters

### Operational Safety Rules
- **No Unfounded Emergency Assumptions:** A `daycare_centers.is_24_7 = true` setting alone does **NOT** imply emergency availability. Providers must explicitly opt in via `offers_emergency_care = true`, and database check constraint `chk_daycare_emergency_config` requires operational/contact details (`emergency_contact_note`, `contact_phone`, or `contact_email`) whenever emergency care is enabled.
- **Per-Window Support:** Providers configure `offers_day_care`, `offers_night_care`, `offers_emergency_care`, explicit `day_start_time`/`day_end_time` and `night_start_time`/`night_end_time` in [CenterForm.tsx](file:///c:/Users/satya/Projects/little-steps/features/provider/components/CenterForm.tsx), and tag individual slots with `service_period` (`day`, `night`, `emergency`, `full_24_7`) in [AvailabilityCalendarManager.tsx](file:///c:/Users/satya/Projects/little-steps/features/provider/components/AvailabilityCalendarManager.tsx).
- **Safe Public Companion Views:** `public_daycare_services` and `public_slot_service_windows` expose approved service toggles/windows without changing the exact column contracts of Batch 1 views verified by `20261224020000_public_catalog_privacy_and_views_verify.sql`.
- **Combined Filtering:** Pure helper [discovery-filter-core.ts](file:///c:/Users/satya/Projects/little-steps/lib/parent/discovery-filter-core.ts) combines location, Day/Night/Emergency flags, 24×7, `availableDate`, `timeWindow` (`morning`, `afternoon`, `evening`, `overnight`), dynamic category, dynamic age group, max price, open-slot availability, and sort order (`distance_asc`, `price_asc`, `price_desc`, `rating_desc`, `newest`).
