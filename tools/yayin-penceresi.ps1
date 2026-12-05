# Mutlu Akvaryum CANLI - yayın penceresini yerleştirir.
#   -Islem arkada : pencere ekranda kalır ama bütün pencerelerin EN ARKASINA gider (ekranı kaplamaz;
#                   LIVE Studio arkadaki pencereyi yakalamaya devam eder - 11 Kasım yayınında doğrulandı)
#   -Islem gizle  : pencereyi ekranın dışına alır (LIVE Studio'nun bunu yakaladığı doğrulanmadı; Edge bazen geri çekiyor)
#   -Islem goster : pencereyi ekrana ve öne getirir
# Her iki durumda pencere küçültülmüşse geri açılır ve boyutu tam 1920x1080 yapılır (oyun birebir, net çizilsin).
# Edge tam ekrana geçişini bazen bizden sonra bitirip pencereyi geri ekrana çekiyor: yerleştirdikten sonra
# kontrol edilir, kaymışsa birkaç kez yeniden yerleştirilir.
# -Bekle: pencere henüz açılmadıysa en fazla bu kadar saniye bekler.
param(
  [ValidateSet('arkada', 'gizle', 'goster')][string]$Islem = 'arkada',
  [int]$Bekle = 0,
  [int]$IcYukseklik = 1080   # pencerenin iç yüksekliği (oyun yan yattığı için 1080 = yayında 1080 genişlik)
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class AkvaryumPencere {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
"@

$son = (Get-Date).AddSeconds($Bekle)
$pencere = $null
while ($true) {
  $ids = @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -match 'oyun-penceresi' } | ForEach-Object { $_.ProcessId })
  if ($ids.Count) {
    $pencere = Get-Process -Id $ids -ErrorAction SilentlyContinue |
      Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -match 'Akvaryum' } | Select-Object -First 1
  }
  if ($pencere -or (Get-Date) -ge $son) { break }
  Start-Sleep -Milliseconds 300
}
if (-not $pencere) { Write-Output 'YOK'; exit 1 }

$h = $pencere.MainWindowHandle
$ekran = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$sanal = [System.Windows.Forms.SystemInformation]::VirtualScreen
if ($Islem -eq 'gizle') { $x = $sanal.Right; $y = $ekran.Top } else { $x = $ekran.Left; $y = $ekran.Top }

# Hedef: pencerenin İÇİ (oyunun çizildiği alan) tam 1920x1080. Tam ekranda bile içi bazen 1 piksel eksik
# kalıyor (1920x1079); o zaman pencere aradaki fark kadar büyütülür ki görüntü ölçeklenip bulanıklaşmasın.
$r = New-Object AkvaryumPencere+RECT
$c = New-Object AkvaryumPencere+RECT
$w = 1920; $hh = $IcYukseklik
# arkada: HWND_BOTTOM (1) ile en arkaya; diğerleri sırayı değiştirmez (SWP_NOZORDER)
$sira = if ($Islem -eq 'arkada') { [IntPtr]1 } else { [IntPtr]::Zero }
$bayrak = if ($Islem -eq 'arkada') { 0x10 } else { 0x14 }   # SWP_NOACTIVATE (+ SWP_NOZORDER)
for ($deneme = 1; $deneme -le 6; $deneme++) {
  if ([AkvaryumPencere]::IsIconic($h)) { [void][AkvaryumPencere]::ShowWindow($h, 4) }   # SW_SHOWNOACTIVATE: küçültmeden çıkar
  Start-Sleep -Milliseconds 300
  [void][AkvaryumPencere]::SetWindowPos($h, $sira, $x, $y, $w, $hh, $bayrak)
  Start-Sleep -Milliseconds 1200   # Edge'in kendi tam ekran ayarı araya girerse burada görülür
  [void][AkvaryumPencere]::GetWindowRect($h, [ref]$r)
  [void][AkvaryumPencere]::GetClientRect($h, [ref]$c)
  $yerinde = ($r.L -eq $x -and $r.T -eq $y)
  if ($yerinde -and $c.R -eq 1920 -and $c.B -eq $IcYukseklik) { break }
  if ($yerinde) { $w = ($r.R - $r.L) + (1920 - $c.R); $hh = ($r.B - $r.T) + ($IcYukseklik - $c.B) }   # iç eksikse farkı ekle
}
if ($Islem -eq 'goster') { [void][AkvaryumPencere]::SetForegroundWindow($h) }
else {
  # Edge tam ekrana geçişini bazen birkaç saniye sonra bitirip pencereyi öne/geri çekiyor: bir kez daha yerleştir
  Start-Sleep -Milliseconds 2500
  if ([AkvaryumPencere]::IsIconic($h)) { [void][AkvaryumPencere]::ShowWindow($h, 4) }
  [void][AkvaryumPencere]::SetWindowPos($h, $sira, $x, $y, $w, $hh, $bayrak)
  Start-Sleep -Milliseconds 300
  [void][AkvaryumPencere]::GetWindowRect($h, [ref]$r)
  [void][AkvaryumPencere]::GetClientRect($h, [ref]$c)
}
Write-Output "TAMAM $Islem $($r.L),$($r.T) pencere $($r.R - $r.L)x$($r.B - $r.T) ic $($c.R)x$($c.B) deneme=$deneme"
