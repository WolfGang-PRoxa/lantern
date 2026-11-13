@echo off
rem Lance Lantern et l'ouvre dans ton navigateur.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js n'est pas installe. Installe la version LTS depuis https://nodejs.org puis relance ce fichier. & pause & exit /b 1)
if not exist node_modules (echo Premiere installation, patiente une minute... & call npm install --ignore-scripts || (pause & exit /b 1))
call npm start
pause
