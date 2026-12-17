# Teochew Showcase — 3-Module Standalone Webapp

Dedicated standalone web application containing strictly **three main modules**:
1. **Virtual Exhibition & Showcasing Booth** (`/booths`) — 3NF category/zone filtering, real-time search, Liquid Glass booth cards, and video/exhibitor detail modals.
2. **Event Introduction & Information** (`/events`) — Convention overview, pending specification status banner, featured highlights, day-by-day schedule timeline, and venue directory.
3. **Photo Gallery with Capture/Upload & Facial Sorting/Clustering** (`/gallery`) — Live webcam capture and file upload, browser-side 128-dim FaceNet (`@vladmandic/face-api`) extraction, server-side cosine facial clustering, person cluster filtering with targeted bounding boxes, selfie-based photo ranking, and tap-to-enlarge lightbox.

Includes a lightweight CSRF-protected Admin panel (`/admin`) strictly for managing these three modules. Final delivery timeline and detailed specifications are pending confirmation from the Teochew Association team.

## Stack & Hosting Compatibility
- **Backend**: Pure OOP PHP 8.2 (`backend/`) with PDO prepared statements, 3NF MySQL/MariaDB (`database/schema.sql`), session admin auth, CSRF protection, and protected upload storage (`storage/uploads/`). Exabytes shared-hosting compatible.
- **Frontend**: React 19 + TypeScript (`frontend/`) built locally to static assets (`public/app.html` + `public/assets/`). DELTA Liquid Glass light/dark UI with QIU corporate palette (`#e92d30`, `#231f20`, `#ffffff`).

## Local Workstation Ports (`3360` / `3369`)
1. Initialize isolated MariaDB (`127.0.0.1:3369`) and seed initial data:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\init-db.ps1
   ```
2. Build static frontend:
   ```powershell
   cd frontend
   npm install
   npm run build
   ```
3. Verify configuration & launch (`http://127.0.0.1:3360`):
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\start.ps1 -Check
   powershell -ExecutionPolicy Bypass -File .\start.ps1
   ```
4. Run unit & disposable-DB integration tests:
   ```powershell
   C:\xampp\php\php.exe .\scripts\run-tests.php
   ```
