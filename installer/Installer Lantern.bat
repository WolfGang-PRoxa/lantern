@echo off
rem Installe Lantern sur ce PC, ou met a jour une installation existante.
rem Le detail des etapes est dans install.ps1, dans le meme dossier.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
pause
