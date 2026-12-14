@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Quitando los datos del control de versiones (los archivos NO se borran de tu PC)...
git rm -r --cached datos
git rm -r --cached __pycache__
git add .gitignore
git commit -m "Se quitan los datos del repositorio; solo queda el programa"
echo.
echo Listo. Esto solo limpia lo nuevo: los datos siguen en el historial anterior de GitHub.
echo Lee las instrucciones del chat antes de hacer "git push".
pause
