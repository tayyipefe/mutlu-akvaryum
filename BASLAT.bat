@echo off
chcp 65001 >nul
title Mutlu Akvaryum CANLI - sunucu (kapatma, yayin bitince kapat)
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [HATA] Node.js bulunamadi.
  echo  https://nodejs.org adresinden LTS surumunu kur, sonra bu dosyayi tekrar calistir.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\tiktok-live-connector" (
  echo  Ilk calistirma: gerekli paketler kuruluyor, biraz bekle...
  call npm install --no-fund --no-audit
  if errorlevel 1 (
    echo  [HATA] Paketler kurulamadi. Internet baglantini kontrol et.
    pause
    exit /b 1
  )
)

node server.js --ac
echo.
echo  Program kapandi.
pause
