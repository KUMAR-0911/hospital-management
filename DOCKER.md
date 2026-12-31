# Azure container deployment

Build the backend from the repository root.

```powershell
docker build -t hospital-backend:latest ./backend
```

Push the image to your registry and deploy on port 5000. Set DATABASE_URL, JWT_SECRET, NODE_ENV, APPLICATIONINSIGHTS_CONNECTION_STRING and CORS_ORIGIN at runtime. Apply the holds migration before deploying this release to an existing database. See backend/README.md.

Build the frontend once. Docker excludes frontend/.env.

```powershell
docker build -t hospital-frontend:remote ./frontend
```

Deploy the frontend on port 3000 with NEXT_PUBLIC_API_URL set to the public backend URL ending in /api/v1. Restart the frontend after changing this setting. Set backend CORS_ORIGIN to the HTTPS frontend origin without a trailing slash and restart the backend.
