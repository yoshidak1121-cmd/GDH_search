[CmdletBinding()]
param([switch]$LibraryOnly,[switch]$Silent,[ValidatePattern('^\d+\.\d+\.\d+$')][string]$ExpectedVersion,[ValidateSet('production','development','personal')][string]$ExpectedEnvironment,[string]$BrowserPackageDir,[switch]$ManualPackage,[ValidatePattern('^[a-fA-F0-9]{64}$')][string]$ManualSha256)
$ErrorActionPreference = 'Stop'
function Read-GdhUpdateConfig([string]$Path) {
    if (!(Test-Path -LiteralPath $Path -PathType Leaf)) { throw 'Missing update config' }
    if ((Get-Item -LiteralPath $Path).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Invalid update config' }
    $raw = Get-Content -LiteralPath $Path -Raw -Encoding UTF8
    $clean = [regex]::Replace($raw, '"(?:\\.|[^"\\])*"|//[^\r\n]*', [System.Text.RegularExpressions.MatchEvaluator]{ param($m) if ($m.Value.StartsWith('//')) { return '' }; return $m.Value })
    $config = $clean | ConvertFrom-Json
    if (@($config.PSObject.Properties.Name).Count -notin @(2,3) -or !($config.role -is [int] -or $config.role -is [long]) -or $config.role -notin @(1,2,3) -or $config.environment -cnotin @('production','development','personal') -or ($config.role -eq 1 -and $config.environment -cne 'production') -or ($config.role -eq 2 -and $config.environment -ceq 'personal')) { throw 'Invalid update config' }
    if (@($config.PSObject.Properties.Name).Count -eq 3 -and (!($config.developmentMode -is [bool]) -or ($config.environment -ceq 'development' -and !$config.developmentMode) -or ($config.environment -ceq 'production' -and $config.developmentMode))) { throw 'Invalid development mode' }
    return $config
}
function Get-GdhUpdateChannel([string]$EnvironmentName) {
    switch -CaseSensitive ($EnvironmentName) {
        'production' { return @{ Name='production'; Endpoint='https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/gdh-release.json'; Prefix='https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/' } }
        'development' { return @{ Name='development'; Endpoint='https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/gdh-release.json'; Prefix='https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/' } }
        'personal' { return @{ Name='personal'; Endpoint='https://github.com/yoshidak1121-cmd/GDH_search/releases/latest/download/gdh-release-personal.json'; Prefix='https://github.com/yoshidak1121-cmd/GDH_search/releases/download/' } }
        default { throw 'Invalid update environment' }
    }
}
function Get-GdhReleasePlan($Release, $Channel = (Get-GdhUpdateChannel 'production')) {
    if ($Release.draft -ne $false -or $Release.prerelease -ne $false -or $Release.tag_name -notmatch '^v(\d+\.\d+\.\d+)$') { throw 'Invalid release' }
    $version = $Release.tag_name.Substring(1)
    $tag = $Release.tag_name
    $package = "GDH_Search_Setup_v$version.zip"
    
    $prefix = $Channel.Prefix
    if ($Channel.Name -eq 'personal') { $prefix += "$tag/" }
    $assets = @($Release.assets | Where-Object { $_.name -eq $package })
    if (@($Release.assets).Count -ne 1 -or $assets.Count -ne 1 -or $assets[0].browser_download_url -cne ($prefix + $package) -or $assets[0].sha256 -notmatch '^[a-fA-F0-9]{64}$') { throw 'Invalid release assets' }
    return @{ Version=$version; Package=$package; Url=$assets[0].browser_download_url; Sha256=$assets[0].sha256 }
}
function Test-GdhPackage([string]$PackagePath, [string]$ChecksumText, [string]$Name) {
    $entries = @($ChecksumText -split '\r?\n' | Where-Object { $_ -match ('^([a-fA-F0-9]{64})  ' + [regex]::Escape($Name) + '$') })
    if ($entries.Count -ne 1) { throw 'Missing or duplicate checksum' }
    $expected = $entries[0].Substring(0,64)
    if ((Get-FileHash -LiteralPath $PackagePath -Algorithm SHA256).Hash -ine $expected) { throw 'Checksum mismatch' }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::OpenRead($PackagePath)
    try {
        $total = 0L
        $seen = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
        foreach ($entry in $archive.Entries) {
            $nameInZip = $entry.FullName.Replace('\','/')
            if (!$nameInZip.StartsWith('GDH_Search_Setup/', [StringComparison]::Ordinal) -or $nameInZip.Contains(':') -or ($nameInZip -split '/' | Where-Object { $_ -eq '..' -or $_ -eq '.' })) { throw 'Unsafe ZIP entry' }
            $parts = $nameInZip.TrimEnd('/') -split '/'
            if (!$seen.Add($nameInZip.TrimEnd('/')) -or ($parts | Where-Object { $_ -eq '' -or $_ -match '[<>:"|?*\x00-\x1f]' -or $_ -match '[. ]$' -or $_ -match '^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)' })) { throw 'Unsafe ZIP entry' }
            $total += $entry.Length
            if ($total -gt 100MB) { throw 'Package too large' }
        }
    } finally { $archive.Dispose() }
}
if ($LibraryOnly) { return }
$work = $null
$updateLock = $null
$stage = 'FOLDER'
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Write-Host 'GDH Update...'
    $base = Join-Path $env:LOCALAPPDATA 'GDH_Search'
    if(!(Test-Path -LiteralPath $base)){New-Item -ItemType Directory -Path $base | Out-Null}
    if((Get-Item -LiteralPath $base).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Update folder must not be a link'}
    $stage = 'LOCK'
    $updateLock=[IO.File]::Open((Join-Path $base 'update.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
    if($ManualPackage){
        $stage='TRANSFER'
        if(!$ExpectedVersion -or !$ManualSha256 -or !$BrowserPackageDir){throw 'Invalid manual package request'}
        $dir=[IO.Path]::GetFullPath($BrowserPackageDir)
        $tempRoot=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
        if([IO.Path]::GetDirectoryName($dir) -ine $tempRoot -or [IO.Path]::GetFileName($dir) -notmatch '^GDH-BrowserUpdate-[a-f0-9]{32}$' -or ((Get-Item -LiteralPath $dir).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Invalid browser package directory'}
        $item=Get-Item -LiteralPath (Join-Path $dir 'package.zip')
        if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -gt 100MB){throw 'Invalid manual ZIP'}
        $plan=@{Version=$ExpectedVersion;Package="GDH_Search_Setup_v$ExpectedVersion.zip";Sha256=$ManualSha256}
    }else{
    $stage = 'CONFIG'
    $configPath = Join-Path $base 'Extension\gdh-config.jsonc'
    $config = Read-GdhUpdateConfig $configPath
    $stage = 'ENVIRONMENT'
    if ($ExpectedEnvironment -and $config.environment -cne $ExpectedEnvironment) { throw 'Update environment changed; check again' }
    $channel = Get-GdhUpdateChannel $config.environment
    if ($channel.Name -eq 'personal') {
        if ($BrowserPackageDir) { throw 'Unexpected browser package' }
        $stage = 'METADATA'
        $release = Invoke-RestMethod -Uri $channel.Endpoint -TimeoutSec 30 -Headers @{ Accept='application/json'; 'User-Agent'='GDH-Search-Updater' }
    } else {
        $stage = 'TRANSFER'
        if (!$BrowserPackageDir) { throw 'Open GDH in the logged-in browser and use the update button' }
        $dir = [IO.Path]::GetFullPath($BrowserPackageDir)
        $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
        if ([IO.Path]::GetDirectoryName($dir) -ine $tempRoot -or [IO.Path]::GetFileName($dir) -notmatch '^GDH-BrowserUpdate-[a-f0-9]{32}$' -or ((Get-Item -LiteralPath $dir).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Invalid browser package directory' }
        foreach ($name in @('release.json','package.zip')) {
            $item = Get-Item -LiteralPath (Join-Path $dir $name)
            if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Invalid browser package' }
        }
        $stage = 'METADATA'
        $release = Get-Content -LiteralPath (Join-Path $dir 'release.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    }
    if ($release -is [string]) { $release = $release | ConvertFrom-Json }
    $stage = 'METADATA'
    $plan = Get-GdhReleasePlan $release $channel
    }
    $stage = 'VERSION'
    if($ExpectedVersion -and $plan.Version -ne $ExpectedVersion){throw 'Release changed; check again'}
    $base = Join-Path $env:LOCALAPPDATA 'GDH_Search'
    $stage = 'INSTALLED_VERSION'
    $current = Join-Path $base 'Extension\manifest.json'
    if($ManualPackage -and !(Test-Path -LiteralPath $current -PathType Leaf)){throw 'Installed version unavailable'}
    if (Test-Path -LiteralPath $current) {
        $installed = Get-Content -LiteralPath $current -Raw -Encoding UTF8 | ConvertFrom-Json
        if ([version]$installed.version -ge [version]$plan.Version) { if($ManualPackage){throw 'Manual update must be newer'}; Write-Host "v$($installed.version): latest"; if(!$Silent){Read-Host 'Enter' | Out-Null}; exit 0 }
    }
    $stage = 'TEMP'
    $work = Join-Path ([IO.Path]::GetTempPath()) ('GDH-Update-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $work | Out-Null
    $packagePath = Join-Path $work $plan.Package
    $stage = 'DOWNLOAD'
    if (!$ManualPackage -and $channel.Name -eq 'personal') { Invoke-WebRequest -UseBasicParsing -TimeoutSec 90 -Uri $plan.Url -OutFile $packagePath }
    else { Copy-Item -LiteralPath (Join-Path $dir 'package.zip') -Destination $packagePath }
    $stage = 'VERIFY'
    Test-GdhPackage -PackagePath $packagePath -ChecksumText ($plan.Sha256 + '  ' + $plan.Package) -Name $plan.Package
    $expanded = Join-Path $work 'Expanded'
    $stage = 'EXTRACT'
    Expand-Archive -LiteralPath $packagePath -DestinationPath $expanded
    $setupRoot = Join-Path $expanded 'GDH_Search_Setup'
    $stage = 'PACKAGE_VERSION'
    $manifest = Get-Content -LiteralPath (Join-Path $setupRoot 'GDH_Search_Extension\manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($manifest.version -ne $plan.Version -or $manifest.name -ne 'GDH 機械情報 拡張検索') { throw 'Package version mismatch' }
    $stage = 'SETUP'
    if($Silent){& powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File (Join-Path $setupRoot 'Setup.ps1') -AutomatedUpdate}
    else {& powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File (Join-Path $setupRoot 'Setup.ps1')}
    if ($LASTEXITCODE -ne 0) { throw 'Setup failed' }
} catch {
    $code = 'NATIVE_'+$stage
    $message = $_.Exception.Message
    $exception = $_.Exception
    if ($stage -eq 'VERIFY') {
        if ($message -eq 'Checksum mismatch') { $code='NATIVE_SHA256_MISMATCH' }
        elseif ($message -eq 'Unsafe ZIP entry') { $code='NATIVE_ZIP_UNSAFE' }
        elseif ($message -eq 'Package too large') { $code='NATIVE_ZIP_TOO_LARGE' }
        elseif ($message -eq 'Missing or duplicate checksum') { $code='NATIVE_CHECKSUM_MISSING' }
        else { $code='NATIVE_ZIP_INVALID' }
    } elseif ($stage -in @('METADATA','DOWNLOAD')) {
        $web=$exception
        while($web -and !($web -is [Net.WebException])){$web=$web.InnerException}
        if($web){
            if($web.Response -and $web.Response.PSObject.Properties.Name -contains 'StatusCode'){$code='NATIVE_'+$stage+'_HTTP_'+[int]$web.Response.StatusCode}
            else{
                switch([string]$web.Status){
                    'NameResolutionFailure' {$code='NATIVE_'+$stage+'_DNS'}
                    'ProxyNameResolutionFailure' {$code='NATIVE_'+$stage+'_PROXY'}
                    'TrustFailure' {$code='NATIVE_'+$stage+'_TLS'}
                    'SecureChannelFailure' {$code='NATIVE_'+$stage+'_TLS'}
                    'Timeout' {$code='NATIVE_'+$stage+'_TIMEOUT'}
                    'ConnectFailure' {$code='NATIVE_'+$stage+'_CONNECT'}
                    default {$code='NATIVE_'+$stage+'_NETWORK'}
                }
            }
        }
    }
    if($exception -is [UnauthorizedAccessException]){$code='NATIVE_ACCESS_DENIED'}
    if($exception -is [IO.IOException] -and (($exception.HResult -band 0xffff) -in @(39,112))){$code='NATIVE_DISK_FULL'}
    Write-Output ('GDH_DIAG:'+$code)
    Write-Host "GDH Update failed: $message" -ForegroundColor Red
    exit 1
} finally {
    if($updateLock){$updateLock.Dispose()}
    if ($work -and (Test-Path -LiteralPath $work)) { Remove-Item -LiteralPath $work -Recurse -Force }
}
