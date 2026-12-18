@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo  Ordenar la carpeta del Portal NOC
echo ============================================================
echo Antes de seguir, CIERRA la ventana negra de iniciar.bat si esta abierta.
echo No se borra nada: lo que ya no se usa va a la carpeta _archivo.
echo.
pause

if not exist modulos\limpieza.py (
  echo FALTA la carpeta "modulos". No se movio nada.
  pause
  exit /b 1
)

mkdir web 2>nul
mkdir _archivo 2>nul
mkdir _archivo\copias_anteriores 2>nul

rem --- Lo que ya no se usa, a _archivo
for %%F in (reportes.js reportes.css pptxgen.bundle.js lector_imagen.py "imagen perfil.webp" quitar_datos_de_git.bat) do (
  if exist "%%~F" move "%%~F" _archivo\ >nul
)

rem --- Copias viejas de los modulos de Python (las nuevas estan en "modulos")
for %%F in (limpieza.py omisiones.py repetitividad.py estadistica.py cache_local.py) do (
  if exist "%%~F" move "%%~F" _archivo\copias_anteriores\ >nul
)

rem --- Paginas, estilos, scripts e imagenes, a "web"
move *.html web\ >nul 2>nul
move *.css web\ >nul 2>nul
move *.js web\ >nul 2>nul
if exist hero.jpg move hero.jpg web\ >nul
if exist foto.jpg move foto.jpg web\ >nul

rem --- Archivos de trabajo, dentro de "datos" (que no se sube a GitHub)
if exist historial move historial datos\historial >nul
if exist temp_limpieza move temp_limpieza datos\temp_limpieza >nul

rem --- Temporales que Python vuelve a crear solo
if exist __pycache__ rmdir /s /q __pycache__

echo.
echo Listo. La carpeta quedo asi:
echo   iniciar.bat, servidor.py ... el programa
echo   web\       paginas, estilos y scripts
echo   modulos\   codigo de Python
echo   datos\     tus Excel y CSV (no se suben a GitHub)
echo   _archivo\  lo que ya no se usa (puedes borrarlo cuando quieras)
echo.
echo Ahora abre iniciar.bat para comprobar que todo funciona.
pause
