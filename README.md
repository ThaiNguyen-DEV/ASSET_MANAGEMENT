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

## Current scope

The app includes asset CRUD, search and department filtering, a data-driven dashboard, warranty overview, UUID detail routes, QR generation, Excel sheet selection and preview, merge/update/replace import modes, 13-field Excel export, and responsive navigation. Services are isolated under `src/service.ts` for later API replacement. Backend, PostgreSQL and deployment are out of scope for this phase.
