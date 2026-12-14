/* Limpieza de archivos: STB, Base Consi y RP. El trabajo lo hace el servidor (limpieza.py). */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
  var fmt = function (n) { return n == null ? '' : Number(n).toLocaleString('es-MX'); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var fecha = function (k) { if (!k) return ''; var p = k.split('-'); return +p[2] + ' ' + MES[+p[1] - 1] + ' ' + p[0]; };
  var corta = function (k) { if (!k) return ''; var p = k.split('-'); return +p[2] + ' ' + MES[+p[1] - 1]; };

  var TIPOS = {
    stb: {
      titulo: 'Limpieza STB',
      desc: 'Toma el archivo “Semana NN” y tu base histórica STB. Pasa las columnas a su lugar, renombra tres y agrega la semana al final de la base. Si esa semana ya estaba, no la repite.',
      sem: 'Archivo semanal (“Semana NN”)', prev: 'Base histórica STB', prevObl: true, keep: ''
    },
    consi: {
      titulo: 'Limpieza Base Consi',
      desc: 'Toma el archivo de ONT’s (2 pestañas: quejas e instalaciones). Verifica que los encabezados sean iguales, junta las pestañas, agrega Val y Semana, renombra, quita columnas y deja las 61 en el orden del script.',
      sem: 'Archivo semanal de ONT’s (2 pestañas)', prev: 'Base Consi anterior', prevObl: false, keep: '3'
    },
    rp: {
      titulo: 'Limpieza RP',
      desc: 'Toma el no_offlines de la semana y tu archivo RP. Verifica las columnas hasta la V; si el RP no tiene esa fecha, pega las filas al final. Calcula “tipo L O E”, “EVOLUTION” y “LEGACY”.',
      sem: 'no_offlines de la semana', prev: 'Archivo RP actual', prevObl: true, keep: '3'
    }
  };
  var tipo = null, timer = null, legacyTxt = null;

  function campoArchivo(id, etiqueta, nota) {
    return '<label class="campo"><span>' + etiqueta + (nota ? ' <em>' + nota + '</em>' : '') + '</span><input type="file" id="' + id + '" accept=".xlsx,.xlsm"></label>';
  }
  function chk(id, texto, on) { return '<label class="chk"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '> <span>' + texto + '</span></label>'; }

  function abrir(t) {
    tipo = t; var c = TIPOS[t];
    clearInterval(timer);
    $('titulo').textContent = c.titulo; $('sub').textContent = '';
    $('h-archivos').innerHTML = campoArchivo('h-sem', c.sem) + campoArchivo('h-prev', c.prev, c.prevObl ? '' : '(opcional)');
    var o = '<div class="fila"><label class="campo"><span>Conservar últimas</span><input type="number" id="h-keep" min="1" max="60" value="' + c.keep + '" placeholder="todas"></label>';
    if (t === 'consi') o += '<label class="campo"><span>Semana <em>(auto)</em></span><input type="number" id="h-num" min="1" max="53" placeholder="auto"></label>';
    o += '</div>';
    if (t === 'consi') o += chk('h-igualar', 'Usar la fecha de registro como fecha de atención', true) + chk('h-blanq', 'Dejar vacías las celdas con solo espacios', true);
    if (t === 'rp') o += chk('h-pii', 'Dejar vacíos los datos personales (suscriptor, domicilio, colonia, celular)', true) +
      '<details><summary>OLTs LEGACY (lista de IP)</summary><label class="campo"><textarea id="h-legacy" spellcheck="false"></textarea></label></details>';
    $('h-opc').innerHTML = o;
    $('h-desc').textContent = c.desc;
    $('h-go').disabled = false;
    setEst('Elige los archivos.');
    $('h-bajar').hidden = true;
    $('h-informe').innerHTML = '<div class="tarjeta sin-datos">El informe aparece aquí cuando limpies un archivo.</div>';
    if (t === 'rp') {
      if (legacyTxt) $('h-legacy').value = legacyTxt;
      else fetch('/api/limpieza/estado', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) { legacyTxt = (j.legacy || []).join('\n'); if ($('h-legacy') && !$('h-legacy').value) $('h-legacy').value = legacyTxt; });
    }
  }

  function setEst(t, clase) { var e = $('h-est'); e.textContent = t; e.className = 'h-est' + (clase ? ' ' + clase : ''); }
  function json(url, opt) {
    return fetch(url, opt).then(function (r) { return r.json().then(function (j) { if (!r.ok || j.error) throw new Error(j.error || ('Error ' + r.status)); return j; }); });
  }
  function subir(rol, file) {
    return fetch('/api/limpieza/subir?rol=' + rol, { method: 'POST', body: file }).then(function (r) { return r.json().then(function (j) { if (!r.ok || j.error) throw new Error(j.error || 'No se pudo subir ' + file.name); return j; }); });
  }

  function procesar() {
    var c = TIPOS[tipo], sem = $('h-sem').files[0], prev = $('h-prev').files[0];
    if (!sem) return setEst('Falta el archivo semanal.', 'err');
    if (c.prevObl && !prev) return setEst('Falta ' + c.prev.toLowerCase() + '.', 'err');
    var params = { tipo: tipo };
    var k = parseInt($('h-keep').value, 10); params.keep = isFinite(k) && k > 0 ? k : null;
    if (tipo === 'consi') { var n = parseInt($('h-num').value, 10); params.num = isFinite(n) ? n : null; params.igualar = $('h-igualar').checked; params.blanquear = $('h-blanq').checked; }
    if (tipo === 'rp') { params.pii = $('h-pii').checked; params.legacy = $('h-legacy').value; }
    $('h-go').disabled = true; $('h-bajar').hidden = true;
    $('h-informe').innerHTML = '';
    setEst('Subiendo ' + sem.name + '…');
    json('/api/limpieza/reiniciar', { method: 'POST' })
      .then(function () { return subir('sem', sem); })
      .then(function () { if (!prev) return null; setEst('Subiendo ' + prev.name + '…'); return subir('prev', prev); })
      .then(function () { return json('/api/limpieza/procesar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params) }); })
      .then(function () { setEst('Procesando…'); clearInterval(timer); timer = setInterval(sondear, 700); })
      .catch(function (e) { setEst(e.message, 'err'); $('h-go').disabled = false; });
  }

  function sondear() {
    json('/api/limpieza/estado', { cache: 'no-store' }).then(function (e) {
      if (e.ocupado) { setEst(e.msg || 'Procesando…'); return; }
      clearInterval(timer); $('h-go').disabled = false;
      if (e.error) { setEst(e.error, 'err'); return; }
      if (e.listo) { setEst('Listo.', 'ok'); pintar(e); }
    }).catch(function (x) { clearInterval(timer); setEst('Se perdió la conexión con el servidor: ' + x.message, 'err'); $('h-go').disabled = false; });
  }

  /* ---------- informe ---------- */
  function tabla(obj, tit) {
    var f = Object.keys(obj).sort(function (a, b) { return obj[b] - obj[a]; }).map(function (k) { return '<tr><td>' + esc(k) + '</td><td>' + fmt(obj[k]) + '</td></tr>'; }).join('');
    return '<div class="tarjeta"><table class="rs-t"><tr><th>' + tit + '</th><th>Filas</th></tr>' + f + '</table></div>';
  }
  function avisos(I) {
    var h = '';
    if (I.errores && I.errores.length) h += '<div class="rs-av err">' + I.errores.map(esc).join('<br>') + '</div>';
    if (I.avisos && I.avisos.length) h += '<div class="rs-av">' + I.avisos.map(esc).join('<br>') + '</div>';
    return h;
  }
  function retencion(I) {
    var R = I.retencion; if (!R || !R.semanasConservadas) return '';
    return '<p class="rs-nota"><b>Se conservan las últimas ' + I.keep + ' semanas (' + R.semanasConservadas.join(', ') + ').</b> ' +
      (R.quitadas ? 'Se quitaron ' + fmt(R.quitadas) + ' filas de ' + R.semanasQuitadas.join(', ') + '.' : 'No hubo filas anteriores que quitar.') + ' Archivo final: ' + fmt(R.filas) + ' filas.</p>';
  }
  function ban(titulo, sub, aviso) { return '<div class="rs-ban ' + (aviso ? 'aviso' : 'ok') + '"><b>' + titulo + '</b><span>' + sub + '</span></div>'; }
  var OK = '<span class="rs-ok">✓</span> ';

  function pintarStb(I) {
    var h = ban('Semana ' + I.semana + ' · ' + I.y, I.fechas.map(fecha).join(', ') + ' · ' + fmt(I.n) + ' filas · ' + fmt(I.series) + ' series distintas' +
      (I.yaEstaba ? ' · <b>esa semana ya estaba en la base: no se repitió</b>' : ' · agregada a la base (' + fmt(I.previas) + ' filas previas)'), I.yaEstaba);
    h += avisos(I);
    h += '<div class="rs-dos">' + tabla(I.estados, 'Estado de potencia') + tabla(I.regiones, 'Región') + '</div>';
    h += retencion(I);
    h += '<div class="tarjeta"><details class="rs-det"><summary>Cómo se armó cada columna</summary><table class="rs-t" style="margin-top:10px"><tr><th class="l">Columna final</th><th class="l">Sale de</th><th class="l">Nota</th></tr>' +
      I.reglas.map(function (r) { return '<tr><td>' + esc(r.sal) + '</td><td class="l">' + esc(r.ent) + '</td><td class="l">' + esc(r.nota) + '</td></tr>'; }).join('') +
      '</table><p class="rs-nota">Las demás columnas (IP, FSP, ONT-ID, VALOR, TIPO, SUCURSAL, datos personales, etc.) quedan vacías, como hoy.</p></details></div>';
    return h;
  }
  function pintarConsi(I) {
    var h = ban('Semana ' + I.semana + ' · ' + I.y, 'Registros del ' + fecha(I.minK) + ' al ' + fecha(I.maxK) + ' · ' + fmt(I.n) + ' filas nuevas' + (I.previas ? ' · base anterior: ' + fmt(I.previas) + ' filas' : ''));
    h += avisos(I);
    h += '<div class="tarjeta"><table class="rs-t"><tr><th class="l">Paso</th><th class="l">Resultado</th></tr>' +
      '<tr><td>1. Pestañas</td><td class="l">' + OK + I.hojas.map(function (x) { return '“' + esc(x.n) + '”: ' + fmt(x.filas) + ' filas'; }).join(' · ') + ' → ' + fmt(I.n) + ' juntas</td></tr>' +
      '<tr><td>2. Encabezados</td><td class="l">' + OK + 'iguales en las dos pestañas (' + I.hojas[0].cols + ' columnas)</td></tr>' +
      '<tr><td>3. Columnas nuevas</td><td class="l">' + OK + 'Val = “si” y Semana = ' + I.semana + '</td></tr>' +
      '<tr><td>4. Renombradas</td><td class="l">' + OK + I.encRen.map(function (r) { return esc(r[0]) + ' → ' + esc(r[1]); }).join(', ') + '</td></tr>' +
      '<tr><td>5. Quitadas</td><td class="l">' + OK + esc(I.encQuit.join(', ')) + '</td></tr>' +
      '<tr><td>6. Orden final</td><td class="l">' + OK + I.nCols + ' columnas en el orden del script</td></tr>' +
      '<tr><td>7. Fechas</td><td class="l">' + (I.usarFecha ? OK + 'fecha_aten = fecha_regi (' + fmt(I.cambiadasFecha) + ' filas cambiaron)' : 'sin cambios') + '</td></tr>' +
      '<tr><td>8. Solo espacios</td><td class="l">' + (I.blanq ? OK + fmt(I.espacios) + ' celdas vaciadas' : 'sin cambios') + '</td></tr></table></div>';
    h += '<div class="tarjeta"><h3>Filas de la semana por día (domingos)</h3><table class="rs-t"><tr><th class="l"></th>' + DIAS.map(function (d) { return '<th>' + d + '</th>'; }).join('') + '</tr>' +
      '<tr><td>Con fecha de registro</td>' + I.diasReg.map(function (v, i) { return '<td' + (i === 6 ? ' style="font-weight:700"' : '') + '>' + fmt(v) + '</td>'; }).join('') + '</tr>' +
      '<tr><td>Con fecha de atención original</td>' + I.diasAten.map(function (v, i) { return '<td' + (i === 6 ? ' style="font-weight:700"' : '') + '>' + fmt(v) + '</td>'; }).join('') + '</tr></table></div>';
    h += '<div class="rs-dos">' + tabla(I.dist, 'desctrabajo') + '<div class="tarjeta"><p class="rs-nota" style="margin:0">Folios repetidos entre las filas: ' + fmt(I.dupF) + '</p>' + retencion(I) + '</div></div>';
    return h;
  }
  function pintarRp(I) {
    var ya = I.agregadas === 0;
    var h = ban('Semana ' + I.semana + ' · ' + I.fechas.map(corta).join(', '), fmt(I.n) + ' filas en el no_offlines · ' +
      (ya ? '<b>esa fecha ya estaba en el RP: no se pegó nada</b>' : 'se pegaron ' + fmt(I.agregadas) + ' filas al final (el RP tenía ' + fmt(I.previas) + ')'), ya);
    h += avisos(I);
    var nv = I.semR.length - 1;
    h += '<div class="tarjeta"><h3>ONT’s con problema de potencia por semana</h3><table class="rs-t"><tr><th>Semana</th><th>Fecha</th><th>Total</th><th>Warning</th><th>Critical</th><th>Critical +</th><th>Huawei</th><th>ZTE</th><th>Nokia</th><th>Δ vs ant.</th></tr>' +
      I.semR.map(function (x, i, a) {
        var d = i ? x.total - a[i - 1].total : null;
        return '<tr' + (i === nv ? ' class="nueva"' : '') + '><td>S' + x.w + (i === nv ? ' ◀' : '') + '</td><td>' + corta(x.fin) + '</td><td>' + fmt(x.total) + '</td><td>' + fmt(x.warning) + '</td><td>' + fmt(x.critical) + '</td><td>' + fmt(x.cp) + '</td><td>' + fmt(x.huawei) + '</td><td>' + fmt(x.zte) + '</td><td>' + fmt(x.nokia) + '</td><td>' + (d == null ? '' : (d > 0 ? '+' : d < 0 ? '−' : '') + fmt(Math.abs(d))) + '</td></tr>';
      }).join('') + '</table><p class="rs-nota">Conteo de filas del RP resultante con estado warning, critical o critical+; vendor por coincidencia de nombre.</p></div>';
    h += retencion(I);
    h += '<div class="tarjeta"><table class="rs-t"><tr><th class="l">Paso</th><th class="l">Resultado</th></tr>' +
      '<tr><td>1. Columnas hasta la V</td><td class="l">' + OK + '22 columnas en el mismo orden que el RP' + (I.renombres.length ? ' (nombres distintos: ' + esc(I.renombres.join(', ')) + ')' : '') + '</td></tr>' +
      '<tr><td>2. Filas pegadas</td><td class="l">' + OK + (ya ? 'ninguna: el RP ya tenía esa fecha' : fmt(I.agregadas) + ' filas al final de las ' + fmt(I.previas) + ' del RP') + '</td></tr>' +
      '<tr><td>3. “tipo L O E”</td><td class="l">' + OK + 'EVOLUTION ' + fmt(I.conteoTipo.EVOLUTION) + ' · LEGACY ' + fmt(I.conteoTipo.LEGACY) + ' (' + I.legacyN + ' OLTs LEGACY en la lista)</td></tr>' +
      '<tr><td>4. EVOLUTION y LEGACY</td><td class="l">' + OK + 'EVOLUTION queda vacía; LEGACY lleva la IP de la OLT si es LEGACY y 0 si no</td></tr>' +
      (I.piiOff ? '<tr><td>5. Datos personales</td><td class="l">' + OK + 'columnas dejadas vacías</td></tr>' : '') + '</table></div>';
    h += '<div class="rs-dos">' + tabla(I.estados, 'Estado de potencia') + tabla(I.vendors, 'Vendor') + tabla(I.regiones, 'Región') + '</div>';
    h += '<p class="rs-nota">Filas sin “estado admin”: ' + fmt(I.admVacio) + '.</p>';
    return h;
  }
  function pintar(e) {
    var I = e.informe;
    $('h-informe').innerHTML = I.tipo === 'stb' ? pintarStb(I) : I.tipo === 'consi' ? pintarConsi(I) : pintarRp(I);
    var b = $('h-bajar');
    if (e.archivos.length) {
      b.innerHTML = '<b>Archivos listos</b>' + e.archivos.map(function (a, i) {
        return '<a class="' + (i ? 'sec' : '') + '" href="/api/limpieza/descargar?archivo=' + encodeURIComponent(a.nombre) + '" download="' + esc(a.nombre) + '">' + esc(a.etiqueta) + '</a>';
      }).join('');
      b.hidden = false;
    } else { b.hidden = true; }
  }

  document.addEventListener('click', function (ev) { if (ev.target && ev.target.id === 'h-go') procesar(); });
  window.Limpieza = { abrir: abrir, detener: function () { clearInterval(timer); } };
})();
