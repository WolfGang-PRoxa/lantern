@echo off
rem Lance Lantern dans sa propre fenetre (application de bureau).
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js n'est pas installe. Installe la version LTS depuis https://nodejs.org puis relance ce fichier. & pause & exit /b 1)
if not exist node_modules (echo Premiere installation, patiente une minute... & call npm install || (pause & exit /b 1))
call npm run desktop
