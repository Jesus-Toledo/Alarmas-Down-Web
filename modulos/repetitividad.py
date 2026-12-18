"""Repetitividad: lee la hoja "Eventos 2026" del Backoffice y deja los eventos listos para la página."""
import glob
import os
import re
import threading
import unicodedata
from collections import Counter

import cache_local
import limpieza as L

CARPETA = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOJA = 'eventos 2026'
_cache = {'mtime': None, 'ruta': None, 'datos': None}
_lock = threading.Lock()


def _ruta():
    for p in glob.glob(os.path.join(CARPETA, 'datos', '*.xlsx')):
        if os.path.basename(p).lower().startswith('backoffice') and not os.path.basename(p).startswith('~$'):
            return p
    return None


def _limpio(v):
    return re.sub(r'\s+', ' ', '' if v is None else str(v)).strip()


def _clave(s):
    t = unicodedata.normalize('NFD', s)
    t = ''.join(c for c in t if unicodedata.category(c) != 'Mn')
    return re.sub(r'[\s\-_]+', '', t).upper()


def _num(v):
    if v is None or v == '':
        return None
    try:
        f = float(v)
        return str(int(f)) if f == int(f) else str(v)
    except (TypeError, ValueError):
        return _limpio(v) or None


def _leer(ruta):
    lib = L.Libro(ruta)
    k = next((i for i, h in enumerate(lib.hojas) if h[0].strip().lower() == HOJA), None)
    if k is None:
        raise ValueError('El archivo no tiene la hoja "Eventos 2026".')
    cab, gen = L.abrir_tabla(lib, k)
    ix = L.indice_columnas(cab)
    falt = [c for c in ('CIUDAD', 'SITIO A', 'EQUIPO', 'CREATED DATE TIME', 'TICKET', 'GP', 'DESCRIPCION CORTA', 'REGION', 'TIPO') if L.norm(c) not in ix]
    if falt:
        raise ValueError('Faltan columnas en "Eventos 2026": ' + ', '.join(falt) + '.')
    g = lambda f, c: f[ix[L.norm(c)]]
    gdcp = ix.get(L.norm('GP Dcp'))
    sitios, nombres, regs, tipos, filas = {}, {}, {}, {}, []
    icausa, iubi = ix.get(L.norm('CAUSA')), ix.get(L.norm('Ubicacion Geografica'))
    en_seg, en_nom, en_reg, en_xy, en_cau, en_ev = {}, [], [], [], {}, []
    for f in gen:
        fk = L.fecha_key(g(f, 'CREATED DATE TIME'))
        if not fk or not fk.startswith('2026'):
            continue
        ciu, sit, eq = _limpio(g(f, 'CIUDAD')), _limpio(g(f, 'SITIO A')), _limpio(g(f, 'EQUIPO'))
        if sit and _limpio(g(f, 'TIPO')).upper().startswith(('IRU', 'RN')):
            kk = _clave(sit)
            if kk not in en_seg:
                en_seg[kk] = len(en_nom); en_nom.append(sit); en_reg.append(Counter()); en_xy.append([])
            si = en_seg[kk]
            rg0 = _limpio(g(f, 'REGION'))
            en_reg[si][L.label_region(rg0) if rg0 else 'Sin región'] += 1
            cz = re.sub(r'\s+', ' ', _limpio(f[icausa]) if icausa is not None else '').strip() or '(en blanco)'
            en_ev.append([fk, si, en_cau.setdefault(cz, len(en_cau))])
            if iubi is not None:
                try:
                    la, lo = [float(x) for x in str(f[iubi]).split(',')]
                    if 14 < la < 33 and -118 < lo < -86:
                        en_xy[si].append((la, lo))
                except (TypeError, ValueError):
                    pass
        kc = _clave(ciu) + '|' + _clave(sit) + '|' + _clave(eq)
        if not (ciu and sit and eq):
            continue
        if kc not in sitios:
            sitios[kc] = len(sitios)
            nombres[kc] = Counter()
        nombres[kc][' - '.join((ciu, sit, eq))] += 1
        reg = L.label_region(_limpio(g(f, 'REGION'))) if _limpio(g(f, 'REGION')) else 'Sin región'
        tp = _limpio(g(f, 'TIPO')) or 'Sin tipo'
        regs.setdefault(reg, len(regs))
        tipos.setdefault(tp, len(tipos))
        gp = _num(g(f, 'GP'))
        gd = _limpio(f[gdcp]) if gdcp is not None else ''
        filas.append([fk, sitios[kc], regs[reg], tipos[tp], _num(g(f, 'TICKET')), gp, _limpio(g(f, 'DESCRIPCION CORTA'))[:140], gd[:120] if gp else ''])
    lib.cerrar()
    orden = sorted(sitios, key=lambda c: sitios[c])
    lista_s = [nombres[c].most_common(1)[0][0] for c in orden]
    # región de cada sitio = la más frecuente de sus eventos
    rg_inv = {v: k for k, v in regs.items()}
    por_sitio = {}
    for r in filas:
        por_sitio.setdefault(r[1], Counter())[r[2]] += 1
    sit_reg = [por_sitio[i].most_common(1)[0][0] for i in range(len(lista_s))]
    filas.sort(key=lambda r: r[0])
    en_ev.sort(key=lambda r: r[0])
    med = lambda v: sorted(v)[len(v) // 2]
    enlaces = {'segs': [[en_nom[i], en_reg[i].most_common(1)[0][0],
                         round(med([a for a, _ in en_xy[i]]), 4) if en_xy[i] else None,
                         round(med([b for _, b in en_xy[i]]), 4) if en_xy[i] else None,
                         [list(x) for x in sorted({(round(a, 4), round(b, 4)) for a, b in en_xy[i]})][:40]] for i in range(len(en_nom))],
               'causas': list(en_cau), 'eventos': en_ev}
    return {'enlaces': enlaces, 'sitios': lista_s, 'sitioRegion': sit_reg, 'regiones': [rg_inv[i] for i in range(len(rg_inv))],
            'tipos': [k for k, _ in sorted(tipos.items(), key=lambda x: x[1])], 'eventos': filas,
            'ultimo': filas[-1][0] if filas else None, 'archivo': os.path.basename(ruta)}


def datos():
    ruta = _ruta()
    if not ruta:
        raise ValueError('No encontré el archivo Backoffice2026.xlsx en la carpeta "datos".')
    mt = os.path.getmtime(ruta)
    with _lock:
        if _cache['mtime'] != mt or _cache['ruta'] != ruta:
            d, _ = cache_local.obtener('repetitividad4', cache_local.firma(ruta), lambda: _leer(ruta))
            _cache.update(datos=d, mtime=mt, ruta=ruta)
        return _cache['datos']
