"""Estadística: lee las hojas TICKETS-DOWN y TICKET-NOTRESPONDING del Excel de alarmas."""
import os
import re
import threading

import limpieza as L

_cache = {'ruta': None, 'mtime': None, 'datos': None}
_lock = threading.Lock()


def _limpio(v):
    return re.sub(r'\s+', ' ', '' if v is None else str(v)).strip()


def _idx(lib, clave):
    for i, h in enumerate(lib.hojas):
        n = re.sub(r'[^a-z]', '', h[0].lower())
        if n == clave:
            return i
    return None


def _equipo_down(desc):
    """Down (IRR): texto después de la última «IRR», hasta « -»; elemento = lo que sigue a « -»."""
    m = list(re.finditer(r'irr', desc, re.I))
    resto = desc[m[-1].end():] if m else desc
    antes = resto.split(' -', 1)[0]
    t = antes.strip()
    for _ in range(3):
        if t and t[0] in ',.:;':
            t = t[1:].strip()
    eq = t.split(',', 1)[0].strip().upper()
    el = resto.split(' -', 1)[1].strip().upper() if ' -' in resto else ''
    return eq, el


def _equipo_nr(desc):
    """Not Responding: texto entre la última coma y « - »; elemento (IP) = lo que sigue a « - »."""
    antes = desc.split(' - ', 1)[0]
    eq = (antes.rsplit(',', 1)[-1] if ',' in antes else antes).strip().upper()
    el = desc.split(' - ', 1)[1].strip().upper() if ' - ' in desc else ''
    return eq, el


def _hoja(lib, clave, parser):
    k = _idx(lib, clave)
    if k is None:
        return {'error': 'No encontré la hoja de tickets en el Excel.', 'filas': []}
    cab, gen = L.abrir_tabla(lib, k)
    ix = L.indice_columnas(cab)
    falt = [c for c in ('Incident ID', 'Status', 'Created Date Time', 'DescripcionCorta') if L.norm(c) not in ix]
    if falt:
        return {'error': 'Faltan columnas: ' + ', '.join(falt) + '.', 'filas': []}
    g = lambda f, c: f[ix[L.norm(c)]] if L.norm(c) in ix else None
    filas = []
    for f in gen:
        iid = _limpio(g(f, 'Incident ID'))
        if not iid:
            continue
        try:
            iid = str(int(float(iid)))
        except ValueError:
            pass
        fk = L.fecha_key(g(f, 'Created Date Time')) or ''
        eq, el = parser(_limpio(g(f, 'DescripcionCorta')))
        reg = _limpio(g(f, 'Region'))
        filas.append([iid, _limpio(g(f, 'Status')) or 'Sin estatus', fk,
                      (L.label_region(reg) if reg else 'Sin región'), _limpio(g(f, 'Ciudad')), eq, el])
    filas.sort(key=lambda r: r[2])
    return {'filas': filas}


def datos(ruta):
    if not ruta:
        raise ValueError('No encontré el Excel de alarmas en la carpeta "datos".')
    mt = os.path.getmtime(ruta)
    with _lock:
        if _cache['ruta'] == ruta and _cache['mtime'] == mt and _cache['datos']:
            return _cache['datos']
        lib = L.Libro(ruta)
        try:
            d = {'down': _hoja(lib, 'ticketsdown', _equipo_down),
                 'nr': _hoja(lib, 'ticketnotresponding', _equipo_nr),
                 'archivo': os.path.basename(ruta)}
        finally:
            lib.cerrar()
        _cache.update(ruta=ruta, mtime=mt, datos=d)
        return d
