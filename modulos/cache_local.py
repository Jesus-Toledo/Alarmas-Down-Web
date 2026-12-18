"""Caché local en SQLite: guarda los resultados ya calculados de los Excel para no leerlos en cada arranque.

El archivo (datos/cache_noc.sqlite) vive en la carpeta datos, no sale de la PC y se puede borrar sin riesgo:
si no existe o no coincide con el Excel, se vuelve a calcular. Solo guarda resúmenes agregados, no las filas originales.
"""
import json
import os
import sqlite3
import threading
import time
import zlib

CARPETA = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUTA = os.path.join(CARPETA, 'datos', 'cache_noc.sqlite')
VERSION = 1   # súbela si cambia la forma de calcular, para descartar cachés viejos
_lock = threading.Lock()


def firma(*rutas, extra=''):
    """Huella de los archivos de origen: nombre, tamaño y fecha de modificación."""
    partes = [str(VERSION), str(extra)]
    for r in rutas:
        if r and os.path.exists(r):
            st = os.stat(r)
            partes.append('%s|%d|%d' % (os.path.basename(r), st.st_size, int(st.st_mtime)))
        else:
            partes.append('-')
    return '#'.join(partes)


def _abrir():
    os.makedirs(os.path.dirname(RUTA), exist_ok=True)
    con = sqlite3.connect(RUTA, timeout=10)
    con.execute('CREATE TABLE IF NOT EXISTS cache (clave TEXT PRIMARY KEY, firma TEXT NOT NULL, creado REAL NOT NULL, datos BLOB NOT NULL)')
    return con


def leer(clave, firma_actual):
    try:
        with _lock:
            con = _abrir()
            try:
                fila = con.execute('SELECT firma, datos FROM cache WHERE clave = ?', (clave,)).fetchone()
            finally:
                con.close()
        if fila and fila[0] == firma_actual:
            return json.loads(zlib.decompress(fila[1]).decode('utf-8'))
    except Exception:  # noqa: BLE001 - un caché dañado nunca debe romper el programa
        pass
    return None


def guardar(clave, firma_actual, datos):
    try:
        blob = zlib.compress(json.dumps(datos, ensure_ascii=False, separators=(',', ':')).encode('utf-8'), 6)
        with _lock:
            con = _abrir()
            try:
                con.execute('INSERT OR REPLACE INTO cache (clave, firma, creado, datos) VALUES (?, ?, ?, ?)',
                            (clave, firma_actual, time.time(), blob))
                con.commit()
            finally:
                con.close()
    except Exception:  # noqa: BLE001
        pass


def obtener(clave, firma_actual, construir):
    """Devuelve el resultado guardado si el origen no cambió; si no, lo calcula con construir() y lo guarda."""
    d = leer(clave, firma_actual)
    if d is not None:
        return d, True
    d = construir()
    guardar(clave, firma_actual, d)
    return d, False
