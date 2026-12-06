param(
  [string]$ServerIp = "8.163.107.105",
  [string]$User = "root",
  [string]$RemoteDir = "/opt/qingjizhang",
  [switch]$SkipMigration
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$ArchivePath = Join-Path $env:TEMP "qingjizhang-src.tar.gz"

Write-Host "1/4 Packing project source..." -ForegroundColor Cyan
if (Test-Path $ArchivePath) { Remove-Item -Force $ArchivePath }

Push-Location $ProjectRoot
try {
  tar -czf $ArchivePath `
    --exclude=node_modules `
    --exclude=.next `
    --exclude=.git `
    --exclude=.local-pgdata `
    --exclude=.env.local `
    --exclude=.env.prod `
    .
} finally {
  Pop-Location
}

Write-Host "2/4 Uploading package to ${User}@${ServerIp}:${RemoteDir}..." -ForegroundColor Cyan
ssh "${User}@${ServerIp}" "mkdir -p ${RemoteDir}"
scp $ArchivePath "${User}@${ServerIp}:${RemoteDir}/app.tar.gz"

$RemoteScript = @'
set -e
cd __REMOTE_DIR__
tar -xzf app.tar.gz
rm -f app.tar.gz

if [ ! -f .env.prod ]; then
  PG_PW=$(openssl rand -hex 16)
  AUTH_SEC=$(openssl rand -hex 24)
  cat > .env.prod <<EOF
POSTGRES_PASSWORD=${PG_PW}
AUTH_SECRET=${AUTH_SEC}
COOKIE_SECURE=false
APP_PORT=80
INVITE_CODE=
EOF
  echo "Generated new .env.prod"
fi

echo "3/4 Building and starting Docker containers..."
docker compose --env-file .env.prod up -d --build

echo "Waiting for PostgreSQL to become ready..."
for i in $(seq 1 30); do
  if docker compose --env-file .env.prod exec -T db pg_isready -U jizhang -d jizhang >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
'@

if (-not $SkipMigration) {
  $RemoteScript += @'

if [ -f deploy/cloudbase_migration.sql ]; then
  echo "4/4 Importing CloudBase production data..."
  docker compose --env-file .env.prod exec -T db psql -U jizhang -d jizhang < deploy/cloudbase_migration.sql
  mv deploy/cloudbase_migration.sql deploy/cloudbase_migration.imported.sql
  echo "Data migration completed!"
fi
'@
}

$RemoteScript += @'

echo "Verifying health endpoint..."
sleep 2
curl -fsS http://127.0.0.1/api/health
echo ""
echo "Deployment complete! Visit: http://__SERVER_IP__"
'@

$RemoteScript = $RemoteScript.Replace("__REMOTE_DIR__", $RemoteDir).Replace("__SERVER_IP__", $ServerIp)

Write-Host "3/4 Deploying on ECS (enter root password once more)..." -ForegroundColor Cyan
$RemoteScript -replace "`r`n", "`n" | ssh "${User}@${ServerIp}" "bash -s"

Remove-Item -Force $ArchivePath -ErrorAction SilentlyContinue
Write-Host "All done! Open http://${ServerIp} in your browser." -ForegroundColor Green
