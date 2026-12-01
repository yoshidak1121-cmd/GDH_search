# Run once on an authorized developer/administrator PC. Never distribute to ordinary users.
[CmdletBinding()]
param([ValidateSet(2,3)][int]$Role)
$ErrorActionPreference='Stop'
if(!$Role){
    $choice=Read-Host 'Role (2: Administrator, 3: Developer)'
    if($choice -notin @('2','3')){throw 'Invalid role'}
    $Role=[int]$choice
}
$base=Join-Path $env:LOCALAPPDATA 'GDH_Search'
$configPath=Join-Path $base 'Extension\gdh-config.jsonc'
if(!(Test-Path -LiteralPath $configPath -PathType Leaf)){throw 'Install GDH Search v1.21.6 first'}
foreach($path in @($base,(Split-Path $configPath),$configPath)){if((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Invalid path'}}
$first=Read-Host 'New local developer/administrator password (12 or more characters)' -AsSecureString
$second=Read-Host 'Confirm password' -AsSecureString
function Plain([Security.SecureString]$Value){
    $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
    try{return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}
}
$a=Plain $first;$b=Plain $second
if($a.Length -lt 12 -or $a.Length -gt 256 -or $a -cne $b){throw 'Password mismatch or invalid length'}
$lock=[IO.File]::Open((Join-Path $base 'update.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
try{
    $accessPath=Join-Path $base 'gdh-access.json'
    if(Test-Path -LiteralPath $accessPath){if((Get-Item -LiteralPath $accessPath).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Invalid access file'}}
    $salt=New-Object byte[] 32
    $rng=[Security.Cryptography.RandomNumberGenerator]::Create();try{$rng.GetBytes($salt)}finally{$rng.Dispose()}
    $kdf=[Security.Cryptography.Rfc2898DeriveBytes]::new([string]$a,[byte[]]$salt,300000)
    try{$hash=$kdf.GetBytes(32)}finally{$kdf.Dispose()}
    $access=@{role=$Role;iterations=300000;salt=[Convert]::ToBase64String($salt);hash=[Convert]::ToBase64String($hash)}|ConvertTo-Json -Compress
    $raw=Get-Content -LiteralPath $configPath -Raw -Encoding UTF8
    $clean=[regex]::Replace($raw,'"(?:\\.|[^"\\])*"|//[^\r\n]*',[System.Text.RegularExpressions.MatchEvaluator]{param($m) if($m.Value.StartsWith('//')){return ''};return $m.Value})
    $old=$clean|ConvertFrom-Json
    $envName=$old.environment
    if($envName -cnotin @('production','development','personal') -or ($Role -eq 2 -and $envName -ceq 'personal')){$envName='production'}
    $newConfig="{`n  " + '"role": ' + $Role + ', // 1: 一般ユーザー / 2: 管理者 / 3: 開発者' + "`n  " + '"environment": "' + $envName + '" // production: 本番 / development: 開発 / personal: 個人開発' + "`n}" 
    function Write-Atomic([string]$Path,[string]$Text){
        $tmp=$Path+'.'+[guid]::NewGuid().ToString('N')+'.tmp'
        try{[IO.File]::WriteAllText($tmp,$Text,(New-Object Text.UTF8Encoding($false)));if(Test-Path -LiteralPath $Path){[IO.File]::Replace($tmp,$Path,$null)}else{[IO.File]::Move($tmp,$Path)}}finally{if(Test-Path -LiteralPath $tmp){Remove-Item -LiteralPath $tmp -Force}}
    }
    Write-Atomic $accessPath $access
    Write-Atomic $configPath $newConfig
    Write-Host 'Password setup complete. Reopen GDH Search.'
}finally{$lock.Dispose();$a=$null;$b=$null;$first.Dispose();$second.Dispose()}
