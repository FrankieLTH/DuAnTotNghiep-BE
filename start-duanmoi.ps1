$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    if (-not (Test-Path -LiteralPath '.env')) {
        Copy-Item -LiteralPath '.env.example' -Destination '.env'
        Write-Host 'Created .env from .env.example. Update SMTP/PayOS values when needed.'
    }

    $backendEnv = Join-Path $PSScriptRoot 'project/backend/.env'
    if (-not (Test-Path -LiteralPath $backendEnv)) {
        Copy-Item -LiteralPath 'project/backend/.env.example' -Destination $backendEnv
        Write-Host 'Created project/backend/.env from .env.example.'
    }
    # Build directly to support Windows workspace paths containing spaces/diacritics.
    docker build -t duanmoi-backend -f project/backend/Dockerfile project
    if ($LASTEXITCODE -ne 0) { throw 'Backend image build failed.' }
    docker build -t duanmoi-frontend -f project/frontend/Dockerfile project
    if ($LASTEXITCODE -ne 0) { throw 'Frontend image build failed.' }
    docker compose -p duanmoi up -d --no-build --wait --wait-timeout 180
    if ($LASTEXITCODE -ne 0) { throw 'Container startup failed. Check docker compose -p duanmoi logs.' }
    Write-Host 'Website: http://localhost:5174'
    Write-Host 'Admin:   http://localhost:5174/admin'
} finally {
    Pop-Location
}
