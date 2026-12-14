"""Lee los números de una captura (Power BI, etc.) con la API de Claude y los devuelve como JSON.
La clave se guarda en el archivo clave_api.txt (junto a servidor.py) o en la variable ANTHROPIC_API_KEY.
La clave nunca llega al navegador."""
import json
import os
import re
import urllib.error
import urllib.request

CARPETA = os.path.dirname(os.path.abspath(__file__))
MODELO = 'claude-sonnet-5-5'
URL = 'https://api.anthropic.com/v1/messages'

PROMPTS = {
    'sat': (
        'La imagen es una captura de Power BI con tres bloques: "Saturacion DS", "Saturacion US" y '
        '"Problemas SNR en Upstream". Cada bloque tiene una gráfica de área con una etiqueta numérica por semana '
        '(eje X con números de semana y el año debajo) y una gráfica de barras horizontales con el total por región. '
        'Devuelve SOLO un JSON, sin texto adicional, con esta forma exacta:\n'
        '{"anio": 2026, "semanas": [42,43,44,45,46,47], '
        '"ds": {"serie": [..], "regiones": {"Occidente": 103, ...}}, '
        '"us": {"serie": [..], "regiones": {...}}, '
        '"snr": {"serie": [..], "regiones": {...}}}\n'
        'Reglas: "serie" tiene un número por semana, en el mismo orden que "semanas"; los números con coma de miles '
        'se escriben sin coma (1,290 -> 1290); las regiones van en el orden en que aparecen, de mayor a menor, '
        'con el nombre tal como se lee; no inventes datos: si un número no se alcanza a leer, usa null.'
    ),
}


def clave():
    k = os.environ.get('ANTHROPIC_API_KEY', '').strip()
    ruta = os.path.join(CARPETA, 'clave_api.txt')
    if not k and os.path.isfile(ruta):
        with open(ruta, encoding='utf-8-sig') as f:
            k = f.read().strip()
    return k


def leer(tipo, b64, media):
    if tipo not in PROMPTS:
        raise ValueError('Este reporte todavía no tiene lectura automática.')
    k = clave()
    if not k:
        raise ValueError('Falta la clave de la API. Crea el archivo clave_api.txt junto a servidor.py con tu clave de Anthropic y reinicia el portal.')
    if media not in ('image/png', 'image/jpeg', 'image/webp', 'image/gif'):
        media = 'image/png'
    cuerpo = json.dumps({
        'model': MODELO, 'max_tokens': 2000,
        'messages': [{'role': 'user', 'content': [
            {'type': 'image', 'source': {'type': 'base64', 'media_type': media, 'data': b64}},
            {'type': 'text', 'text': PROMPTS[tipo]}]}],
    }).encode('utf-8')
    req = urllib.request.Request(URL, data=cuerpo, method='POST', headers={
        'x-api-key': k, 'anthropic-version': '2023-06-01', 'content-type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            resp = json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        if e.code == 401:
            raise ValueError('La clave de la API no es válida.')
        detalle = ''
        try:
            detalle = json.loads(e.read().decode('utf-8')).get('error', {}).get('message', '')
        except Exception:  # noqa: BLE001
            pass
        raise ValueError('La API respondió con error %d. %s' % (e.code, detalle))
    except urllib.error.URLError as e:
        raise ValueError('No se pudo conectar con la API (¿hay internet o proxy en esta PC?): %s' % e.reason)
    texto = ''.join(b.get('text', '') for b in resp.get('content', []) if b.get('type') == 'text')
    m = re.search(r'\{.*\}', texto, re.S)
    if not m:
        raise ValueError('La API no devolvió datos legibles. Intenta con una captura más nítida.')
    return json.loads(m.group(0))
