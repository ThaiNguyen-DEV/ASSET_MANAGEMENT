# CARO ASSET MANAGEMENT

Frontend Phase 1 for CARO PREMIUM DANANG HOTEL. The browser stores records in LocalStorage on the current device. This is development data, not a shared or authoritative database.

## Run locally

```sh
npm install
npm run dev
```

Open the URL printed by Vite (usually `http://localhost:5173`). Create a production frontend build with `npm run build` and preview it with `npm run preview`.

## Data source checked

The supplied `DS DỤNG CỤ.xlsx` is a single-sheet workbook named `Sheet1`, with data starting on row 3. Its headers describe 10 fields: STT, device name, department, location, asset code, model, serial number, in-use date, warranty period and supplier. It is not the 13-column workbook named in the project brief. The importer reads the actual workbook headers and retains unknown source columns in the preview only; export uses the specified 13-column asset layout. No workbook data was altered or copied into the app automatically.

## VM114 deployment status

Nginx serves the frontend at `http://172.18.0.147/`. PostgreSQL 14 is provisioned on VM114, and the API source is in `backend/app`. The API runs behind Nginx at `/api`; only the QR asset detail endpoint is public. Admin reads and writes require the shared Admin login.

To publish a later frontend change from a Windows development machine:

```powershell
npm run build
scp -r dist/* duythai@172.18.0.147:/var/www/caro-asset/
```

Nginx configuration is tracked in `deploy/caro-asset.nginx.conf`; it includes the API proxy and React Router fallback for direct links such as `/assets` and `/asset/<uuid>`. The API systemd unit template is in `deploy/caro-asset-api.service`. Credentials belong in the server-only `backend/.env` file and must never be committed.

## Current scope

The app includes asset CRUD, search and department filtering, a data-driven dashboard, warranty overview, UUID detail routes, QR generation, Excel sheet selection and preview, merge/update/replace import modes, 13-field Excel export, and responsive navigation. Shared data access uses `src/api.ts`; `src/service.ts` remains for migrating existing browser data into the server database.
