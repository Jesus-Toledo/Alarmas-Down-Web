# -*- coding: utf-8 -*-
"""Lectura del archivo de incidencias (Databricks) para el módulo Cumplimiento de omisiones.

Aquí viven los mismos filtros que el reporte de Power BI. Para cambiarlos, edita las listas de abajo.
Se mide el llenado de 4 campos: Punto A, Punto B, Fecha de inicio y Fecha de fin.
"""
import csv
import datetime as dt
import difflib
import os
import unicodedata

# ---- Filtros de todas las páginas (igual que en Power BI) ----
GRUPO = 'NOC'                      # CreatedByGrupo
TIPO_INCIDENTE = 'Incidente'       # Incident Type
SERVICIO_EXCLUIDO = 'SERVICIOS OPERATIVOS MCM'
SUBCATEGORIAS_EXCLUIDAS = ['Ownership', 'Solicitud de Informacion', 'Solicitud de información']
ESTATUS_EXCLUIDOS = ['Cerrado']    # solo se miden tickets que aún se pueden modificar
USUARIOS_EXCLUIDOS = [
    'Brian Ulises Gonzalez Saucedo', 'DANIEL BRYAN AVILA CARRASCO', 'Eduardo Francisco Ordaz Rodriguez',
    'Elvin Jovany Rivera Castro', 'Jaime Rivera Hernandez', 'Joel Garcia Ocampo', 'Jose Antonio Vargas Valencia',
    'Miguel Angel Guerra Salazar', 'Rene Cruz Santiago', 'Saul Enriquez Benavides', 'Alan Ponce Fraile',
    'Dataminer WS', 'Everardo Pedroza Padilla', 'Manuel De Jesus Toledo Avando', 'Miguel Angel Romo Cuellar',
    'Nataly Lopez Figueroa', 'Oscar Roberto López López', 'Edgar Avila Gonzalez', 'Javier Enrique Gutierrez Ramirez',
    'Jose David Davila Garcia',   # ya no trabaja en el NOC
]
# ---- Filtro de las tablas y gráficas por usuario ----
OWNED_BY_EXCLUIDO = 'EN FILA'

# ---- Grupos del NOC (tabla "Grupos NOC" de Power BI) ----
SUPERVISORES = {'A': 'Alan', 'B': 'Vargas', 'C': 'Yuri', 'D': 'Oscar'}
USUARIO_GRUPO = {
    'Andre Uriel Solorzano Toledo': 'A',
    'Carlos Olzaran Alcubilla': 'A',
    'DANIEL HUMBERTO RAMIREZ HERNANDEZ': 'C',
    'Ivan Alejandro Mendoza Rivera': 'B',
    'Ivan Noe Villalobos Castillo': 'D',
    'Jhonatan Manuel Lopez Esquivel': 'C',
    'Jose Alejandro Lopez Marquez': 'D',
    'Jose Reyes Navarro Puentes': 'A',
    'Juan Marcos Vargas Quintanar': 'D',
    'Juan Carlos Martinez Flores': 'B',
    'Juan Santiago Garcia Campos': 'A',
    'Luis Alberto Fausto Vega': 'B',
    'Luis Elohim Zamora Cisneros': 'C',
    'Max Calvo Lugo': 'A',
    'Oswaldo Alberto Renteria Vazquez': 'A',
    'Saul Angel Aguilar Gomez': 'B',
    'Tania Gissel Brillithe Perez Cruz': 'B',
    'Valentin Cordova Martinez': 'C',
    'Ximena Nayeli Estrada Solis': 'D',
    'Yimy Alexei Barrios Merida': 'C',
    # Carmen Alejandra Rangel Zavala (grupo D) se agrega aquí cuando aparezca en la base
}

COLUMNAS = {
    'id': 'incidentid', 'creador': 'createdby', 'dueno': 'ownedby', 'grupo': 'createdbygrupo',
    'tipo': 'incidenttype', 'servicio': 'service', 'subcat': 'subcategory', 'estatus': 'status',
    'creado': 'createddatetime', 'pa': 'puntoa', 'pb': 'puntob',
    'fi': 'accesofechainicioprog', 'ff': 'accesofechafinprog',
}


def _n(s):
    return ' '.join((s or '').split()).casefold()


def _sin_acentos(s):
    return ''.join(c for c in unicodedata.normalize('NFD', _n(s)) if unicodedata.category(c) != 'Mn')


_GRUPOS_N = {_sin_acentos(k): v for k, v in USUARIO_GRUPO.items()}


def grupo_de(nombre):
    """Grupo del usuario. Tolera pequeñas diferencias de escritura (acentos o una letra) entre la base y la tabla de grupos."""
    k = _sin_acentos(nombre)
    if k in _GRUPOS_N:
        return _GRUPOS_N[k]
    c = difflib.get_close_matches(k, list(_GRUPOS_N), n=1, cutoff=0.9)
    return _GRUPOS_N[c[0]] if c else ''


def buscar_archivo(carpeta):
    if not os.path.isdir(carpeta):
        return None
    c = [os.path.join(carpeta, f) for f in os.listdir(carpeta)
         if f.lower().startswith('llenado') and f.lower().endswith('.csv') and not f.startswith('~$')]
    return max(c, key=os.path.getmtime) if c else None


def _fecha_ok(v):
    """Una fecha cuenta como llenada si existe y es posterior a 1901 (en la base vacía viene 1900-01-01)."""
    v = (v or '').strip()
    return v if v and v >= '1901' else ''


def _iso(v):
    return (v or '')[:19]


def leer(ruta):
    excl_u = {_n(x) for x in USUARIOS_EXCLUIDOS}
    excl_s = {_n(x) for x in SUBCATEGORIAS_EXCLUIDAS}
    excl_e = {_n(x) for x in ESTATUS_EXCLUIDOS}
    col = COLUMNAS
    out, total, ids = [], 0, set()
    with open(ruta, encoding='utf-8-sig', newline='') as f:
        rd = csv.DictReader(f)
        faltan = [c for c in col.values() if c not in (rd.fieldnames or [])]
        if faltan:
            raise ValueError('Al archivo le faltan columnas: ' + ', '.join(faltan))
        for r in rd:
            total += 1
            if _n(r[col['grupo']]) != _n(GRUPO) or _n(r[col['tipo']]) != _n(TIPO_INCIDENTE):
                continue
            if _n(r[col['servicio']]) == _n(SERVICIO_EXCLUIDO) or _n(r[col['subcat']]) in excl_s:
                continue
            if _n(r[col['creador']]) in excl_u or _n(r[col['estatus']]) in excl_e:
                continue
            iid = r[col['id']].strip()
            if iid in ids:          # un ticket cuenta una sola vez
                continue
            ids.add(iid)
            out.append({
                'i': iid,
                'c': r[col['creador']].strip(),
                'o': r[col['dueno']].strip(),
                'g': grupo_de(r[col['creador']]),
                'f': _n(r[col['dueno']]) == _n(OWNED_BY_EXCLUIDO),
                't': _iso(r[col['creado']]),
                's': r[col['estatus']].strip(),
                'a': r[col['pa']].strip(),
                'b': r[col['pb']].strip(),
                'd1': _iso(_fecha_ok(r[col['fi']])),
                'd2': _iso(_fecha_ok(r[col['ff']])),
            })
    sin = sorted({t['c'] for t in out if not t['g']})
    return {'tickets': out, 'filas': total, 'grupos': SUPERVISORES, 'sin_grupo': sin}
