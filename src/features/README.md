# Future feature modules

Version 1 of Marina FC is informational only. Future capabilities should be added here as
self-contained folders, one per entry in `src/config/features.ts`:

```
src/features/
  booking/             # Version 2 – turf & pickleball booking, slot calendar, confirmations
  academy/             # Version 3 – admissions, accounts, batches, attendance, fees
  tournament-hub/      # Version 4 – registration, fixtures, leaderboards, results
  business/            # Version 5 – corporate enquiries, memberships, payments, admin, CRM
```

Each module should own its components, hooks, API client and types, and expose a single entry
component. To switch one on:

1. Build the module in its folder.
2. Set `enabled: true` for it in `src/config/features.ts`.
3. Uncomment / add its entry in `src/config/navigation.ts`.
4. Add a page for it (route + `src/pages/`) and swap the matching "coming soon" state for the live CTA.

Backend services (auth, database, payments) are intentionally absent in Version 1; add them as
separate services and talk to them through a thin API client inside the module.
