# Install my Claude Code setup on this Windows machine. The logic is in install.mjs; this only checks for Node
# and passes the options on (the old -TestRoot / -AllowUnmerged / -OverwriteLocalEdits spellings still work).
#   powershell -ExecutionPolicy Bypass -File install.ps1 [-TestRoot <dir>] [-AllowUnmerged] [-OverwriteLocalEdits]
param([string]$TestRoot, [switch]$AllowUnmerged, [switch]$OverwriteLocalEdits)

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host 'Node.js 20 or newer is needed (winget install OpenJS.NodeJS.LTS). Open a new terminal after installing it.' -ForegroundColor Yellow
    exit 1
}
$options = @()
if ($TestRoot) { $options += '--test-root', $TestRoot }
if ($AllowUnmerged) { $options += '--allow-unmerged' }
if ($OverwriteLocalEdits) { $options += '--overwrite-local-edits' }
& node (Join-Path $PSScriptRoot 'install.mjs') @options
exit $LASTEXITCODE
