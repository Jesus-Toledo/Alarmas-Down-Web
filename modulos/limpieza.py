# -*- coding: utf-8 -*-
"""
Limpieza de archivos del Portal NOC: STB, Base Consi y RP.

- Lector y escritor de Excel (.xlsx) propios: solo biblioteca estándar, sin instalar nada.
- Las reglas son las de la página "Reportes semanales · Inestabilidad".
- El trabajo corre en un hilo y la página consulta el avance.
"""
import csv
import datetime as dt
import json
import os
import re
import shutil
import threading
import traceback
import unicodedata
import zipfile
import xml.etree.ElementTree as ET

NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
NS_REL = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
NS_PKG = '{http://schemas.openxmlformats.org/package/2006/relationships}'
EPOCH = dt.date(1899, 12, 30)

CARPETA = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # carpeta principal del programa
TMP = os.path.join(CARPETA, 'datos', 'temp_limpieza')
TMP_IN = os.path.join(TMP, 'entrada')
TMP_OUT = os.path.join(TMP, 'salida')
HIST = os.path.join(CARPETA, 'datos', 'historial')


# ----------------------------------------------------------------------------
# Utilidades
# ----------------------------------------------------------------------------
def norm(s):
    return re.sub(r'\s+', ' ', re.sub(r'[_\-]', ' ', str(s))).strip().upper()


def _col(ref):
    n = 0
    for ch in ref:
        if ch.isalpha():
            n = n * 26 + ord(ch.upper()) - 64
        else:
            break
    return n - 1


def letras(i):
    s = ''
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def fecha_key(v):
    """Devuelve 'AAAA-MM-DD' o None. Acepta serial de Excel, ISO y DD/MM/AAAA."""
    if v is None or v == '':
        return None
    try:
        if isinstance(v, (int, float)):
            x = float(v)
        else:
            s = str(v).strip()
            m = re.match(r'^(\d{4})-(\d{1,2})-(\d{1,2})', s)
            if m:
                return dt.date(int(m.group(1)), int(m.group(2)), int(m.group(3))).isoformat()
            m = re.match(r'^(\d{1,2})/(\d{1,2})/(\d{4})', s)
            if m:
                return dt.date(int(m.group(3)), int(m.group(2)), int(m.group(1))).isoformat()
            x = float(s.replace(',', ''))
        if 20000 < x < 90000:
            return (EPOCH + dt.timedelta(days=int(x))).isoformat()
    except (ValueError, OverflowError):
        return None
    return None


def serial_de_key(k):
    return (dt.date.fromisoformat(k) - EPOCH).days


def iso_semana(k):
    c = dt.date.fromisoformat(k).isocalendar()
    return c[1]


def iso_anio(k):
    return dt.date.fromisoformat(k).isocalendar()[0]


def lunes_de(y, w):
    return dt.date.fromisocalendar(y, w, 1).isoformat()


def sumar_dias(k, n):
    return (dt.date.fromisoformat(k) + dt.timedelta(days=n)).isoformat()


REGIONES = {'OCCIDENTE': 'Occidente', 'PACIFICO': 'Pacífico', 'BAJIO': 'Bajío', 'NORTE': 'Norte', 'CDMX': 'CDMX', 'SURESTE': 'Sureste',
            'GOLFO': 'Golfo', 'CENTRO': 'Centro', 'TCO': 'TCO', 'PENINSULA': 'Península', 'SONORA': 'Sonora', 'SINALOA': 'Sinaloa'}


def norm_js(s):
    t = unicodedata.normalize('NFD', '' if s is None else str(s))
    t = ''.join(c for c in t if unicodedata.category(c) != 'Mn')
    return re.sub(r'\s+', ' ', t).strip().lower()


def label_region(r):
    k = norm_js(r).upper()
    if k in REGIONES:
        return REGIONES[k]
    t = ('' if r is None else str(r)).strip()
    return t[:1].upper() + t[1:].lower()


def texto(v):
    """Valor a texto recortado; None si está vacío o es 'nan'."""
    if v is None:
        return None
    if isinstance(v, float):
        t = '%.15g' % v
    else:
        t = str(v).strip()
    if t == '' or t.lower() == 'nan':
        return None
    return t


def _igual(a, b):
    if a is None and b is None:
        return True
    if a is None or b is None:
        return False
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) < 1e-6
    if isinstance(a, (int, float)) or isinstance(b, (int, float)):
        n, o = (a, b) if isinstance(a, (int, float)) else (b, a)
        try:
            return abs(float(str(o).strip()) - n) < 1e-6
        except ValueError:
            return False
    return str(a).strip() == str(b).strip()


# ----------------------------------------------------------------------------
# Lector de Excel
# ----------------------------------------------------------------------------
def _valor(c, comp):
    t = c.get('t')
    if t == 'inlineStr':
        is_ = c.find(NS + 'is')
        if is_ is None:
            return None
        partes = []
        for ch in is_:
            if ch.tag == NS + 't':
                partes.append(ch.text or '')
            elif ch.tag == NS + 'r':
                x = ch.find(NS + 't')
                if x is not None:
                    partes.append(x.text or '')
        return ''.join(partes)
    v = c.find(NS + 'v')
    if v is None or v.text is None:
        return None
    x = v.text
    if t == 's':
        try:
            return comp[int(x)]
        except (ValueError, IndexError):
            return None
    if t == 'str':
        return x
    if t == 'b':
        return 1 if x.strip() == '1' else 0
    if t == 'e':
        return None
    try:
        n = float(x)
    except ValueError:
        return x
    if n.is_integer() and abs(n) < 1e15:
        return int(n)
    return n


class Libro:
    def __init__(self, ruta):
        self.zf = zipfile.ZipFile(ruta)
        self._comp = None
        self.hojas = self._leer_hojas()

    def cerrar(self):
        self.zf.close()

    def _leer_hojas(self):
        libro = ET.parse(self.zf.open('xl/workbook.xml')).getroot()
        rels = ET.parse(self.zf.open('xl/_rels/workbook.xml.rels')).getroot()
        destino = {r.get('Id'): r.get('Target') for r in rels.iter(NS_PKG + 'Relationship')}
        salida = []
        for h in libro.find(NS + 'sheets'):
            ruta = (destino.get(h.get(NS_REL + 'id')) or '').lstrip('/')
            if not ruta.startswith('xl/'):
                ruta = 'xl/' + ruta
            salida.append((h.get('name'), ruta))
        return salida

    def compartidas(self):
        if self._comp is not None:
            return self._comp
        comp = []
        try:
            f = self.zf.open('xl/sharedStrings.xml')
        except KeyError:
            self._comp = comp
            return comp
        for _, el in ET.iterparse(f, events=('end',)):
            if el.tag == NS + 'si':
                partes = []
                for ch in el:
                    if ch.tag == NS + 't':
                        partes.append(ch.text or '')
                    elif ch.tag == NS + 'r':
                        t = ch.find(NS + 't')
                        if t is not None:
                            partes.append(t.text or '')
                comp.append(''.join(partes))
                el.clear()
        self._comp = comp
        return comp

    def filas(self, idx=0):
        comp = self.compartidas()
        with self.zf.open(self.hojas[idx][1]) as f:
            for _, el in ET.iterparse(f, events=('end',)):
                if el.tag != NS + 'row':
                    continue
                fila = []
                for c in el:
                    ref = c.get('r')
                    j = _col(ref) if ref else len(fila)
                    while len(fila) < j:
                        fila.append(None)
                    val = _valor(c, comp)
                    if j < len(fila):
                        fila[j] = val
                    else:
                        fila.append(val)
                el.clear()
                yield fila


def abrir_tabla(libro, hoja=0, prog=None, etiqueta=''):
    """Devuelve (cabecera, generador de filas con el mismo ancho que la cabecera)."""
    it = libro.filas(hoja)
    cab = None
    for fila in it:
        if any(v not in (None, '') for v in fila):
            cab = [('' if v is None else str(v).strip()) for v in fila]
            break
    if cab is None:
        raise ValueError('La hoja "%s" está vacía.' % libro.hojas[hoja][0])
    while cab and cab[-1] == '':
        cab.pop()
    n = len(cab)

    def gen():
        k = 0
        for fila in it:
            if not any(v not in (None, '') for v in fila):
                continue
            if len(fila) < n:
                fila = fila + [None] * (n - len(fila))
            elif len(fila) > n:
                fila = fila[:n]
            k += 1
            if prog and k % 25000 == 0:
                prog('%s: %s filas leídas…' % (etiqueta, format(k, ',')))
            yield fila
    return cab, gen()


def indice_columnas(cab):
    d = {}
    for i, n in enumerate(cab):
        d.setdefault(norm(n), i)
    return d


# ----------------------------------------------------------------------------
# Escritor de Excel y CSV
# ----------------------------------------------------------------------------
_CTRL = re.compile(r'[\x00-\x08\x0b\x0c\x0e-\x1f]')


def _esc(s):
    return (_CTRL.sub('', str(s)).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;'))


def escribir_xlsx(ruta, cabecera, filas, hoja='Hoja1', cols_fecha=(), prog=None):
    H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    NSX = ('xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
           'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"')
    R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
    L = [letras(i) for i in range(len(cabecera))]
    fe = set(cols_fecha)
    with zipfile.ZipFile(ruta, 'w', zipfile.ZIP_DEFLATED, compresslevel=3) as z:
        z.writestr('[Content_Types].xml', H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>')
        z.writestr('_rels/.rels', H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="%sofficeDocument" Target="xl/workbook.xml"/></Relationships>' % R)
        z.writestr('xl/workbook.xml', H + '<workbook %s><sheets><sheet name="%s" sheetId="1" r:id="rId1"/></sheets></workbook>' % (NSX, _esc(hoja)))
        z.writestr('xl/_rels/workbook.xml.rels', H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="%sworksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="%sstyles" Target="styles.xml"/></Relationships>' % (R, R))
        z.writestr('xl/styles.xml', H + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd\\ hh:mm:ss"/><numFmt numFmtId="165" formatCode="yyyy\\-mm\\-dd"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')
        with z.open('xl/worksheets/sheet1.xml', 'w', force_zip64=True) as w:
            def esc_cab(c, ref):
                return '<c r="%s" t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>' % (ref, _esc(c))
            w.write((H + '<worksheet %s><sheetData><row r="1">' % NSX).encode('utf-8'))
            w.write((''.join(esc_cab(c, L[i] + '1') for i, c in enumerate(cabecera)) + '</row>').encode('utf-8'))
            BLOQUE = 5000
            total = len(filas)
            for ini in range(0, total, BLOQUE):
                out = []
                for r in range(ini, min(total, ini + BLOQUE)):
                    f = filas[r]
                    n = r + 2
                    x = ['<row r="%d">' % n]
                    for i, v in enumerate(f):
                        if v is None or v == '':
                            continue
                        ref = L[i] + str(n)
                        if isinstance(v, bool):
                            v = int(v)
                        if isinstance(v, (int, float)):
                            if v != v or v in (float('inf'), float('-inf')):
                                continue
                            if i in fe:
                                est = 2 if float(v).is_integer() else 1
                                x.append('<c r="%s" s="%d"><v>%s</v></c>' % (ref, est, repr(v)))
                            else:
                                x.append('<c r="%s"><v>%s</v></c>' % (ref, repr(v)))
                        else:
                            x.append('<c r="%s" t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>' % (ref, _esc(v)))
                    x.append('</row>')
                    out.append(''.join(x))
                w.write(''.join(out).encode('utf-8'))
                if prog:
                    prog(min(total, ini + BLOQUE), total)
            w.write(b'</sheetData></worksheet>')


def escribir_csv(ruta, cabecera, filas):
    with open(ruta, 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f, lineterminator='\r\n')
        w.writerow(cabecera)
        for fila in filas:
            w.writerow(['' if v is None else v for v in fila])


# ----------------------------------------------------------------------------
# Retención de semanas
# ----------------------------------------------------------------------------
def retener(filas, clave, keep, etiqueta):
    if not keep or keep < 1:
        return filas, {'quitadas': 0, 'semanasQuitadas': [], 'semanasConservadas': None}
    claves = {}
    ks = []
    for f in filas:
        k = clave(f)
        ks.append(k)
        if k is not None:
            claves[k] = 1
    if not claves:
        return filas, {'quitadas': 0, 'semanasQuitadas': [], 'semanasConservadas': None}
    orden = sorted(claves)
    conservar = set(orden[-keep:])
    out = [f for f, k in zip(filas, ks) if k is None or k in conservar]
    return out, {
        'quitadas': len(filas) - len(out),
        'semanasQuitadas': [etiqueta(k) for k in orden if k not in conservar],
        'semanasConservadas': [etiqueta(k) for k in orden if k in conservar],
        'filas': len(out),
    }


def _contar(filas, i):
    m = {}
    for f in filas:
        v = '(vacío)' if f[i] is None else str(f[i])
        m[v] = m.get(v, 0) + 1
    return m


# ----------------------------------------------------------------------------
# STB
# ----------------------------------------------------------------------------
STB_SALIDA = ['FECHA', 'REGION', 'SISTEMA', 'HUB', 'EQUIPO', 'IP', 'FSP', 'ONT-ID', 'Susc', 'SERIE', 'VALOR', 'ESTADO', 'MODELO', 'Est Admin', 'TIPO', 'SUCURSAL', 'SUSCRIPTOR', 'DOMICILIO', 'ENTRE-CALLES', 'COLONIA', 'CELULAR', 'VENDOR', 'TIPO numero', 'tipo L O E', 'EVOLUTION', 'LEGACY', 'tipo L O E', 'EVOLUTION', 'LEGACY', 'Serie ONT']
STB_REGLAS = [
    {'sal': 'FECHA', 'ent': ['status_date', 'fecha_registro'], 'tipo': 'fecha', 'nota': 'fecha del archivo semanal, como número de fecha de Excel'},
    {'sal': 'REGION', 'ent': ['region']}, {'sal': 'SISTEMA', 'ent': ['sistema']}, {'sal': 'HUB', 'ent': ['hub']}, {'sal': 'EQUIPO', 'ent': ['equipo']},
    {'sal': 'Susc', 'ent': ['suscriptor'], 'tipo': 'num', 'nota': 'número de suscriptor'},
    {'sal': 'SERIE', 'ent': ['serie']},
    {'sal': 'ESTADO', 'ent': ['estado_potencia'], 'nota': 'RENOMBRADA: estado_potencia → ESTADO'},
    {'sal': 'MODELO', 'ent': ['modelo']},
    {'sal': 'Est Admin', 'ent': ['estado'], 'nota': 'RENOMBRADA: estado → Est Admin'},
    {'sal': 'Serie ONT', 'ent': ['serie_box'], 'nota': 'RENOMBRADA: serie_box → Serie ONT'},
]
STB_CON_DATOS = ['FECHA', 'REGION', 'SISTEMA', 'HUB', 'EQUIPO', 'Susc', 'SERIE', 'ESTADO', 'MODELO', 'Est Admin', 'Serie ONT']
STB_ESTADOS_OK = ['normal', 'warning', 'critical', 'critical+', 'offline']


def _valor_stb(v, tipo):
    if tipo == 'fecha':
        k = fecha_key(v)
        return serial_de_key(k) if k else None
    if tipo == 'num':
        if isinstance(v, (int, float)):
            return v
        t = texto(v)
        if t is None:
            return None
        s = t.replace(',', '')
        if re.match(r'^-?\d+(\.\d+)?$', s):
            n = float(s)
            return int(n) if n.is_integer() else n
        return t
    return texto(v)


def limpiar_stb(p, prog):
    keep = p.get('keep')
    idx = {}
    for i, n in enumerate(STB_SALIDA):
        idx.setdefault(n, i)
    prog('Leyendo el archivo semanal…')
    lib = Libro(os.path.join(TMP_IN, 'sem.xlsx'))
    cab, filas_in = abrir_tabla(lib, 0, prog, 'Archivo semanal')
    ci = indice_columnas(cab)
    faltan, usa = [], {}
    for r in STB_REGLAS:
        hay = next((n for n in r['ent'] if norm(n) in ci), None)
        if hay is None:
            faltan.append(' / '.join(r['ent']))
        usa[r['sal']] = hay
    if faltan:
        raise ValueError('Al archivo semanal le faltan columnas: ' + ', '.join(faltan) + '.')
    filas = []
    for fila in filas_in:
        out = [None] * len(STB_SALIDA)
        for r in STB_REGLAS:
            v = fila[ci[norm(usa[r['sal']])]]
            if r.get('tipo') == 'fecha' and (v is None or v == ''):
                ult = norm(r['ent'][-1])
                v = fila[ci[ult]] if ult in ci else None
            out[idx[r['sal']]] = _valor_stb(v, r.get('tipo'))
        filas.append(out)
    lib.cerrar()
    iF, iS, iE, iR = idx['FECHA'], idx['SERIE'], idx['ESTADO'], idx['REGION']
    fechas = sorted({f[iF] for f in filas if f[iF] is not None})
    avisos, errores = [], []
    if not fechas:
        raise ValueError('No encontré fechas válidas en el archivo semanal (status_date o fecha_registro).')
    fechas_k = [(EPOCH + dt.timedelta(days=int(s))).isoformat() for s in fechas]
    if len(fechas) > 1:
        avisos.append('El archivo trae %d fechas distintas (%s). Se esperaba una sola.' % (len(fechas), ', '.join(fechas_k)))
    kmax = fechas_k[-1]
    semana, anio = iso_semana(kmax), iso_anio(kmax)
    sin_serie = sum(1 for f in filas if f[iS] is None)
    estados, regiones = _contar(filas, iE), _contar(filas, iR)
    raros = [e for e in estados if str(e).lower() not in STB_ESTADOS_OK]
    if raros:
        avisos.append('Estados de potencia no reconocidos: ' + ', '.join('%s (%d)' % (e, estados[e]) for e in raros) + '.')
    if sin_serie:
        errores.append('%d filas sin SERIE.' % sin_serie)
    series = {f[iS] for f in filas if f[iS]}
    dup = len(filas) - len(series)
    if dup > 0:
        avisos.append('%s filas repiten una serie (%s series distintas en %s filas). Se conservan, como hoy: el reporte cuenta series distintas.' % (format(dup, ','), format(len(series), ','), format(len(filas), ',')))
    # base histórica
    prog('Leyendo la base histórica STB…')
    lib = Libro(os.path.join(TMP_IN, 'prev.xlsx'))
    cab, filas_p = abrir_tabla(lib, 0, prog, 'Base histórica')
    cp = indice_columnas(cab)
    falt = [n for n in STB_CON_DATOS if norm(n) not in cp]
    if falt:
        raise ValueError('A la base histórica le faltan columnas: ' + ', '.join(falt) + '.')
    previas_rows = []
    for fila in filas_p:
        out = [None] * len(STB_SALIDA)
        for n in STB_CON_DATOS:
            tipo = 'fecha' if n == 'FECHA' else 'num' if n == 'Susc' else None
            out[idx[n]] = _valor_stb(fila[cp[norm(n)]], tipo)
        previas_rows.append(out)
    lib.cerrar()
    previas = len(previas_rows)
    fset = set(fechas)
    ya = any(f[iF] in fset for f in previas_rows)
    if ya:
        avisos.append('Esa semana ya estaba en la base histórica, así que no se agregó otra vez: se usan los datos que ya tenía la base.')
        final = previas_rows
    else:
        final = previas_rows + filas

    def clave(f):
        k = fecha_key(f[iF]) if f[iF] is not None else None
        return iso_anio(k) * 100 + iso_semana(k) if k else None
    final, ret = retener(final, clave, keep, lambda k: 'S%d' % (k % 100))
    informe = {
        'tipo': 'stb', 'semana': semana, 'y': anio, 'fechas': fechas_k, 'n': len(filas), 'series': len(series),
        'previas': previas, 'yaEstaba': ya, 'avisos': avisos, 'errores': errores, 'estados': estados, 'regiones': regiones,
        'reglas': [{'sal': r['sal'], 'ent': usa[r['sal']], 'nota': r.get('nota', '')} for r in STB_REGLAS],
        'retencion': ret, 'keep': keep, 'total': len(final),
    }
    salidas = [
        {'clave': 'xlsx', 'nombre': 'STB_S%d_%d.xlsx' % (semana, anio), 'cab': STB_SALIDA, 'filas': final, 'fechas': [0],
         'etiqueta': 'Descargar base histórica actualizada (Excel)'},
        {'clave': 'csv', 'nombre': 'STB_S%d_%d_semana.csv' % (semana, anio), 'cab': STB_SALIDA, 'filas': filas, 'csv': True,
         'etiqueta': 'Descargar solo la semana (CSV)'},
    ]
    resumen = {'semanas': agregar_stb(final, iF, iR, iS, iE)}
    return informe, salidas, resumen


# ----------------------------------------------------------------------------
# Base Consi
# ----------------------------------------------------------------------------
CONSI_ORDEN = ['region', 'sucursal', 'desc_sucursal', 'desctipotra1', 'desctrabajo', 'folio_trabajo', 'suscriptor', 'etiqueta', 'Val', 'Semana', 'Serie', 'Estado', 'nombre', 'telefono_casa', 'telefono_oficina', 'telefono_Megafon', 'telefono_Celular', 'tel_confirmacion', 'ultimo_telefono', 'colonia', 'calle', 'numero_exterior', 'bis', 'entre_calles', 'fecha_regi', 'fecha_aten', 'desctiposerv', 'descservicio', 'tipo_contrato', 'estado2', 'tipo_cuadrilla', 'cuadrilla', 'llamada', 'datos_tecnicos_equipo', 'ctc_hub', 'ruta', 'troncal_distribucion', 'puerto', 'desctrabajodef', 'desc_subdefinitivo', 'modelo_equipo', 'sector', 'usuario', 'problema', 'definitivo_esp', 'reporte1', 'causa_cancelacion', 'validacion', 'nivel_socioeconomico', 'Visitado', 'Visitas', 'Vendedor', 'nombre_vendedor', 'desbloqueo_definitivos', 'queja_mal_ingresada', 'motivo_desbloqueo', 'observaciones', 'tipificacion', 'tipo_visita_str', 'segmento', 'riesgo']
CONSI_RENOMBRAR = [['SERIE', 'Serie'], ['ESTADO', 'Estado'], ['fecha_registro', 'fecha_regi'], ['fecha_atencion', 'fecha_aten']]
CONSI_QUITAR = ['desc_clase_tipo_suscriptor', 'origen_venta', 'tipo_de_cliente', 'tipo_colonia', 'es_tipo']
CONSI_FECHAS = ['fecha_regi', 'fecha_aten']


def limpiar_consi(p, prog):
    keep = p.get('keep')
    avisos, errores = [], []
    orden = CONSI_ORDEN
    lib = Libro(os.path.join(TMP_IN, 'sem.xlsx'))
    hojas = lib.hojas
    if len(hojas) < 2:
        raise ValueError('El archivo semanal trae %d pestaña(s) y se esperaban 2 (quejas e instalaciones).' % len(hojas))
    usar = hojas[:2]
    tablas = []
    for h in range(2):
        prog('Leyendo la pestaña “%s”…' % usar[h][0])
        cab, gen = abrir_tabla(lib, h, prog, usar[h][0])
        tablas.append((cab, list(gen)))
    lib.cerrar()
    n0, n1 = tablas[0][0], tablas[1][0]
    if len(n0) != len(n1):
        raise ValueError('Las pestañas no tienen el mismo número de columnas (%s: %d, %s: %d).' % (usar[0][0], len(n0), usar[1][0], len(n1)))
    dif = ['columna %d: “%s” ≠ “%s”' % (i + 1, a, b) for i, (a, b) in enumerate(zip(n0, n1)) if norm(a) != norm(b)]
    if dif:
        raise ValueError('Las pestañas no tienen los mismos encabezados: ' + '; '.join(dif[:5]) + '.')
    nombres_ori = n0
    ren = {norm(a): b for a, b in CONSI_RENOMBRAR}
    quitar = {norm(q) for q in CONSI_QUITAR}
    enc_quitar = [q for q in CONSI_QUITAR if any(norm(n) == norm(q) for n in nombres_ori)]
    enc_ren = [r for r in CONSI_RENOMBRAR if any(norm(n) == norm(r[0]) for n in nombres_ori)]
    faltan_q = [q for q in CONSI_QUITAR if q not in enc_quitar]
    faltan_r = [r[0] for r in CONSI_RENOMBRAR if r not in enc_ren]
    if faltan_r:
        avisos.append('No encontré estas columnas para renombrar: ' + ', '.join(faltan_r) + '.')
    if faltan_q:
        avisos.append('No encontré estas columnas para quitar (puede ser normal): ' + ', '.join(faltan_q) + '.')
    mapa = {}
    for i, n in enumerate(nombres_ori):
        if norm(n) in quitar:
            continue
        mapa[norm(ren.get(norm(n), n))] = i
    falta = [c for c in orden if c not in ('Val', 'Semana') and norm(c) not in mapa]
    if falta:
        raise ValueError('Falta(n) columna(s) que el orden del script necesita: ' + ', '.join(falta) + '.')
    ord_norm = {norm(c) for c in orden}
    sobran = [nombres_ori[i] for k, i in mapa.items() if k not in ord_norm]
    if sobran:
        avisos.append('Columnas que traía el archivo y no están en el orden final (se descartan): ' + ', '.join(sobran) + '.')
    iFr, iFa = orden.index('fecha_regi'), orden.index('fecha_aten')
    iFr_src = mapa[norm('fecha_regi')]
    min_k = max_k = None
    for cab, filas in tablas:
        for fila in filas:
            k = fecha_key(fila[iFr_src])
            if k:
                if max_k is None or k > max_k:
                    max_k = k
                if min_k is None or k < min_k:
                    min_k = k
    if not max_k:
        raise ValueError('No encontré fechas válidas en fecha_registro.')
    sem_auto, anio = iso_semana(max_k), iso_anio(max_k)
    semana = p.get('num')
    if semana is None:
        semana = sem_auto
    elif semana != sem_auto:
        avisos.append('Indicaste la semana %d, pero la fecha de registro más reciente del archivo (%s) corresponde a la semana %d.' % (semana, max_k, sem_auto))
    lunes = lunes_de(anio, semana)
    domingo = sumar_dias(lunes, 6)
    igualar, blanquear = p.get('igualar', True), p.get('blanquear', True)
    prog('Armando las filas…')
    filas_n = []
    cambiadas = espacios = fuera = 0
    dist, folios = {}, {}
    dias_reg, dias_aten = [0] * 7, [0] * 7
    iS_val, iS_sem = orden.index('Val'), orden.index('Semana')
    i_dt, i_fo = orden.index('desctrabajo'), orden.index('folio_trabajo')
    cols_src = [None if c in ('Val', 'Semana') else mapa[norm(c)] for c in orden]
    for cab, filas in tablas:
        for fila in filas:
            out = [None] * len(orden)
            for j, s in enumerate(cols_src):
                if s is None:
                    out[j] = 'si' if j == iS_val else semana
                    continue
                v = fila[s]
                if v is None or v == '':
                    v = None
                elif blanquear and isinstance(v, str) and v.strip() == '':
                    v = None
                    espacios += 1
                out[j] = v
            k_orig_a = fecha_key(out[iFa])
            if igualar:
                if not _igual(out[iFa], out[iFr]):
                    cambiadas += 1
                out[iFa] = out[iFr]
            kf = fecha_key(out[iFr])
            if kf and (kf < lunes or kf > domingo):
                fuera += 1
            if kf and lunes <= kf <= domingo:
                dias_reg[dt.date.fromisoformat(kf).weekday()] += 1
                if k_orig_a:
                    dias_aten[dt.date.fromisoformat(k_orig_a).weekday()] += 1
            filas_n.append(out)
            t = str(out[i_dt] if out[i_dt] else '(vacío)').strip()
            dist[t] = dist.get(t, 0) + 1
            fo = str(out[i_fo] or '')
            if fo:
                folios[fo] = folios.get(fo, 0) + 1
    dup_f = sum(v - 1 for v in folios.values() if v > 1)
    resto = sum(dias_reg[:6]) / 6.0
    if igualar and dias_reg[6] > 1.6 * resto and resto > 0:
        avisos.append('El domingo concentra %s filas por fecha de registro, más de 1.6 veces el promedio de los otros días (%s). Revisa que sea correcto.' % (format(dias_reg[6], ','), format(round(resto), ',')))
    if fuera:
        avisos.append('%s filas tienen fecha de registro fuera de la semana %d (%s al %s). Puede ser normal si el reporte incluye registros anteriores.' % (format(fuera, ','), semana, lunes, domingo))
    base, previas = filas_n, 0
    if p.get('tiene_prev'):
        prog('Leyendo la Base Consi anterior…')
        lib = Libro(os.path.join(TMP_IN, 'prev.xlsx'))
        cab, gen = abrir_tabla(lib, 0, prog, 'Base Consi anterior')
        mp = indice_columnas(cab)
        fp = [c for c in orden if norm(c) not in mp]
        if fp:
            raise ValueError('A la Base Consi anterior le faltan columnas: ' + ', '.join(fp) + '.')
        pos = [mp[norm(c)] for c in orden]
        prev_f = []
        for fila in gen:
            prev_f.append([None if (fila[i] is None or fila[i] == '') else fila[i] for i in pos])
        lib.cerrar()
        previas = len(prev_f)
        if any(f[iS_sem] is not None and _igual(f[iS_sem], semana) for f in prev_f):
            avisos.append('Ojo: la Base Consi anterior ya tiene filas de la semana %d; si la usas, esa semana quedaría duplicada.' % semana)
        base = prev_f + filas_n

    def num_sem(f):
        v = f[iS_sem]
        try:
            return float(v) if v is not None else None
        except (TypeError, ValueError):
            return None
    todas = [num_sem(f) for f in base]
    vistas = [v for v in todas if v is not None]
    cruza = any(v >= 45 for v in vistas) and any(v <= 8 for v in vistas)

    def clave(f):
        v = num_sem(f)
        if v is None:
            return None
        return v + 100 if (cruza and v <= 8) else v
    base, ret = retener(base, clave, keep, lambda k: 'S%d' % (int(k) - 100 if k >= 100 else int(k)))
    informe = {
        'tipo': 'consi', 'semana': semana, 'semAuto': sem_auto, 'y': anio, 'minK': min_k, 'maxK': max_k, 'lunes': lunes, 'domingo': domingo,
        'hojas': [{'n': usar[i][0], 'filas': len(tablas[i][1]), 'cols': len(tablas[i][0])} for i in range(2)],
        'encRen': enc_ren, 'encQuit': enc_quitar, 'nCols': len(orden), 'dist': dist, 'dupF': dup_f,
        'cambiadasFecha': cambiadas, 'espacios': espacios, 'usarFecha': igualar, 'blanq': blanquear,
        'diasReg': dias_reg, 'diasAten': dias_aten, 'previas': previas, 'n': len(filas_n), 'avisos': avisos, 'errores': errores,
        'retencion': ret, 'keep': keep, 'total': len(base),
    }
    fechas = [orden.index(c) for c in CONSI_FECHAS]
    salidas = [
        {'clave': 'xlsx', 'nombre': 'Base_Consi_S%d_%d.xlsx' % (semana, anio), 'cab': orden, 'filas': base, 'fechas': fechas,
         'etiqueta': 'Descargar Base Consi completa (Excel)'},
        {'clave': 'sem', 'nombre': 'Semana_%d_ONTs_limpia.xlsx' % semana, 'cab': orden, 'filas': filas_n, 'fechas': fechas,
         'etiqueta': 'Descargar solo la semana (Excel)'},
    ]
    i_r, i_t, i_d, i_v = orden.index('region'), orden.index('desctrabajo'), orden.index('desctrabajodef'), orden.index('Val')
    grupos = {}
    for f in base:
        k = fecha_key(f[iFr]) or fecha_key(f[iFa])
        if not k:
            continue
        try:
            sv = int(float(f[iS_sem]))
        except (TypeError, ValueError):
            sv = None
        clave = (k, sv, str(f[i_r] if f[i_r] is not None else ''), norm_js(f[i_t]), str(f[i_d] if f[i_d] is not None else '').strip(), str(f[i_v] if f[i_v] is not None else ''))
        grupos[clave] = grupos.get(clave, 0) + 1
    resumen = {'grupos': [list(k) + [n] for k, n in grupos.items()]}
    return informe, salidas, resumen


# ----------------------------------------------------------------------------
# RP
# ----------------------------------------------------------------------------
RP_SALIDA = ['FECHA', 'REGION', 'SISTEMA', 'HUB', 'EQUIPO', 'IP', 'FSP', 'ONT-ID', 'SERIE', 'VALOR', 'ESTADO', 'MODELO', 'TIPO', 'SUCURSAL', 'SUSCRIPTOR', 'DOMICILIO', 'ENTRE-CALLES', 'COLONIA', 'CELULAR', 'VENDOR', 'estado admin', 'TIPO numero', 'tipo L O E', 'EVOLUTION', 'LEGACY']
RP_N_ENTRADA = 22
RP_ALT = [['ESTATUS ADMIN', 'estado admin'], ['extra_1', 'TIPO numero']]
RP_PII = ['SUSCRIPTOR', 'DOMICILIO', 'ENTRE-CALLES', 'COLONIA', 'CELULAR']
RP_LEGACY_SEMILLA = ['10.0.188.10', '10.0.188.2', '10.1.74.178', '10.1.74.179', '10.1.75.202', '10.1.76.10', '10.1.76.18', '172.31.104.69', '172.31.104.71', '172.31.144.68', '172.31.182.1', '172.31.182.17', '172.31.182.18', '172.31.182.2', '172.31.182.3', '172.31.220.65', '172.31.220.66', '172.31.220.70', '172.31.220.71', '172.31.220.72', '172.31.57.71', '172.31.57.75', '172.31.57.81', '172.31.57.82', '172.31.92.78']


def _etq_region(v):
    t = str(v or '').strip()
    return t[:1].upper() + t[1:].lower() if t else t


def agregar_ont(base, iF, iR, iE, iV, iAdm):
    sem = {}
    memo = {}
    for f in base:
        e = norm_js(f[iE])
        col = 'warning' if e == 'warning' else 'critical' if e == 'critical' else 'cp' if e == 'critical+' else None
        if not col:
            continue
        v = f[iF]
        k = memo.get(v)
        if k is None:
            k = memo[v] = fecha_key(v) or ''
        if not k:
            continue
        y, w = iso_anio(k), iso_semana(k)
        i = '%d-%d' % (y, w)
        s = sem.get(i)
        if s is None:
            s = sem[i] = {'y': y, 'w': w, 'id': i, 'fin': k, 'total': 0, 'warning': 0, 'critical': 0, 'cp': 0, 'huawei': 0, 'zte': 0, 'nokia': 0, 'reg': {}, 'adm': {}}
        if k > s['fin']:
            s['fin'] = k
        s['total'] += 1
        s[col] += 1
        ven = norm_js(f[iV])
        if ven in ('huawei', 'zte', 'nokia'):
            s[ven] += 1
        g = label_region(f[iR])
        s['reg'][g] = s['reg'].get(g, 0) + 1
        a = (str(f[iAdm]).strip().upper() if f[iAdm] is not None else '') or 'SIN'
        s['adm'][a] = s['adm'].get(a, 0) + 1
    return sem


def agregar_stb(filas, iF, iR, iS, iE):
    sem = {}
    memo = {}
    mapa = {'normal': 'normal', 'warning': 'warning', 'critical': 'critical', 'critical+': 'cp'}
    nuevo = lambda: {'all': set(), 'normal': set(), 'warning': set(), 'critical': set(), 'cp': set()}
    for f in filas:
        v = f[iF]
        k = memo.get(v)
        if k is None:
            k = memo[v] = fecha_key(v) or ''
        if not k:
            continue
        e = mapa.get(norm_js(f[iE]))
        if not e:
            continue
        serie = str(f[iS]).strip() if f[iS] is not None else ''
        if not serie:
            continue
        y, w = iso_anio(k), iso_semana(k)
        i = '%d-%d' % (y, w)
        s = sem.get(i)
        if s is None:
            s = sem[i] = {'y': y, 'w': w, 'id': i, 'fin': k, 't': nuevo(), 'reg': {}}
        if k > s['fin']:
            s['fin'] = k
        s['t']['all'].add(serie)
        s['t'][e].add(serie)
        g = label_region(f[iR])
        r = s['reg'].get(g)
        if r is None:
            r = s['reg'][g] = nuevo()
        r['all'].add(serie)
        r[e].add(serie)
    out = {}
    for i, s in sem.items():
        c = lambda r: {'total': len(r['all']), 'normal': len(r['normal']), 'warning': len(r['warning']), 'critical': len(r['critical']), 'cp': len(r['cp'])}
        d = {'y': s['y'], 'w': s['w'], 'id': i, 'fin': s['fin']}
        d.update(c(s['t']))
        d['reg'] = {g: c(r) for g, r in s['reg'].items()}
        out[i] = d
    return out


def limpiar_rp(p, prog):
    keep = p.get('keep')
    avisos, errores = [], []
    sal = RP_SALIDA
    if not p.get('tiene_prev'):
        raise ValueError('Falta el archivo RP (el que ya tienes con las semanas anteriores).')
    iIP, iEq, iW, iY, iF, iE = sal.index('IP'), sal.index('EQUIPO'), sal.index('tipo L O E'), sal.index('LEGACY'), 0, sal.index('ESTADO')
    iV = sal.index('VENDOR')
    prog('Revisando las columnas del archivo semanal…')
    lib = Libro(os.path.join(TMP_IN, 'sem.xlsx'))
    cab, gen = abrir_tabla(lib, 0, prog, 'no_offlines')
    if len(cab) < RP_N_ENTRADA:
        raise ValueError('El archivo semanal trae %d columnas y se esperaban %d (hasta la columna V).' % (len(cab), RP_N_ENTRADA))
    extras = len(cab) - RP_N_ENTRADA
    if extras:
        avisos.append('El archivo semanal trae %d columna(s) después de la V; no se usan: %s.' % (extras, ', '.join(cab[RP_N_ENTRADA:])))
    desajustes, renombres = [], []
    for i in range(RP_N_ENTRADA):
        esperado, real = sal[i], cab[i]
        if norm(real) == norm(esperado):
            continue
        if any(norm(a[1]) == norm(esperado) and norm(a[0]) == norm(real) for a in RP_ALT):
            renombres.append('%s: %s → %s' % (letras(i), real, esperado))
        else:
            desajustes.append('columna %s: llegó “%s” y se esperaba “%s”' % (letras(i), real, esperado))
    if desajustes:
        raise ValueError('Las columnas del archivo semanal no coinciden con las del archivo RP: ' + '; '.join(desajustes) + '.')
    semanal = [fila[:RP_N_ENTRADA] for fila in gen]
    lib.cerrar()
    n = len(semanal)
    legacy = {x.strip() for x in re.split(r'[\s,;]+', p.get('legacy') or '') if x.strip()}
    pii_idx = [sal.index(c) for c in RP_PII] if p.get('pii', True) else []
    prog('Leyendo el archivo RP anterior (puede tardar)…')
    lib = Libro(os.path.join(TMP_IN, 'prev.xlsx'))
    cab_p, gen_p = abrir_tabla(lib, 0, prog, 'Archivo RP')
    cp = indice_columnas(cab_p)
    falt = [c for c in sal if norm(c) not in cp]
    if falt:
        raise ValueError('Al archivo RP anterior le faltan columnas: ' + ', '.join(falt) + '.')
    pos = [cp[norm(c)] for c in sal]
    prev_rows = []
    ips_prev = {}
    for fila in gen_p:
        f = [None if (fila[i] is None or fila[i] == '') else fila[i] for i in pos]
        prev_rows.append(f)
        ip = str(f[iIP]).strip() if f[iIP] is not None else ''
        if ip not in ips_prev:
            ips_prev[ip] = f[iEq]
        if str(f[iW] or '').strip().upper() == 'LEGACY':
            legacy.add(ip)
    lib.cerrar()
    previas = len(prev_rows)
    memo = {}

    def kf(v):
        k = memo.get(v)
        if k is None:
            k = memo[v] = fecha_key(v) or ''
        return k or None
    fechas_prev = {kf(f[iF]) for f in prev_rows} - {None}
    prog('Armando las filas nuevas…')
    filas = []
    nuevas_olt = {}
    conteo = {'EVOLUTION': 0, 'LEGACY': 0}
    estados, vendors, regiones = {}, {}, {}
    adm_vacio = 0
    fechas_set = set()
    iR, iAdm = sal.index('REGION'), sal.index('estado admin')
    for fila in semanal:
        f = [None if (v is None or v == '') else v for v in fila] + [None] * (len(sal) - RP_N_ENTRADA)
        for j in pii_idx:
            f[j] = None
        ip = str(f[iIP]).strip() if f[iIP] is not None else ''
        es_leg = ip in legacy
        f[iW] = 'LEGACY' if es_leg else 'EVOLUTION'
        f[iY] = ip if es_leg else 0
        conteo[f[iW]] += 1
        if ip not in ips_prev and ip not in nuevas_olt:
            nuevas_olt[ip] = str(f[iEq] or '')
        st = str(f[iE] if f[iE] is not None else '').strip().lower() or '(vacío)'
        estados[st] = estados.get(st, 0) + 1
        vd = str(f[iV] or '(vacío)').strip()
        vendors[vd] = vendors.get(vd, 0) + 1
        rg = _etq_region(f[iR] or '')
        regiones[rg] = regiones.get(rg, 0) + 1
        if f[iAdm] is None:
            adm_vacio += 1
        k = kf(f[iF])
        if k:
            fechas_set.add(k)
        filas.append(f)
    if not fechas_set:
        raise ValueError('No encontré fechas válidas en la columna FECHA.')
    fechas_ord = sorted(fechas_set)
    kmax = fechas_ord[-1]
    if len(fechas_ord) > 1:
        avisos.append('El archivo trae %d fechas distintas (%s). Se esperaba una sola.' % (len(fechas_ord), ', '.join(fechas_ord)))
    if estados.get('offline'):
        avisos.append('El archivo trae %s filas offline, pero debería ser “no_offlines”. Revísalo.' % format(estados['offline'], ','))
    raros = [e for e in estados if e not in ('warning', 'critical', 'critical+', 'offline')]
    if raros:
        avisos.append('Estados no reconocidos: ' + ', '.join('%s (%d)' % (e, estados[e]) for e in raros) + '.')
    ya_fechas = [k for k in fechas_ord if k in fechas_prev]
    nuevas_fechas = [k for k in fechas_ord if k not in fechas_prev]
    cuenta_prev, cuenta_new = {}, {}
    for f in prev_rows:
        k = kf(f[iF])
        if k:
            cuenta_prev[k] = cuenta_prev.get(k, 0) + 1
    for f in filas:
        k = kf(f[iF])
        if k:
            cuenta_new[k] = cuenta_new.get(k, 0) + 1
    for k in ya_fechas:
        if cuenta_prev.get(k) != cuenta_new.get(k):
            avisos.append('El RP ya tiene la fecha %s con %s filas y el no_offlines trae %s. No se pegó; si el no_offlines es más nuevo, quita esa fecha del RP y vuelve a correr.' % (k, format(cuenta_prev.get(k, 0), ','), format(cuenta_new.get(k, 0), ',')))
    agregadas = [f for f in filas if kf(f[iF]) and kf(f[iF]) not in fechas_prev]
    if nuevas_olt:
        lst = list(nuevas_olt.items())
        avisos.append('%d OLT(s) no estaban en el archivo anterior y se marcaron como EVOLUTION: %s%s. Si alguna es LEGACY, agrégala a la lista y vuelve a limpiar.' % (
            len(lst), '; '.join('%s (%s)' % (a, b) for a, b in lst[:8]), '…' if len(lst) > 8 else ''))
    semana, anio = iso_semana(kmax), iso_anio(kmax)
    base = prev_rows + agregadas if agregadas else prev_rows

    def clave(f):
        k = kf(f[iF])
        return iso_anio(k) * 100 + iso_semana(k) if k else None
    base, ret = retener(base, clave, keep, lambda k: 'S%d' % (k % 100))
    agg = agregar_ont(base, iF, iR, iE, iV, iAdm)
    sem_r = sorted(({k: v for k, v in x.items() if k not in ('reg', 'adm')} for x in agg.values()), key=lambda x: (x['y'], x['w']))
    informe = {
        'tipo': 'rp', 'semana': semana, 'y': anio, 'fechas': fechas_ord, 'n': n, 'previas': previas, 'agregadas': len(agregadas),
        'yaFechas': ya_fechas, 'nuevasFechas': nuevas_fechas, 'estados': estados, 'vendors': vendors, 'regiones': regiones,
        'admVacio': adm_vacio, 'conteoTipo': conteo, 'legacyN': len(legacy), 'nuevasOlt': len(nuevas_olt),
        'renombres': renombres, 'extras': extras, 'piiOff': bool(pii_idx), 'avisos': avisos, 'errores': errores,
        'retencion': ret, 'keep': keep, 'total': len(base), 'semR': sem_r,
    }
    salidas = []
    if agregadas:
        salidas = [
            {'clave': 'xlsx', 'nombre': 'RP_S%d_%d.xlsx' % (semana, anio), 'cab': sal, 'filas': base, 'fechas': [0], 'etiqueta': 'Descargar RP actualizado (Excel)'},
            {'clave': 'sem', 'nombre': 'Semana_%d_RP_limpia.xlsx' % semana, 'cab': sal, 'filas': agregadas, 'fechas': [0], 'etiqueta': 'Descargar solo la semana (Excel)'},
            {'clave': 'csv', 'nombre': 'Semana_%d_RP_limpia.csv' % semana, 'cab': sal, 'filas': agregadas, 'csv': True, 'etiqueta': 'Descargar solo la semana (CSV)'},
        ]
    resumen = {'semanas': agg}
    return informe, salidas, resumen


# ----------------------------------------------------------------------------
# Trabajo en segundo plano
# ----------------------------------------------------------------------------
_lock = threading.Lock()
_E = {'ocupado': False, 'msg': '', 'listo': False, 'error': None, 'informe': None, 'archivos': [], 'tipo': None}
LIMPIADORES = {'stb': limpiar_stb, 'consi': limpiar_consi, 'rp': limpiar_rp}


def _set(**kw):
    with _lock:
        _E.update(kw)


def estado():
    with _lock:
        return dict(_E)


def reiniciar():
    with _lock:
        if _E['ocupado']:
            return False
    for d in (TMP_IN, TMP_OUT):
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(d, exist_ok=True)
    _set(msg='', listo=False, error=None, informe=None, archivos=[], tipo=None)
    return True


def guardar_entrada(rol, lector, longitud):
    if rol not in ('sem', 'prev'):
        raise ValueError('Archivo no válido.')
    os.makedirs(TMP_IN, exist_ok=True)
    ruta = os.path.join(TMP_IN, rol + '.xlsx')
    resta = longitud
    with open(ruta, 'wb') as f:
        while resta > 0:
            b = lector.read(min(1 << 20, resta))
            if not b:
                break
            f.write(b)
            resta -= len(b)
    if resta > 0 or not zipfile.is_zipfile(ruta):
        raise ValueError('El archivo no es un Excel .xlsx válido (o llegó incompleto).')
    return os.path.getsize(ruta)


def guardar_resumen(tipo, informe, resumen):
    """Guarda lo que necesitan los reportes y suma las semanas al historial (reemplaza 'guardar para el equipo')."""
    os.makedirs(HIST, exist_ok=True)
    resumen = dict(resumen)
    resumen.update({'tipo': tipo, 'semana': informe.get('semana'), 'y': informe.get('y'),
                    'generado': dt.datetime.now().isoformat(timespec='seconds')})
    with open(os.path.join(HIST, 'resumen_%s.json' % tipo), 'w', encoding='utf-8') as f:
        json.dump(resumen, f, ensure_ascii=False)
    if tipo in ('rp', 'stb'):
        ruta = os.path.join(HIST, 'historial_%s.json' % ('ont' if tipo == 'rp' else 'stb'))
        try:
            with open(ruta, encoding='utf-8') as f:
                h = json.load(f)
        except (OSError, ValueError):
            h = {}
        campos = ('y', 'w', 'total', 'warning', 'critical', 'cp') + (('huawei', 'zte', 'nokia') if tipo == 'rp' else ('normal',))
        for i, x in resumen['semanas'].items():
            h[i] = {k: x[k] for k in campos}
        with open(ruta, 'w', encoding='utf-8') as f:
            json.dump(h, f, ensure_ascii=False)


def datos_reporte(tipo):
    if tipo not in ('consi', 'rp', 'stb'):
        raise ValueError('Tipo no válido.')
    try:
        with open(os.path.join(HIST, 'resumen_%s.json' % tipo), encoding='utf-8') as f:
            r = json.load(f)
    except (OSError, ValueError):
        raise ValueError('Todavía no hay datos: primero haz la limpieza de ese archivo.')
    h = {}
    if tipo in ('rp', 'stb'):
        try:
            with open(os.path.join(HIST, 'historial_%s.json' % ('ont' if tipo == 'rp' else 'stb')), encoding='utf-8') as f:
                h = json.load(f)
        except (OSError, ValueError):
            h = {}
    return {'resumen': r, 'historial': h}


def _trabajo(tipo, params):
    try:
        prog = lambda m: _set(msg=m)
        informe, salidas, resumen = LIMPIADORES[tipo](params, prog)
        guardar_resumen(tipo, informe, resumen)
        archivos = []
        for s in salidas:
            _set(msg='Generando %s…' % s['nombre'])
            ruta = os.path.join(TMP_OUT, s['nombre'])
            if s.get('csv'):
                escribir_csv(ruta, s['cab'], s['filas'])
            else:
                escribir_xlsx(ruta, s['cab'], s['filas'], cols_fecha=s.get('fechas', ()),
                              prog=lambda a, b, nom=s['nombre']: _set(msg='Generando %s… %d%%' % (nom, a * 100 // max(b, 1))))
            archivos.append({'clave': s['clave'], 'nombre': s['nombre'], 'etiqueta': s['etiqueta'], 'bytes': os.path.getsize(ruta)})
        _set(informe=informe, archivos=archivos, listo=True, ocupado=False, msg='Listo')
    except Exception as ex:  # noqa: BLE001
        traceback.print_exc()
        _set(error=str(ex) or ex.__class__.__name__, ocupado=False, listo=False, msg='')


def iniciar(tipo, params):
    if tipo not in LIMPIADORES:
        raise ValueError('Tipo de limpieza no válido.')
    with _lock:
        if _E['ocupado']:
            raise ValueError('Ya hay una limpieza en curso.')
        _E.update(ocupado=True, listo=False, error=None, informe=None, archivos=[], tipo=tipo, msg='Iniciando…')
    shutil.rmtree(TMP_OUT, ignore_errors=True)
    os.makedirs(TMP_OUT, exist_ok=True)
    if not os.path.isfile(os.path.join(TMP_IN, 'sem.xlsx')):
        _set(ocupado=False)
        raise ValueError('Primero sube el archivo semanal.')
    params['tiene_prev'] = os.path.isfile(os.path.join(TMP_IN, 'prev.xlsx'))
    if tipo == 'stb' and not params['tiene_prev']:
        _set(ocupado=False)
        raise ValueError('Falta la base histórica STB (el archivo con todas las semanas anteriores).')
    threading.Thread(target=_trabajo, args=(tipo, params), daemon=True).start()


def ruta_descarga(nombre):
    nombre = os.path.basename(nombre)
    r = os.path.join(TMP_OUT, nombre)
    return r if os.path.isfile(r) else None
