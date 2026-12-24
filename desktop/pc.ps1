# Sentinel PC-Hände: liest Befehle zeilenweise (JSON) und bedient Maus und Tastatur.
$ErrorActionPreference = "Stop"
$sig = @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, int d, UIntPtr e);
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint f, UIntPtr e);
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
'@
Add-Type -MemberDefinition $sig -Name U -Namespace W
[W.U]::SetProcessDPIAware() | Out-Null
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = [Text.Encoding]::UTF8
function Key($vk, $up) { [W.U]::keybd_event([byte]$vk, 0, $(if ($up) { 2 } else { 0 }), [UIntPtr]::Zero) }
"BEREIT"
while ($true) {
  $l = [Console]::In.ReadLine()
  if ($l -eq $null) { break }
  try {
    $c = $l | ConvertFrom-Json
    switch ($c.t) {
      "klick" {
        [W.U]::SetCursorPos([int]$c.x, [int]$c.y) | Out-Null; Start-Sleep -Milliseconds 60
        $d = 2; $u = 4; if ($c.taste -eq "rechts") { $d = 8; $u = 16 }
        $n = 1; if ($c.doppelt) { $n = 2 }
        for ($i = 0; $i -lt $n; $i++) { [W.U]::mouse_event($d, 0, 0, 0, [UIntPtr]::Zero); [W.U]::mouse_event($u, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 70 }
      }
      "scroll" { [W.U]::mouse_event(0x800, 0, 0, [int]$c.d, [UIntPtr]::Zero) }
      "tasten" {
        foreach ($k in $c.vks) { Key $k $false; Start-Sleep -Milliseconds 25 }
        [array]::Reverse($c.vks); foreach ($k in $c.vks) { Key $k $true; Start-Sleep -Milliseconds 25 }
      }
      "start" { Start-Process -FilePath $c.name }
    }
    "OK"
  } catch { "ERR " + $_.Exception.Message }
}
