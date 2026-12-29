# Run once on Windows, in the prod folder: runs infra/update.sh once a day while you are signed in. `-Off` stops that.
param([switch]$Off)
$ErrorActionPreference = 'Stop'
$name = 'LifeOS update'
if ($Off) {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false
  Write-Host 'LifeOS no longer updates itself.'
  exit
}
$git = Get-ItemProperty 'HKLM:\SOFTWARE\GitForWindows', 'HKCU:\SOFTWARE\GitForWindows' -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $git) { throw 'Install Git for Windows first: https://git-scm.com' }
# conhost --headless: no window pops up.
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless `"$($git.InstallPath)\bin\bash.exe`" infra/update.sh auto" -WorkingDirectory (Split-Path $PSScriptRoot)
$trigger = New-ScheduledTaskTrigger -Daily -At '4:00'
# StartWhenAvailable: a run missed because the laptop was off or asleep is done afterwards. The battery settings: without them, Windows skips it
# on battery and would cut an update off when the laptop is unplugged.
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2)
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $name
Write-Host 'LifeOS now updates itself, now and once a day. What it did is in infra/update.log.'
