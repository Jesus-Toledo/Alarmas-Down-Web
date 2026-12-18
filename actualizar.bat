@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

rem ====== Datos de la VM (cambia aqui si algo cambia) ======
set VM_USER=megajero
set VM_HOST=10.10.65.153
set VM_RUTA=/home/megajero/portal_noc
rem =========================================================

set TAR=%TEMP%\portal_noc.tar
set EXTRA=
if /i "%~1"=="datos" set EXTRA=datos

echo.
echo  Portal NOC - actualizar la VM  (%VM_USER%@%VM_HOST%)
if defined EXTRA (echo  Se enviaran tambien los archivos de la carpeta datos.) else (echo  Solo se enviara el programa. Para mandar tambien los Excel: actualizar.bat datos)
echo.

where tar >nul 2>nul || (echo ERROR: no encontre tar en Windows. & goto fin)
where ssh >nul 2>nul || (echo ERROR: no encontre ssh en Windows. & goto fin)

echo [1/3] Empaquetando...
if defined EXTRA (
  tar -cf "%TAR%" --exclude=datos/cache_noc.sqlite* --exclude=datos/temp_limpieza --exclude=datos/historial --exclude=datos/respaldo web modulos servidor.py vm datos
) else (
  tar -cf "%TAR%" web modulos servidor.py vm
)
if errorlevel 1 (echo ERROR al empaquetar. & goto fin)

echo [2/3] Enviando a la VM...
scp -q "%TAR%" %VM_USER%@%VM_HOST%:/tmp/portal_noc.tar
if errorlevel 1 (echo ERROR al enviar. Revisa que la VM este encendida y la VPN conectada. & goto fin)

echo [3/3] Actualizando y reiniciando en la VM...
ssh -t %VM_USER%@%VM_HOST% "mkdir -p %VM_RUTA% && tar -xf /tmp/portal_noc.tar -C %VM_RUTA% && rm -f /tmp/portal_noc.tar && sed -i 's/\r$//' %VM_RUTA%/vm/*.sh && bash %VM_RUTA%/vm/aplicar.sh"
if errorlevel 1 (echo ERROR en la VM. Copia el mensaje de arriba y mandamelo. & goto fin)

del "%TAR%" >nul 2>nul
echo.
echo  Listo.
:fin
echo.
pause
