# Deployment – Vercel (frontend) + Render (backend) + Neon (database)

Owner: Ahmed. Everything below is done once; after that every merge into `main` deploys automatically.

```
 Browser ──HTTPS──> Vercel (React build)  ──REACT_APP_API_URL──>  Render (Spring Boot, Docker)  ──JDBC/SSL──>  Neon (PostgreSQL)
```

## 1. Backend on Render

1. https://render.com → sign in with GitHub → **New → Blueprint** → choose the repository.
   Render reads `render.yaml` and creates the web service `resort-clinic-backend` (Docker, folder `backend`).
2. Fill in the environment variables (ask Hagar for the Neon values in a **private** message):

   | Variable | Example |
   |---|---|
   | `DB_URL` | `jdbc:postgresql://<neon-host>/clinic?sslmode=require` |
   | `DB_USERNAME` | `<neon user>` |
   | `DB_PASSWORD` | `<neon password>` |
   | `JWT_SECRET` | a random text of **at least 32 characters** (not the one from `.env`) |
   | `CORS_ORIGINS` | the Vercel address from step 2, e.g. `https://resort-clinic.vercel.app` |

3. First deploy: **Manual Deploy → Deploy latest commit**. Flyway creates all tables (V1 … V10).
4. Check: `https://<render-name>.onrender.com/api/health` → `{"status":"UP","database":"UP"}`.
5. **Settings → Deploy Hook** → copy the URL → GitHub repo → Settings → Secrets and variables → Actions →
   New secret `RENDER_DEPLOY_HOOK_URL`.

> The free Render plan sleeps after 15 minutes without requests; the first request then takes ~1 minute.
> Open `/api/health` a minute before the demo.

## 2. Frontend on Vercel

1. https://vercel.com → **Add New → Project** → import the repository (framework: Create React App).
   `vercel.json` already sets the build command, the `build` folder and the rewrite that makes page refreshes work.
2. **Settings → Environment Variables**: `REACT_APP_API_URL` = the Render address (no `/` at the end).
3. Deploy. Copy the Vercel address into Render's `CORS_ORIGINS` (step 1.2) and redeploy the backend.
4. For deploys from GitHub Actions (optional – Vercel's own Git integration also deploys `main`):
   create a token (Account → Tokens) and add the secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`
   (the two ids are in `.vercel/project.json` after running `npx vercel link` once locally).

## 3. How the pipeline works

| Workflow | When | What |
|---|---|---|
| `.github/workflows/ci.yml` | every pull request to `main` + every merge | frontend tests + build, backend `mvn test` |
| `.github/workflows/deploy.yml` | after CI succeeded on `main`, or "Run workflow" | Render deploy hook + Vercel production deploy |

A pull request can only be merged when both CI jobs are green
(repo → Settings → Branches → rule for `main` → *Require status checks*: `Frontend – tests + build`, `Backend – mvn test`).

## 4. Run the backend in Docker locally (optional)

```bash
docker build -t resort-clinic-backend backend
docker run -p 8080:8080 --env-file backend/.env resort-clinic-backend
```

## 5. Live addresses (fill in after the first deploy)

| | URL |
|---|---|
| Frontend (Vercel) | `https://…vercel.app` |
| Backend (Render) | `https://…onrender.com/api/health` |
