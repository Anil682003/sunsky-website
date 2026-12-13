#Requires -Version 5.1
<#
.SYNOPSIS
  Deploys one SUNSKY app (admin, website or cache) on the production server to an exact git ref.

.DESCRIPTION
  The same file lives in all three repositories (scripts\deploy\deploy.ps1). It finds out which
  app it is running for from the repository's package.json name and uses that app's settings
  (pm2 process, port, branch, build steps, health checks). See
  docs\handover\14-release-and-rollback.md in the sunsky-admin repository for the full release
  and rollback procedure.

  What it does, in order:
    1. Preflight (read-only): git, node and pm2 present; no merge or rebase in progress; no
       tracked file modified (except the app's known server-managed files); fetches the remote;
       resolves -Ref to a commit and refuses an unknown ref or a branch name; refuses a commit
       that is not on the remote release branch (unless -AllowUnmerged); for the admin, refuses a
       release that adds database migrations unless -Migrate (with -BackupConfirmed) or
       -SkipMigrations is given; for the cache, refuses while an ingest is running.
    2. Prints the plan: what ships, which pm2 processes are stopped and started. With -WhatIf
       or -DryRun it stops here and changes nothing.
    3. Records the current commit in <StateDir>\previous-commit.txt (rollback.ps1 reads it).
    4. Switches the code: -Mode Merge (default, the documented process: merges the ref into the
       server branch and keeps server-local commits), Checkout (detached HEAD at exactly the
       ref) or Reset (used by rollback.ps1: git reset --keep).
    5. Admin and website: npm ci and the build, while the old process keeps serving.
    6. Stops the pm2 process (and the other online pm2 processes that run from this repository,
       because Windows locks files in node_modules), checks the port is free (only a node.exe
       holder is ever stopped), runs npm ci where the running process needs it.
    7. Admin only, only with -Migrate: sequelize-cli db:migrate (from backend\).
    8. Starts the processes again, checks the port owner is the pm2 process, runs the smoke
       tests (HTTP 200 plus an expected text), pm2 save.
    9. On a failure after the code switch it runs rollback.ps1 automatically (unless
       -NoAutoRollback) and exits non-zero.

  Exit codes: 0 deployed (or dry run done), 1 failed, 2 refused by a preflight check.

  Run it on the server in Windows PowerShell 5.1, from any folder:
    powershell -NoProfile -ExecutionPolicy Bypass -File C:\projects\sunsky-admin\scripts\deploy\deploy.ps1 -Ref admin-v2026.12.14-1 -WhatIf

.PARAMETER Ref
  The exact release to deploy: a tag (admin-v2026.12.14-1) or a commit SHA (7 to 40 hex
  characters). Branch names are refused unless -Force.
.PARAMETER Mode
  Merge (default), Checkout or Reset. Reset is reserved for rollback.ps1 unless -Force.
.PARAMETER Migrate
  Admin only. Runs sequelize-cli db:migrate after npm ci. Requires -BackupConfirmed.
.PARAMETER BackupConfirmed
  Confirms that a database backup was taken (and checked) just before this deploy.
.PARAMETER SkipMigrations
  Admin only. Deploy a release that adds migrations without running them (expand/contract:
  only when the new code works without them).
.PARAMETER DryRun
  Same as -WhatIf: run every read-only check, print the plan, change nothing.
.PARAMETER NoFetch
  Do not run git fetch (the ref must already be known locally).
.PARAMETER AllowUnmerged
  Allow a commit that is not contained in <Remote>/<Branch>.
.PARAMETER Force
  Override: redeploy a ref that is already deployed, accept a branch name, start the cache while
  an ingest runs, accept a node version below the one in .nvmrc. Never overrides a dirty tree.
.PARAMETER NoAutoRollback
  On failure, do not run rollback.ps1; leave the server as it is and print what to do.
.PARAMETER IsRollback
  Set by rollback.ps1. Skips the merged check and the migration requirement.
.PARAMETER Branch
  The release branch on the remote. Default: main (admin, cache), master (website).
.PARAMETER Remote
  Default origin.
.PARAMETER StateDir
  Where the previous commit, the history and the logs are kept.
  Default: %ProgramData%\sunsky-deploy\<app>.
.PARAMETER KeepRunning
  pm2 process names from this repository that must NOT be stopped (the main process is always
  stopped).
.PARAMETER StartTimeoutSec
  How long to wait for the process to listen and the smoke tests to pass. Default per app.
.PARAMETER BuildCacheFrontend
  Cache only. Also run npm run build (the cache UI). The built files are committed in
  apps\external-ingestor\public, so this is normally not needed.
.PARAMETER NoPm2Save
  Do not run pm2 save after a successful start.
.PARAMETER AlsoStart
  pm2 process names to start at the end even though they are not online now (rollback.ps1 passes
  the processes a failed deploy stopped).
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [Parameter(Mandatory = $true)][string]$Ref,
  [ValidateSet('Merge', 'Checkout', 'Reset')][string]$Mode = 'Merge',
  [switch]$Migrate,
  [switch]$BackupConfirmed,
  [switch]$SkipMigrations,
  [switch]$DryRun,
  [switch]$NoFetch,
  [switch]$AllowUnmerged,
  [switch]$Force,
  [switch]$NoAutoRollback,
  [switch]$IsRollback,
  [string]$Branch,
  [string]$Remote = 'origin',
  [string]$StateDir,
  [string[]]$KeepRunning = @(),
  [int]$StartTimeoutSec = 0,
  [switch]$BuildCacheFrontend,
  [switch]$NoPm2Save,
  [string[]]$AlsoStart = @()
)

$ErrorActionPreference = 'Stop'
# powershell.exe -File passes "a,b" as one string: split lists here.
$KeepRunning = @($KeepRunning | ForEach-Object { "$_" -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$AlsoStart = @($AlsoStart | ForEach-Object { "$_" -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
# The script handles a dry run itself; cmdlets must not each skip their work on their own.
$script:Dry = [bool]($DryRun -or $WhatIfPreference)
$WhatIfPreference = $false
$script:ExitCode = 1
$script:RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path

# ---------------------------------------------------------------- output helpers

function Write-Step([string]$Message) { Write-Host ''; Write-Host "==> $Message" -ForegroundColor Cyan }
function Write-Info([string]$Message) { Write-Host "    $Message" }
function Write-Note([string]$Message) { Write-Host "    WARNING: $Message" -ForegroundColor Yellow }
function Stop-Refused([string]$Message) { $script:ExitCode = 2; throw "REFUSED: $Message" }

# ---------------------------------------------------------------- app profiles

function Get-AppProfile([string]$PackageName) {
  switch ($PackageName) {
    'sunsky-backend' {
      return @{
        App = 'admin'; Pm2Name = 'server'; Port = 5000; Branch = 'main'; StartTimeoutSec = 120
        EcosystemFile = 'backend\ecosystem.server.config.cjs'
        BeforeStop = @(
          @{ Dir = 'frontend'; Args = @('ci', '--no-audit', '--no-fund'); What = 'install the admin frontend dependencies' },
          @{ Dir = 'frontend'; Args = @('run', 'build'); What = 'build the admin frontend (frontend\build)' }
        )
        AfterStop = @(
          @{ Dir = '.'; Args = @('ci', '--no-audit', '--no-fund'); What = 'install the backend dependencies' }
        )
        Health = @(
          @{ Path = '/'; Expect = '"status":"ok"' },
          @{ Path = '/login'; Expect = 'static/js/main.' }
        )
        PublicUrl = 'https://admin.holidaybooking.be/'
        AllowedDirty = @()
        Migrations = $true; MigrationsDir = 'backend/migrations'
      }
    }
    'sunsky-website' {
      return @{
        App = 'website'; Pm2Name = 'sunsky-website'; Port = 8080; Branch = 'master'; StartTimeoutSec = 60
        EcosystemFile = ''
        BeforeStop = @(
          @{ Dir = '.'; Args = @('ci', '--no-audit', '--no-fund'); What = 'install the website dependencies' },
          @{ Dir = '.'; Args = @('run', 'build'); What = 'build the website (dist)' }
        )
        AfterStop = @()
        Health = @( @{ Path = '/'; Expect = '/assets/index-' } )
        PublicUrl = 'https://holidaybooking.be/'
        # Server-managed configuration that is tracked in git and modified on the server (the
        # live Stripe publishable key). A release that changes one of these files is refused.
        AllowedDirty = @('.env', '.env.production', 'src/utils/ip.js')
        Migrations = $false; MigrationsDir = ''
      }
    }
    'sunsky-cache' {
      return @{
        App = 'cache'; Pm2Name = 'sunsky-cache'; Port = 3001; Branch = 'main'; StartTimeoutSec = 300
        EcosystemFile = 'ecosystem.config.cjs'
        BeforeStop = @()
        AfterStop = @(
          @{ Dir = '.'; Args = @('ci', '--no-audit', '--no-fund'); What = 'install the cache dependencies (all workspaces)' }
        )
        Health = @( @{ Path = '/health'; Expect = '"status":"ok"' } )
        PublicUrl = 'https://cache.holidaybooking.be/health'
        AllowedDirty = @()
        Migrations = $false; MigrationsDir = ''
        SchedulerLock = 'apps\external-ingestor\.scheduler.lock'
        IngestPattern = 'fetch-and-ingest|update-ingest|hb-test-cycle'
      }
    }
    default { throw "Unknown repository (package.json name '$PackageName'). Run the copy of this script inside the repository you deploy." }
  }
}

# ---------------------------------------------------------------- process helpers

function Invoke-Native {
  param(
    [Parameter(Mandatory = $true)][string]$File,
    [string[]]$Arguments = @(),
    [string]$WorkDir = $script:RepoRoot,
    [switch]$Capture,
    [switch]$ReadOnly,
    [switch]$Quiet
  )
  $shown = ($File + ' ' + ($Arguments -join ' ')).Trim()
  if ($script:Dry -and -not $ReadOnly) {
    Write-Info "[dry-run] would run in ${WorkDir}: $shown"
    return [pscustomobject]@{ Code = 0; Output = @(); Errors = @() }
  }
  if (-not $Quiet) { Write-Info "> $shown   (in $WorkDir)" }
  $out = New-Object System.Collections.Generic.List[string]
  $err = New-Object System.Collections.Generic.List[string]
  $code = 0
  # Windows PowerShell 5.1 turns a native program's stderr into error records; with
  # ErrorActionPreference Stop that would abort on git's progress messages.
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  Push-Location -LiteralPath $WorkDir
  try {
    & $File @Arguments 2>&1 | ForEach-Object {
      $isErr = $_ -is [System.Management.Automation.ErrorRecord]
      $text = "$_"
      if ($Capture) {
        if ($isErr) { $err.Add($text) } else { $out.Add($text) }
      } else {
        Write-Host "      $text"
      }
    }
    $code = $LASTEXITCODE
  } finally {
    Pop-Location
    $ErrorActionPreference = $previous
  }
  if ($null -eq $code) { $code = 0 }
  return [pscustomobject]@{ Code = [int]$code; Output = $out.ToArray(); Errors = $err.ToArray() }
}

function Invoke-Git {
  param([string[]]$GitArgs, [switch]$ReadOnly, [switch]$Stream)
  $all = @('-C', $script:RepoRoot) + $GitArgs
  if ($Stream) { return Invoke-Native -File 'git' -Arguments $all -ReadOnly:$ReadOnly }
  return Invoke-Native -File 'git' -Arguments $all -Capture -ReadOnly:$ReadOnly -Quiet
}

function Get-GitValue([string[]]$GitArgs) {
  $r = Invoke-Git -GitArgs $GitArgs -ReadOnly
  if ($r.Code -ne 0 -or -not $r.Output.Count) { return $null }
  return ([string]$r.Output[0]).Trim()
}

function Test-GitAncestor([string]$Ancestor, [string]$Descendant) {
  $r = Invoke-Git -GitArgs @('merge-base', '--is-ancestor', $Ancestor, $Descendant) -ReadOnly
  return ($r.Code -eq 0)
}

function Get-DirtyTracked {
  $r = Invoke-Git -GitArgs @('status', '--porcelain', '--untracked-files=no') -ReadOnly
  if ($r.Code -ne 0) { throw "git status failed: $($r.Errors -join ' ')" }
  $paths = @()
  foreach ($line in $r.Output) {
    if ($line.Length -lt 4) { continue }
    $p = $line.Substring(3).Trim('"')
    if ($p -match ' -> ') { $p = ($p -split ' -> ')[-1] }
    $paths += $p.Replace('\', '/')
  }
  return , $paths
}

function Get-Pm2Apps {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $raw = @(& pm2 jlist 2>$null) } finally { $ErrorActionPreference = $previous }
  if (-not $raw.Count) { throw 'pm2 jlist returned nothing (is pm2 installed and the daemon running?)' }
  # Parsed with Node: Windows PowerShell 5.1 ConvertFrom-Json refuses pm2's env (keys that differ
  # only in case). Only names, pids, status and paths leave Node; the env (secrets) never does.
  $js = "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{let l=null;for(const x of s.split(/\r?\n/).reverse()){const t=x.trim();if(!t.startsWith('['))continue;try{const v=JSON.parse(t);if(Array.isArray(v)){l=v;break}}catch(e){}}if(!l){process.exit(2)}console.log(JSON.stringify(l.map(p=>{const e=p.pm2_env||{};const v=e.env||{};return {name:p.name,pid:p.pid||0,status:e.status||'',cwd:e.pm_cwd||'',exec:e.pm_exec_path||'',serve:v.PM2_SERVE_PATH||e.PM2_SERVE_PATH||''}})))})"
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $out = ($raw | & node -e $js) 2>$null } finally { $ErrorActionPreference = $previous }
  if ($LASTEXITCODE -ne 0 -or -not $out) { throw 'pm2 jlist could not be parsed' }
  return @(($out | Out-String) | ConvertFrom-Json | ForEach-Object { $_ })
}

function Get-NormalPath([string]$Path) {
  if ([string]::IsNullOrWhiteSpace($Path)) { return '' }
  try { return ([IO.Path]::GetFullPath($Path)).TrimEnd('\').ToLowerInvariant() } catch { return '' }
}

function Test-UnderRepo([string]$Path) {
  $p = Get-NormalPath $Path
  $root = Get-NormalPath $script:RepoRoot
  if (-not $p) { return $false }
  return ($p -eq $root -or $p.StartsWith($root + '\'))
}

function Get-PortHolder([int]$Port) {
  $c = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
      ForEach-Object { [int]$_.OwningProcess } | Select-Object -Unique)
  if ($c.Count) { return $c[0] }
  return 0
}

function Get-Pm2Pid([string]$Name) {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $v = @(& pm2 pid $Name 2>$null) } finally { $ErrorActionPreference = $previous }
  foreach ($line in $v) { $t = "$line".Trim(); if ($t -match '^\d+$') { return [int]$t } }
  return 0
}

function Clear-Port([int]$Port, [int]$WaitSec = 15) {
  $deadline = (Get-Date).AddSeconds($WaitSec)
  while ((Get-PortHolder $Port) -ne 0 -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 1 }
  $holder = Get-PortHolder $Port
  if ($holder -eq 0) { Write-Info "port $Port is free"; return }
  $proc = Get-Process -Id $holder -ErrorAction SilentlyContinue
  $pname = ''
  if ($proc) { $pname = $proc.ProcessName }
  if ($pname -ne 'node') {
    throw "port $Port is held by '$pname' (pid $holder), not by node. Not stopping it: check what it is (Jenkins once took 8080)."
  }
  Write-Note "port $Port is still held by node pid $holder after pm2 stop (an orphan); stopping it"
  Stop-Process -Id $holder -Force -Confirm:$false
  Start-Sleep -Seconds 3
  if ((Get-PortHolder $Port) -ne 0) { throw "port $Port is still in use after stopping pid $holder" }
}

function Wait-Listening([string]$Name, [int]$Port, [int]$TimeoutSec) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  do {
    $pmPid = Get-Pm2Pid $Name
    $holder = Get-PortHolder $Port
    if ($pmPid -gt 0 -and $holder -eq $pmPid) { Write-Info "$Name (pid $pmPid) listens on port $Port"; return $true }
    Start-Sleep -Seconds 3
  } while ((Get-Date) -lt $deadline)
  Write-Note "$Name did not take port $Port within $TimeoutSec s (pm2 pid $pmPid, port owner $holder)"
  return $false
}

function Test-Http([string]$Url, [string]$Expect, [int]$TimeoutSec) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  $last = ''
  do {
    try {
      $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 20
      if ($r.StatusCode -eq 200 -and ([string]$r.Content).Contains($Expect)) {
        Write-Info "OK  $Url  (200, contains '$Expect')"
        return $true
      }
      $last = "HTTP $($r.StatusCode), expected text not found"
    } catch {
      $last = $_.Exception.Message
    }
    Start-Sleep -Seconds 5
  } while ((Get-Date) -lt $deadline)
  Write-Note "FAIL $Url : $last"
  return $false
}

function Add-History([string]$Line) {
  if ($script:Dry) { return }
  $stamp = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss zzz')
  Add-Content -LiteralPath (Join-Path $script:State 'history.log') -Value "$stamp`t$env:USERNAME`t$Line" -Encoding UTF8
}

# ---------------------------------------------------------------- main

$pkgName = (Get-Content -LiteralPath (Join-Path $script:RepoRoot 'package.json') -Raw | ConvertFrom-Json).name
$P = Get-AppProfile $pkgName
if (-not $Branch) { $Branch = $P.Branch }
if ($StartTimeoutSec -le 0) { $StartTimeoutSec = $P.StartTimeoutSec }
if (-not $StateDir) { $StateDir = Join-Path $env:ProgramData ("sunsky-deploy\" + $P.App) }
$script:State = $StateDir
$stamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
$lockFile = Join-Path $StateDir 'deploy.lock'
$lockTaken = $false
$transcript = $false
$codeSwitched = $false
$stopped = @()
$prevSha = $null
$stage = 'preflight'

try {
  if (-not $script:Dry) {
    New-Item -ItemType Directory -Force -Path (Join-Path $StateDir 'logs') | Out-Null
    if (Test-Path -LiteralPath $lockFile) {
      $other = (Get-Content -LiteralPath $lockFile -Raw).Trim()
      if ($other -match '^\d+$' -and (Get-Process -Id ([int]$other) -ErrorAction SilentlyContinue)) {
        Stop-Refused "another deploy or rollback of $($P.App) is running (pid $other, $lockFile)"
      }
      Write-Note "removing a stale lock ($lockFile, pid $other is gone)"
    }
    Set-Content -LiteralPath $lockFile -Value $PID -Encoding ASCII
    $lockTaken = $true
    $kind = 'deploy'
    if ($IsRollback) { $kind = 'rollback' }
    Start-Transcript -LiteralPath (Join-Path $StateDir "logs\$stamp-$kind.log") -Append | Out-Null
    $transcript = $true
  }

  $title = "SUNSKY $($P.App) deploy of '$Ref' ($Mode)"
  if ($IsRollback) { $title = "SUNSKY $($P.App) ROLLBACK to '$Ref'" }
  if ($script:Dry) { $title += '  [DRY RUN: nothing will be changed]' }
  Write-Step $title
  Write-Info "repository : $script:RepoRoot"
  Write-Info "state      : $StateDir"
  Write-Info "pm2 process: $($P.Pm2Name), port $($P.Port), branch $Remote/$Branch"

  # ---- tools
  Write-Step 'Preflight'
  foreach ($tool in @('git', 'node', 'npm', 'pm2')) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { Stop-Refused "'$tool' is not on PATH" }
  }
  $top = Get-GitValue @('rev-parse', '--show-toplevel')
  if (-not $top -or (Get-NormalPath $top) -ne (Get-NormalPath $script:RepoRoot)) {
    Stop-Refused "$script:RepoRoot is not the top of a git checkout (git says '$top')"
  }
  $nodeVersion = (& node --version).Trim()
  $nodeMajor = [int]($nodeVersion.TrimStart('v').Split('.')[0])
  $nvmrc = Join-Path $script:RepoRoot '.nvmrc'
  $wantMajor = 0
  if (Test-Path -LiteralPath $nvmrc) { $wantMajor = [int](((Get-Content -LiteralPath $nvmrc -Raw).Trim().TrimStart('v')).Split('.')[0]) }
  Write-Info "node $nodeVersion (.nvmrc wants $wantMajor)"
  if ($nodeMajor -lt 20) { Stop-Refused "node $nodeVersion is too old (engines: >=20)" }
  if ($wantMajor -gt 0 -and $nodeMajor -ne $wantMajor) {
    if ($nodeMajor -lt $wantMajor -and -not $Force) { Stop-Refused "node $nodeVersion is older than .nvmrc ($wantMajor); -Force to accept" }
    Write-Note "node major $nodeMajor differs from .nvmrc ($wantMajor)"
  }

  # ---- git state
  foreach ($marker in @('MERGE_HEAD', 'REBASE_HEAD', 'CHERRY_PICK_HEAD', 'rebase-merge', 'rebase-apply')) {
    $mp = Get-GitValue @('rev-parse', '--git-path', $marker)
    if ($mp) {
      if (-not [IO.Path]::IsPathRooted($mp)) { $mp = Join-Path $script:RepoRoot $mp }
      if (Test-Path -LiteralPath $mp) { Stop-Refused "git has an unfinished operation ($marker). Finish or abort it first (git merge --abort / git rebase --abort)." }
    }
  }
  $dirty = Get-DirtyTracked
  $allowed = @($P.AllowedDirty)
  $badDirty = @($dirty | Where-Object { $allowed -notcontains $_ })
  $okDirty = @($dirty | Where-Object { $allowed -contains $_ })
  if ($badDirty.Count) {
    Stop-Refused ("tracked files are modified: " + ($badDirty -join ', ') + ". Commit, stash or restore them first (git status).")
  }
  if ($okDirty.Count) { Write-Info ("server-managed files modified locally (expected): " + ($okDirty -join ', ')) }
  $untracked = @((Invoke-Git -GitArgs @('status', '--porcelain', '--untracked-files=normal') -ReadOnly).Output | Where-Object { $_.StartsWith('??') })
  if ($untracked.Count) { Write-Info "$($untracked.Count) untracked path(s) present (left alone)" }

  $prevSha = Get-GitValue @('rev-parse', 'HEAD')
  $curBranch = Get-GitValue @('symbolic-ref', '--short', '-q', 'HEAD')
  if (-not $curBranch) { $curBranch = '(detached HEAD)' }
  Write-Info "current    : $prevSha on $curBranch"

  # ---- fetch and resolve
  if ($NoFetch) {
    Write-Info 'git fetch skipped (-NoFetch)'
  } else {
    # Fetching only updates remote-tracking refs and tags, so it also runs in a dry run. A tag
    # that moved on the remote makes this fail: release tags must never be moved.
    $f = Invoke-Native -File 'git' -Arguments @('-C', $script:RepoRoot, 'fetch', '--tags', $Remote) -ReadOnly
    if ($f.Code -ne 0) { Stop-Refused "git fetch $Remote failed (exit $($f.Code))" }
  }
  $sha = Get-GitValue @('rev-parse', '--verify', '--quiet', "$Ref^{commit}")
  if (-not $sha) { Stop-Refused "'$Ref' is not a known tag or commit (after fetch). Check the spelling, or push the tag." }
  $isTag = ((Invoke-Git -GitArgs @('show-ref', '--verify', '--quiet', "refs/tags/$Ref") -ReadOnly).Code -eq 0)
  $isSha = ($Ref -match '^[0-9a-fA-F]{7,40}$' -and $sha.StartsWith($Ref.ToLowerInvariant()))
  if (-not $isTag -and -not $isSha) {
    if (-not $Force) { Stop-Refused "'$Ref' is not a tag or a commit SHA (a branch moves; deploy an exact release). -Force to accept." }
    Write-Note "'$Ref' is neither a tag nor a SHA; deploying the commit it points at now: $sha"
  }
  $short = $sha.Substring(0, 10)
  Write-Info "target     : $Ref = $sha"
  if ($isTag) {
    $tagInfo = Get-GitValue @('for-each-ref', "refs/tags/$Ref", '--format=%(objecttype) %(taggername) %(taggerdate:iso8601) %(subject)')
    if ($tagInfo) { Write-Info "tag        : $tagInfo" }
  }

  if (-not $IsRollback) {
    $remoteRef = "$Remote/$Branch"
    if (-not (Get-GitValue @('rev-parse', '--verify', '--quiet', "$remoteRef^{commit}"))) { Stop-Refused "$remoteRef does not exist (wrong -Branch?)" }
    if (-not (Test-GitAncestor $sha $remoteRef)) {
      if (-not $AllowUnmerged) { Stop-Refused "$short is not on ${remoteRef}: only approved, merged commits are released (-AllowUnmerged to override)" }
      Write-Note "$short is not on $remoteRef (-AllowUnmerged)"
    }
    $local = @((Invoke-Git -GitArgs @('log', '--oneline', "$remoteRef..HEAD") -ReadOnly).Output)
    if ($local.Count) { Write-Note "the server checkout holds $($local.Count) commit(s) that are not on $remoteRef (server-local work); Merge mode keeps them" }
  }
  if ($Mode -eq 'Reset' -and -not $IsRollback -and -not $Force) { Stop-Refused '-Mode Reset is for rollback.ps1 (-Force to use it directly)' }

  if ($prevSha -eq $sha -or ($Mode -eq 'Merge' -and (Test-GitAncestor $sha 'HEAD'))) {
    if (-not $Force) { Stop-Refused "$Ref ($short) is already deployed here (contained in HEAD). -Force reinstalls, rebuilds and restarts anyway." }
    Write-Note 'already deployed: reinstalling, rebuilding and restarting (-Force)'
  }
  if ($Mode -eq 'Reset' -and $curBranch -ne '(detached HEAD)' -and -not (Test-GitAncestor $sha 'HEAD') -and -not $Force) {
    Stop-Refused "$short is not an ancestor of HEAD: resetting the branch to it would drop commits (-Force to do it anyway; they stay in the reflog)"
  }

  # ---- what changes
  $incoming = @((Invoke-Git -GitArgs @('log', '--oneline', '--no-merges', "HEAD..$sha") -ReadOnly).Output)
  $outgoing = @((Invoke-Git -GitArgs @('log', '--oneline', '--no-merges', "$sha..HEAD") -ReadOnly).Output)
  $changed = @((Invoke-Git -GitArgs @('diff', '--name-only', 'HEAD', $sha) -ReadOnly).Output | ForEach-Object { $_.Replace('\', '/') })
  Write-Step 'What changes'
  Write-Info "$($incoming.Count) commit(s) come in, $($changed.Count) file(s) change"
  $incoming | Select-Object -First 40 | ForEach-Object { Write-Info "  + $_" }
  if ($incoming.Count -gt 40) { Write-Info "  ... and $($incoming.Count - 40) more" }
  if ($Mode -ne 'Merge' -and $outgoing.Count) {
    Write-Info "$($outgoing.Count) commit(s) leave the working tree:"
    $outgoing | Select-Object -First 40 | ForEach-Object { Write-Info "  - $_" }
  }
  $touchedServerFiles = @($okDirty | Where-Object { $changed -contains $_ })
  if ($touchedServerFiles.Count) {
    Stop-Refused ("the release changes server-managed files that are modified on this server: " + ($touchedServerFiles -join ', ') + ". Reconcile them by hand first.")
  }

  # ---- app-specific guards
  if ($P.Migrations) {
    $added = @((Invoke-Git -GitArgs @('diff', '--name-only', '--diff-filter=A', 'HEAD', $sha, '--', $P.MigrationsDir) -ReadOnly).Output)
    $removed = @((Invoke-Git -GitArgs @('diff', '--name-only', '--diff-filter=D', 'HEAD', $sha, '--', $P.MigrationsDir) -ReadOnly).Output)
    if ($added.Count) {
      Write-Info "migrations in this release: $($added.Count)"
      $added | ForEach-Object { Write-Info "  $_" }
    }
    if ($removed.Count) {
      Write-Note "$($removed.Count) migration file(s) exist now but not in the target. The database keeps those changes: the target code must tolerate the newer schema (expand/contract). Undoing a migration is a separate, manual step (docs\handover\14-release-and-rollback.md)."
      $removed | ForEach-Object { Write-Info "  $_" }
    }
    if ($Migrate -and $IsRollback) { Stop-Refused 'a rollback never runs migrations' }
    if ($Migrate -and -not $BackupConfirmed) { Stop-Refused '-Migrate needs -BackupConfirmed: take and check a database backup first' }
    if ($added.Count -and -not $Migrate -and -not $SkipMigrations -and -not $IsRollback) {
      Stop-Refused 'this release adds migrations: pass -Migrate -BackupConfirmed, or -SkipMigrations if the code is known to work without them'
    }
  } elseif ($Migrate) {
    Stop-Refused "-Migrate applies to the admin only ($($P.App) has no SQL migrations)"
  }

  if ($P.App -eq 'cache') {
    $lock = Join-Path $script:RepoRoot $P.SchedulerLock
    $ingest = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -match $P.IngestPattern })
    if ((Test-Path -LiteralPath $lock) -or $ingest.Count) {
      $why = "scheduler lock present: $(Test-Path -LiteralPath $lock); ingest processes: $($ingest.Count)"
      if (-not $Force) { Stop-Refused "an ingest looks active ($why). Wait until 'npm run scheduler:status' shows it idle, or -Force." }
      Write-Note "an ingest looks active ($why); continuing (-Force)"
    }
    $schedulerFiles = @($changed | Where-Object { $_ -like 'apps/external-ingestor/src/ingestion/*' -or $_ -like 'packages/*' })
    if ($schedulerFiles.Count) { Write-Note "$($schedulerFiles.Count) ingestion/package file(s) change; sunsky-scheduler is restarted only if it runs from this checkout and is online" }
  }
  if ($P.App -eq 'admin') {
    $builds = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -match 'react-scripts' -and $_.CommandLine -match 'build' })
    if ($builds.Count) { Stop-Refused "a react-scripts build is already running (pid $($builds[0].ProcessId)): another deploy is in progress" }
  }

  # ---- pm2 processes
  $apps = @()
  try { $apps = Get-Pm2Apps } catch { Write-Note "$($_.Exception.Message); only $($P.Pm2Name) will be stopped and started" }
  $main = $apps | Where-Object { $_.name -eq $P.Pm2Name } | Select-Object -First 1
  if ($apps.Count -and -not $main) {
    if ($P.EcosystemFile -and (Test-Path -LiteralPath (Join-Path $script:RepoRoot $P.EcosystemFile))) {
      Write-Note "pm2 has no process named '$($P.Pm2Name)'; it will be started from $($P.EcosystemFile)"
    } elseif (-not $Force) {
      Stop-Refused "pm2 has no process named '$($P.Pm2Name)' and this repository has no ecosystem file to create it. Create the pm2 process first (see the README), or -Force."
    } else {
      Write-Note "pm2 has no process named '$($P.Pm2Name)'; pm2 start will fail unless it is created (-Force)"
    }
  }
  $siblings = @($apps | Where-Object {
      $_.name -ne $P.Pm2Name -and $_.status -eq 'online' -and
      ((Test-UnderRepo $_.cwd) -or (Test-UnderRepo $_.exec) -or (Test-UnderRepo $_.serve)) -and
      ($KeepRunning -notcontains $_.name)
    } | ForEach-Object { $_.name })
  $kept = @($apps | Where-Object { $_.status -eq 'online' -and $KeepRunning -contains $_.name } | ForEach-Object { $_.name })

  Write-Step 'Plan'
  Write-Info "1. record $prevSha in $StateDir\previous-commit.txt"
  switch ($Mode) {
    'Merge' { Write-Info "2. git merge --no-edit $short into $curBranch" }
    'Checkout' { Write-Info "2. git checkout --detach $short" }
    'Reset' { Write-Info "2. git reset --keep $short" }
  }
  $n = 3
  foreach ($s in $P.BeforeStop) { Write-Info ("{0}. {1}: npm {2} (in {3}, the old process keeps serving)" -f $n, $s.What, ($s.Args -join ' '), $s.Dir); $n++ }
  Write-Info ("{0}. pm2 stop {1}{2}; make sure port {3} is free" -f $n, $P.Pm2Name, ($(if ($siblings.Count) { ', ' + ($siblings -join ', ') } else { '' })), $P.Port); $n++
  if ($kept.Count) { Write-Info ("   left running (-KeepRunning): " + ($kept -join ', ')) }
  $afterStop = @($P.AfterStop)
  if ($P.App -eq 'cache' -and $BuildCacheFrontend) { $afterStop += @{ Dir = '.'; Args = @('run', 'build'); What = 'build the cache UI (apps\external-ingestor\public)' } }
  foreach ($s in $afterStop) { Write-Info ("{0}. {1}: npm {2} (in {3})" -f $n, $s.What, ($s.Args -join ' '), $s.Dir); $n++ }
  if ($P.Migrations) {
    if ($Migrate) { Write-Info "$n. npx sequelize-cli db:migrate (in backend)" } else { Write-Info "$n. migrations: status only (read-only), none applied" }
    $n++
  }
  Write-Info ("{0}. pm2 start {1}{2}; check the port owner; smoke tests" -f $n, $P.Pm2Name, ($(if ($siblings.Count) { ', ' + ($siblings -join ', ') } else { '' }))); $n++
  if ($AlsoStart.Count) { Write-Info ("   also started (stopped by the failed deploy): " + ($AlsoStart -join ', ')) }
  if (-not $NoPm2Save) { Write-Info "$n. pm2 save" }
  if (-not $NoAutoRollback -and -not $IsRollback) { Write-Info 'on failure after step 2: rollback.ps1 runs automatically' }

  if ($script:Dry) {
    Write-Step 'Dry run finished: nothing was changed.'
    $script:ExitCode = 0
  } else {

  # ---- execute
  $stage = 'record'
  Set-Content -LiteralPath (Join-Path $StateDir 'previous-commit.txt') -Value $prevSha -Encoding ASCII
  Add-History ("START`t{0}`tfrom {1}`tto {2} ({3})`tmode {4}" -f $(if ($IsRollback) { 'rollback' } else { 'deploy' }), $prevSha, $sha, $Ref, $Mode)

  $stage = 'code switch'
  Write-Step "Switching the code to $short"
  switch ($Mode) {
    'Merge' {
      $m = Invoke-Git -GitArgs @('merge', '--no-edit', '-m', "Deploy $Ref ($short)", $sha) -Stream
      if ($m.Code -ne 0) {
        Invoke-Git -GitArgs @('merge', '--abort') -Stream | Out-Null
        throw "git merge failed (exit $($m.Code)); merge aborted, the code is unchanged"
      }
    }
    'Checkout' {
      $m = Invoke-Git -GitArgs @('checkout', '--detach', $sha) -Stream
      if ($m.Code -ne 0) { throw "git checkout failed (exit $($m.Code))" }
    }
    'Reset' {
      $m = Invoke-Git -GitArgs @('reset', '--keep', $sha) -Stream
      if ($m.Code -ne 0) { throw "git reset --keep failed (exit $($m.Code)); the code is unchanged" }
    }
  }
  $newSha = Get-GitValue @('rev-parse', 'HEAD')
  if ($newSha -ne $prevSha) { $codeSwitched = $true }
  if (-not (Test-GitAncestor $sha 'HEAD')) { throw "after the switch HEAD ($newSha) does not contain $sha" }
  $leftDirty = @((Get-DirtyTracked) | Where-Object { $allowed -notcontains $_ })
  if ($leftDirty.Count) { throw ("after the switch tracked files are modified: " + ($leftDirty -join ', ')) }
  Write-Info "HEAD is now $newSha"

  if ($P.App -eq 'admin') {
    $env:HUSKY = '0'   # the root prepare script (husky install) is not needed on a server
    $env:CI = 'false'  # Create React App treats lint warnings as errors when CI=true
  }

  $stage = 'install and build (old process still serving)'
  foreach ($s in $P.BeforeStop) {
    Write-Step $s.What
    $r = Invoke-Native -File 'npm' -Arguments $s.Args -WorkDir (Join-Path $script:RepoRoot $s.Dir)
    if ($r.Code -ne 0) { throw "npm $($s.Args -join ' ') failed in $($s.Dir) (exit $($r.Code))" }
  }

  $stage = 'stop'
  Write-Step 'Stopping pm2 processes'
  foreach ($name in $siblings) {
    Invoke-Native -File 'pm2' -Arguments @('stop', $name) | Out-Null
    $stopped += $name
  }
  if ($main -or -not $apps.Count) {
    $r = Invoke-Native -File 'pm2' -Arguments @('stop', $P.Pm2Name)
    if ($r.Code -ne 0) { throw "pm2 stop $($P.Pm2Name) failed" }
  }
  $stopped = @($P.Pm2Name) + $stopped
  Start-Sleep -Seconds 5
  Clear-Port -Port $P.Port

  $stage = 'install (stopped)'
  foreach ($s in $afterStop) {
    Write-Step $s.What
    $r = Invoke-Native -File 'npm' -Arguments $s.Args -WorkDir (Join-Path $script:RepoRoot $s.Dir)
    if ($r.Code -ne 0) { throw "npm $($s.Args -join ' ') failed in $($s.Dir) (exit $($r.Code))" }
  }
  if ($P.App -eq 'cache' -and $BuildCacheFrontend) {
    $after = Get-DirtyTracked
    if ($after.Count) { Write-Note ("the cache UI build changed committed files: " + ($after -join ', ') + ". Commit the build output in the release instead.") }
  }

  if ($P.Migrations) {
    $stage = 'migrations'
    $backend = Join-Path $script:RepoRoot 'backend'
    Write-Step 'Database migrations'
    $st = Invoke-Native -File 'npx' -Arguments @('sequelize-cli', 'db:migrate:status') -WorkDir $backend -Capture
    $pending = @($st.Output | Where-Object { $_ -match '^\s*down\s' })
    if ($st.Code -ne 0) { Write-Note "db:migrate:status failed (exit $($st.Code)): $($st.Errors -join ' ')" }
    Write-Info "pending migrations: $($pending.Count)"
    $pending | ForEach-Object { Write-Info "  $_" }
    if ($Migrate) {
      $r = Invoke-Native -File 'npx' -Arguments @('sequelize-cli', 'db:migrate') -WorkDir $backend
      if ($r.Code -ne 0) { throw "db:migrate failed (exit $($r.Code)). The database may be partly migrated: check db:migrate:status before anything else." }
      Add-History "MIGRATED`t$($pending.Count) migration(s)"
    } elseif ($pending.Count) {
      Write-Note "$($pending.Count) migration(s) are pending and were NOT applied (no -Migrate)"
    }
  }

  $stage = 'start'
  Write-Step "Starting $($P.Pm2Name)"
  Clear-Port -Port $P.Port -WaitSec 2
  $r = Invoke-Native -File 'pm2' -Arguments @('start', $P.Pm2Name)
  if ($r.Code -ne 0 -and $P.EcosystemFile -and (Test-Path -LiteralPath (Join-Path $script:RepoRoot $P.EcosystemFile))) {
    Write-Note "pm2 start $($P.Pm2Name) failed; starting it from $($P.EcosystemFile)"
    $eco = Join-Path $script:RepoRoot $P.EcosystemFile
    $r = Invoke-Native -File 'pm2' -Arguments @('start', $eco, '--only', $P.Pm2Name) -WorkDir (Split-Path -Parent $eco)
  }
  if ($r.Code -ne 0) { throw "pm2 start $($P.Pm2Name) failed" }
  if (-not (Wait-Listening -Name $P.Pm2Name -Port $P.Port -TimeoutSec $StartTimeoutSec)) { throw "$($P.Pm2Name) is not listening on port $($P.Port)" }
  foreach ($name in @(@($stopped | Where-Object { $_ -ne $P.Pm2Name }) + @($AlsoStart | Where-Object { $_ -and $_ -ne $P.Pm2Name -and $stopped -notcontains $_ }))) {
    $r = Invoke-Native -File 'pm2' -Arguments @('start', $name)
    if ($r.Code -ne 0) { Write-Note "pm2 start $name failed: start it by hand" }
  }
  $stopped = @()

  $stage = 'smoke test'
  Write-Step 'Smoke tests'
  $ok = $true
  foreach ($h in $P.Health) {
    if (-not (Test-Http -Url ("http://127.0.0.1:{0}{1}" -f $P.Port, $h.Path) -Expect $h.Expect -TimeoutSec $StartTimeoutSec)) { $ok = $false }
  }
  if (-not $ok) { throw 'smoke test failed' }
  try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }
  if (-not (Test-Http -Url $P.PublicUrl -Expect $P.Health[0].Expect -TimeoutSec 20)) {
    Write-Note "the public address $($P.PublicUrl) did not answer as expected from this server (Caddy, DNS or hairpin routing): check it from outside"
  }
  $pm2Pid = Get-Pm2Pid $P.Pm2Name
  $holder = Get-PortHolder $P.Port
  if ($pm2Pid -ne $holder) { throw "port $($P.Port) is owned by pid $holder but pm2 $($P.Pm2Name) is pid $pm2Pid (an old process answers)" }

  if (-not $NoPm2Save) { Invoke-Native -File 'pm2' -Arguments @('save') | Out-Null }

  $stage = 'done'
  Set-Content -LiteralPath (Join-Path $StateDir 'current-commit.txt') -Value $newSha -Encoding ASCII
  Add-History ("OK`t{0}`tnow {1} ({2})" -f $(if ($IsRollback) { 'rollback' } else { 'deploy' }), $newSha, $Ref)
  Write-Step "Done: $($P.App) runs $Ref ($short). Previous commit $prevSha is recorded for rollback.ps1."
  $script:ExitCode = 0
  }
}
catch {
  $msg = $_.Exception.Message
  Write-Host ''
  Write-Host "FAILED during '$stage': $msg" -ForegroundColor Red
  if ($script:ExitCode -eq 0) { $script:ExitCode = 1 }
  if (-not $script:Dry -and $lockTaken) { Add-History ("FAILED`t{0}`tstage {1}`t{2}" -f $Ref, $stage, $msg) }

  if ($codeSwitched -and -not $IsRollback -and -not $NoAutoRollback -and -not $script:Dry) {
    Write-Host "Rolling back to $prevSha with rollback.ps1 ..." -ForegroundColor Yellow
    if ($lockTaken) { Remove-Item -LiteralPath $lockFile -Force -ErrorAction SilentlyContinue; $lockTaken = $false }
    $rb = Join-Path $PSScriptRoot 'rollback.ps1'
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
      $rbArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $rb, '-To', $prevSha, '-StateDir', $StateDir, '-Force')
      $restart = @($stopped | Where-Object { $_ -ne $P.Pm2Name })
      if ($restart.Count) { $rbArgs += @('-AlsoStart', ($restart -join ',')) }
      & powershell.exe @rbArgs 2>&1 | ForEach-Object { Write-Host "$_" }
      $rbCode = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previous }
    if ($rbCode -eq 0) { Write-Host "Rollback to $prevSha succeeded. The release $Ref is NOT live." -ForegroundColor Yellow }
    else { Write-Host "ROLLBACK FAILED (exit $rbCode). Follow docs\handover\14-release-and-rollback.md by hand." -ForegroundColor Red }
  } elseif ($stopped.Count) {
    Write-Host ("These pm2 processes are stopped: " + ($stopped -join ', ') + ". Start them (pm2 start <name>) once the cause is fixed, or run rollback.ps1.") -ForegroundColor Red
  } elseif ($codeSwitched) {
    Write-Host "The code on disk is $Ref but the processes may still run the previous code. Run rollback.ps1 (previous commit $prevSha)." -ForegroundColor Red
  }
}
finally {
  if ($transcript) { try { Stop-Transcript | Out-Null } catch { } }
  if ($lockTaken) { Remove-Item -LiteralPath $lockFile -Force -ErrorAction SilentlyContinue }
}
exit $script:ExitCode
