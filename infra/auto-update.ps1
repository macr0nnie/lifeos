# Run once on Windows, in the live site's folder and in the test site's: runs infra/update.sh every 15 minutes while you are signed in. `-Off` stops that.
param([switch]$Off)
$ErrorActionPreference = 'Stop'
$folder = Split-Path $PSScriptRoot
$branch = git -C $folder branch --show-current
$name = "LifeOS update ($branch)"
# The same schedule from before the branches got their new names.
$old = @{ prod = 'LifeOS update (release)'; stage = 'LifeOS update (tested)' }[$branch]
if ($Off) {
  Get-ScheduledTask | Where-Object { $_.TaskName -in $name, $old } | Unregister-ScheduledTask -Confirm:$false
  Write-Host "$name is off."
  exit
}
$git = Get-ItemProperty 'HKLM:\SOFTWARE\GitForWindows', 'HKCU:\SOFTWARE\GitForWindows' -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $git) { throw 'Install Git for Windows first: https://git-scm.com' }
# conhost --headless: no window pops up.
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless `"$($git.InstallPath)\bin\bash.exe`" infra/update.sh auto" -WorkingDirectory $folder
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 15)
# StartWhenAvailable: a run missed because the laptop was off or asleep is done afterwards. The battery settings: without them, Windows skips it
# on battery and would cut an update off when the laptop is unplugged.
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2)
# The schedule from before the release branch: it followed the main version once a day.
Unregister-ScheduledTask -TaskName 'LifeOS update' -Confirm:$false -ErrorAction SilentlyContinue
if ($old) { Unregister-ScheduledTask -TaskName $old -Confirm:$false -ErrorAction SilentlyContinue }
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $name
Write-Host "$name runs now and every 15 minutes. What it did is in infra/update.log."
