# Windows local demo and testing

Use PowerShell with Git, Node.js 22+, Python 3.11+ and Docker running Linux containers. In a new directory run:

```powershell
git clone --branch alpha-4 https://github.com/CRiB-Cloud-Resource-Integration-Bridge/CRiB-Web-App.git
cd CRiB-Web-App/backend
docker run -d --rm --name crib-local-pg -p 127.0.0.1:15439:5432 -e POSTGRES_DB=cribDB -e POSTGRES_PASSWORD=local-fixture postgres:17
docker exec crib-local-pg pg_isready -U postgres -d cribDB
npm ci
$env:NODE_ENV='test'
$env:DATABASE_URL='postgres://postgres:local-fixture@127.0.0.1:15439/cribDB'
$env:SESSION_SECRET=(node -p "require('crypto').randomBytes(32).toString('hex')")
$env:TOKEN_ENCRYPTION_KEY=(node -p "require('crypto').randomBytes(32).toString('base64')")
$env:PORT='18402'
$env:FRONTEND_URL='http://127.0.0.1:18402'
$env:GOOGLE_REDIRECT_URI="$env:FRONTEND_URL/auth/google/callback"
$env:GOOGLE_CLIENT_ID='fixture'
$env:GOOGLE_CLIENT_SECRET='fixture'
node --require ./test/local-demo.js server.js
```

Wait for PostgreSQL to report that it accepts connections. Open http://127.0.0.1:18402 and choose Continue with Google. This local simulation automatically returns to CRiB. Connect Drive to browse and download synthetic files. Keep this terminal and its keys for restarts. On the dashboard choose **My profile → Settings** to change theme and style. Open [Design Lab](http://127.0.0.1:18402/__design) and [Visual sitemap](http://127.0.0.1:18402/__sitemap) directly. These pages use synthetic examples.

For automated checks press Ctrl+C in the server terminal and run `node --require ./test/google-fixture.js server.js`. In a second PowerShell terminal in the cloned repository run:

```powershell
cd backend
npm test
py -m venv "$env:TEMP\crib-browser"
& "$env:TEMP\crib-browser\Scripts\python.exe" -m pip install playwright
& "$env:TEMP\crib-browser\Scripts\python.exe" -m playwright install chromium
& "$env:TEMP\crib-browser\Scripts\python.exe" test/browser_journey.py
& "$env:TEMP\crib-browser\Scripts\python.exe" test/workspace_matrix.py
```

When finished, stop Node with Ctrl+C. To discard the disposable database, run `docker stop crib-local-pg`.
