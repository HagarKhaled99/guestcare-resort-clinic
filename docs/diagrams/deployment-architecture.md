# Deployment / architecture diagram (owner: Ahmed)

```mermaid
flowchart LR
    subgraph Clients
        D[Doctor / Nurse<br/>clinic computer]
        P[Patient / guest<br/>mobile browser]
    end

    subgraph Vercel
        FE[React 19 SPA<br/>static build<br/>REACT_APP_API_URL]
    end

    subgraph Render
        BE[Spring Boot 4 / Java 21<br/>Docker container<br/>JWT + Spring Security]
    end

    subgraph Neon
        DB[(PostgreSQL 17<br/>Flyway V1–V10)]
    end

    RX[RxNav API<br/>US National Library of Medicine]

    subgraph GitHub
        REPO[Repository main]
        CI[Actions: CI<br/>jest + build + mvn test]
        CD[Actions: Deploy]
    end

    D -- HTTPS --> FE
    P -- HTTPS --> FE
    FE -- "HTTPS /api/** + Bearer JWT" --> BE
    FE -- medicine name suggestions --> RX
    BE -- "JDBC (SSL)" --> DB

    REPO -- pull request --> CI
    CI -- green on main --> CD
    CD -- deploy hook --> BE
    CD -- vercel deploy --> FE
```

| Layer | Technology | Configuration |
|---|---|---|
| Frontend | React 19, React Router, CSS | `vercel.json`, env `REACT_APP_API_URL` |
| Backend | Java 21, Spring Boot 4, Spring Data JPA, Spring Security + JWT | `backend/Dockerfile`, `render.yaml`, env `DB_*`, `JWT_SECRET`, `CORS_ORIGINS` |
| Database | PostgreSQL 17 (Neon), Flyway | migrations in `backend/src/main/resources/db/migration` |
| CI/CD | GitHub Actions | `.github/workflows/ci.yml`, `.github/workflows/deploy.yml` |
