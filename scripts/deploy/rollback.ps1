#Requires -Version 5.1
<#
.SYNOPSIS
  Rolls one SUNSKY app (admin, website or cache) back to the commit recorded before the last
  deploy.

.DESCRIPTION
  The same file lives in all three repositories (scripts\deploy\rollback.ps1), next to
  deploy.ps1. It reads <StateDir>\previous-commit.txt (written by deploy.ps1 just before it
  changed the code), shows the recent deploy history, and runs deploy.ps1 with:
    -Ref <that commit> -Mode Reset -IsRollback
  so the rollback takes the same path as a deploy: git reset --keep, npm ci, build, pm2
  stop/start with the port check, smoke tests, pm2 save.

  A rollback never touches the database. If the release ran migrations, the database keeps
  them: the previous code must work with the newer schema (expand/contract). Undoing a
  migration is a separate, manual and approved step; see docs\handover\14-release-and-rollback.md
  in the sunsky-admin repository. For the cache, a release that changed what the ingest writes
  needs a re-ingest after the rollback (same document).

  Exit codes: 0 rolled back (or dry run done), 1 failed, 2 refused.

  Run it on the server in Windows PowerShell 5.1:
    powershell -NoProfile -ExecutionPolicy Bypass -File C:\projects\sunsky-admin\scripts\deploy\rollback.ps1 -WhatIf
    powershell -NoProfile -ExecutionPolicy Bypass -File C:\projects\sunsky-admin\scripts\deploy\rollback.ps1

.PARAMETER To
  Roll back to this commit instead of the recorded one (a full or abbreviated SHA, or a tag).
.PARAMETER StateDir
  Default: %ProgramData%\sunsky-deploy\<app> (the same as deploy.ps1).
.PARAMETER DryRun
  Same as -WhatIf: show what would happen, change nothing.
.PARAMETER Force
  Passed to deploy.ps1: reset even when the target is not an ancestor of HEAD, start while an
  ingest runs (cache), redeploy when already there.
.PARAMETER KeepRunning
  Passed to deploy.ps1.
.PARAMETER AlsoStart
  Passed to deploy.ps1: processes to start at the end although they are stopped now.
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [string]$To,
  [string]$StateDir,
  [switch]$DryRun,
  [switch]$Force,
  [string[]]$KeepRunning = @(),
  [string[]]$AlsoStart = @()
)

$ErrorActionPreference = 'Stop'
$dry = [bool]($DryRun -or $WhatIfPreference)
$WhatIfPreference = $false
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$deploy = Join-Path $PSScriptRoot 'deploy.ps1'

$apps = @{ 'sunsky-backend' = 'admin'; 'sunsky-website' = 'website'; 'sunsky-cache' = 'cache' }
$pkgName = (Get-Content -LiteralPath (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json).name
$app = $apps[$pkgName]
if (-not $app) { Write-Host "Unknown repository (package.json name '$pkgName')." -ForegroundColor Red; exit 2 }
if (-not $StateDir) { $StateDir = Join-Path $env:ProgramData ("sunsky-deploy\" + $app) }

Write-Host ''
Write-Host "==> SUNSKY $app rollback" -ForegroundColor Cyan
Write-Host "    repository: $repoRoot"
Write-Host "    state     : $StateDir"

$history = Join-Path $StateDir 'history.log'
if (Test-Path -LiteralPath $history) {
  Write-Host '    last deploy history entries:'
  Get-Content -LiteralPath $history -Tail 8 | ForEach-Object { Write-Host "      $_" }
}

if (-not $To) {
  $prevFile = Join-Path $StateDir 'previous-commit.txt'
  if (-not (Test-Path -LiteralPath $prevFile)) {
    Write-Host "No ${prevFile}: nothing recorded to roll back to. Pass -To <commit> (see the history above or 'git reflog')." -ForegroundColor Red
    exit 2
  }
  $To = (Get-Content -LiteralPath $prevFile -Raw).Trim()
}
if (-not $To) { Write-Host 'The rollback target is empty.' -ForegroundColor Red; exit 2 }

$previous = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try { $head = (& git -C $repoRoot rev-parse HEAD 2>$null | Select-Object -First 1) } finally { $ErrorActionPreference = $previous }
Write-Host "    now       : $head"
Write-Host "    back to   : $To"

$argsList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $deploy,
  '-Ref', $To, '-Mode', 'Reset', '-IsRollback', '-StateDir', $StateDir, '-NoAutoRollback')
if ($dry) { $argsList += '-DryRun' }
if ($Force) { $argsList += '-Force' }
$keep = @($KeepRunning | ForEach-Object { "$_" -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$also = @($AlsoStart | ForEach-Object { "$_" -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
if ($keep.Count) { $argsList += @('-KeepRunning', ($keep -join ',')) }
if ($also.Count) { $argsList += @('-AlsoStart', ($also -join ',')) }

$ErrorActionPreference = 'Continue'
try {
  & powershell.exe @argsList 2>&1 | ForEach-Object { Write-Host "$_" }
  $code = $LASTEXITCODE
} finally { $ErrorActionPreference = $previous }

if ($code -eq 0 -and -not $dry) {
  Write-Host ''
  Write-Host "==> Rolled back to $To." -ForegroundColor Cyan
  switch ($app) {
    'admin' { Write-Host '    The database was not changed. If the rolled-back release ran migrations, check the application against the newer schema (docs\handover\14-release-and-rollback.md, "Database compatibility").' }
    'cache' { Write-Host '    If the rolled-back release changed what the ingest writes (collections, combo or contract documents), run a re-ingest now (docs\handover\14-release-and-rollback.md, "Cache re-ingest after a rollback").' }
    'website' { Write-Host '    Browsers keep the old hashed bundles cached; the new index.html points at the rebuilt ones, so nothing else is needed.' }
  }
}
exit $code
