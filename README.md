# ExplainMyBill

A React dashboard for reading U.S. medical provider statements. Try a fictional sample, read a PDF with selectable text, or paste text. The report separates charges, adjustments, insurance payments, patient payments, and the statement balance. Source excerpts and review states show how each figure was read.

## Development

Use Node.js 22.16 or newer.

```sh
cd frontend
npm ci
npm test
npm start
```

`npm run build` produces the deployment files in `frontend/build`. The GitHub workflow builds and tests changes and requests a Render deployment on pushes to `main`. Configure Render to publish that output using Node.js 22 or newer.

## Document handling

Documents stay in the browser and are not sent to a server. PDF.js is bundled with the app. PDFs can be up to 10 MB and 25 pages. For scanned bills or photos, paste the statement text or use a selectable-text PDF. Printing the report includes the breakdown and next steps, with source excerpts omitted.
