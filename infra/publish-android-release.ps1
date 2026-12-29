param(
  [Parameter(Mandatory=$true)][string]$ApkPath,
  [Parameter(Mandatory=$true)][string]$ReleaseDirectory,
  [Parameter(Mandatory=$true)][string]$BuildToolsDirectory
)
$ErrorActionPreference='Stop'
$apk=(Resolve-Path -LiteralPath $ApkPath).Path
$dir=(Resolve-Path -LiteralPath $ReleaseDirectory).Path
$apksigner=Join-Path $BuildToolsDirectory 'apksigner.bat'
$aapt=Join-Path $BuildToolsDirectory 'aapt.exe'
function Certificate($file) {
  $lines=& $apksigner verify --verbose --print-certs $file
  if($LASTEXITCODE -ne 0){throw 'APK signature verification failed'}
  $matching=@($lines | Select-String -Pattern 'certificate SHA-256 digest: ([0-9a-fA-F]{64})')
  if($matching.Count -ne 1){throw 'Expected exactly one APK signing certificate'}
  return $matching[0].Matches[0].Groups[1].Value.ToLowerInvariant()
}
$manifestPath=Join-Path $dir 'latest.json'
if(-not(Test-Path -LiteralPath $manifestPath)){throw 'An existing approved release manifest is needed to establish signing identity'}
$old=Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
if($old.versionCode -isnot [int] -and $old.versionCode -isnot [long]){throw 'Invalid previous manifest'}
$previous=Join-Path $dir ("lifeos-"+$old.versionCode+".apk")
if((Get-FileHash -LiteralPath $previous -Algorithm SHA256).Hash.ToLowerInvariant() -ne $old.sha256){throw 'Previous APK checksum does not match its manifest'}
if((Certificate $apk) -ne (Certificate $previous)){throw 'APK signing identity changed; refusing to publish'}
$package=(& $aapt dump badging $apk | Where-Object {$_ -match '^package:'} | Select-Object -First 1)
if($package -notmatch "name='com\.macr0nnie\.lifeos' versionCode='([0-9]+)' versionName='([0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?)'"){throw 'APK package/version is invalid'}
$code=[int]$Matches[1];$version=$Matches[2]
if($code -le $old.versionCode){throw 'Version code must be newer than the latest release'}
$size=(Get-Item -LiteralPath $apk).Length
if($size -le 0 -or $size -gt 200MB){throw 'APK file size out of range'}
$hash=(Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLowerInvariant()
$destination=Join-Path $dir ("lifeos-"+$code+".apk")
if(Test-Path -LiteralPath $destination){if((Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash.ToLowerInvariant() -ne $hash){throw 'That version code already exists with different bytes'}}else{Copy-Item -LiteralPath $apk -Destination $destination}
if((Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash.ToLowerInvariant() -ne $hash){throw 'Copied release verification failed'}
$temp=Join-Path $dir ('latest-'+[guid]::NewGuid().ToString('N')+'.tmp')
[IO.File]::WriteAllText($temp,(@{versionCode=$code;versionName=$version;bytes=$size;sha256=$hash}|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
[IO.File]::Replace($temp,$manifestPath,(Join-Path $dir ('previous-'+[guid]::NewGuid().ToString('N')+'.json')))
Write-Output "Published LifeOS Android $version (version code $code, $size bytes)."
