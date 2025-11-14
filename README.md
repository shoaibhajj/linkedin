# LinkedIn Connections Scraper (Playwright)

## Environment variables

- `SCRAPER_API_KEY` — a secret key required in `x-api-key` header when calling POST /runs
- `LI_AT` — optional: LinkedIn li_at cookie (or pass in POST body)
- S3 (optional):
  - `S3_BUCKET`
  - `S3_REGION`
  - `S3_ACCESS_KEY_ID`
  - `S3_SECRET_ACCESS_KEY`

## Endpoints

- `POST /runs` { li_at?: string } => { runId }
  - header: `x-api-key: <SCRAPER_API_KEY>`
- `GET /runs/:id` => job status
- `GET /runs/:id/results` => JSON results

## Usage

1. POST /runs with x-api-key and li_at (if not set in env)
2. Poll GET /runs/:id until `status: succeeded`
3. GET /runs/:id/results

## Deploy on Render

- Create a new Web Service with Docker, connect to this repo, set env variables, and deploy.
- Configure a health check hitting `/` (returns OK).
