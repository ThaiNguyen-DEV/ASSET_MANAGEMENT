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

## Deploy the frontend to VM114

The current frontend build is served by Nginx at `http://172.18.0.147/`. To publish a later frontend change from a Windows development machine:

```powershell
npm run build
scp -r dist/* duythai@172.18.0.147:/var/www/caro-asset/
```

Nginx configuration is tracked in `deploy/caro-asset.nginx.conf`; it includes the React Router fallback for direct links such as `/assets` and `/asset/<uuid>`. This is frontend hosting only. LocalStorage remains per browser/device and is not connected to PostgreSQL, so users do not share asset changes yet.

## Current scope

The app includes asset CRUD, search and department filtering, a data-driven dashboard, warranty overview, UUID detail routes, QR generation, Excel sheet selection and preview, merge/update/replace import modes, 13-field Excel export, and responsive navigation. Services are isolated under `src/service.ts` for later API replacement. PostgreSQL is provisioned on VM114 but the frontend is not connected to it; the API and shared database integration remain future work.
