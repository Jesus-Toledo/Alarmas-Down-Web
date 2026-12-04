(function () {
  'use strict';

  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var CAMPOS = ['Punto A', 'Punto B', 'Fecha inicio', 'Fecha fin'];
  var AZUL = '#267D8F', AMBAR = '#F9B641';
  var PAGINA = 50;

  var datos = null;      // { tickets: [...], archivo, leido }
  var estado = { mes: '', usuario: '', busqueda: '', mostrar: PAGINA };

  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(n) { return Number(n).toLocaleString('en-US'); }
  function pct(x) { return (x * 100).toFixed(2) + '%'; }
  function etiquetaMes(clave) { var p = clave.split('-'); return MESES[Number(p[1]) - 1] + ' ' + p[0]; }
  function cortoMes(clave) { return CORTOS[Number(clave.split('-')[1]) - 1]; }
  function fechaHora(iso) {
    if (!iso) return '';
    return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) + ' ' + iso.slice(11, 16);
  }
  function mesAnterior(clave) {
    var y = Number(clave.slice(0, 4)), m = Number(clave.slice(5, 7)) - 1;
    if (m === 0) { m = 12; y -= 1; }
    return y + '-' + (m < 10 ? '0' + m : m);
  }

  /* ---------- carga ---------- */
  function preparar(lista) {
    lista.forEach(function (t) {
      t.e = [t.a === '', t.b === '', t.d1 === '', t.d2 === ''];
      t.n = t.e.reduce(function (s, v) { return s + (v ? 1 : 0); }, 0);
      t.m = t.t.slice(0, 7);
    });
    return lista;
  }

  function avisar(msg) { var a = $('#aviso'); a.textContent = msg || ''; a.hidden = !msg; }

  function cargar(forzar) {
    if (location.protocol === 'file:') {
      avisar('Esta página necesita el programa en marcha. Abre iniciar.bat y entra desde http://localhost:8765.');
      return Promise.resolve();
    }
    return fetch('/api/omisiones' + (forzar ? '?forzar=1' : ''), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.error) { avisar(j.error); datos = null; return; }
        j.tickets = preparar(j.tickets);
        datos = j;
        avisar('');
      })
      .catch(function () { avisar('No pude comunicarme con el programa. Revisa que iniciar.bat siga abierto.'); });
  }

  /* ---------- cálculos ---------- */
  function filtrar(opc) {
    return datos.tickets.filter(function (t) {
      if (opc.mes && t.m !== opc.mes) return false;
      if (opc.usuario && t.c !== opc.usuario) return false;
      if (opc.sinFila && t.f) return false;
      return true;
    });
  }
  function resumen(lista) {
    var total = 0, cols = [0, 0, 0, 0];
    lista.forEach(function (t) { total += t.n; t.e.forEach(function (v, i) { if (v) cols[i]++; }); });
    var esperados = lista.length * 4;
    return { tickets: lista.length, total: total, cols: cols, pct: esperados ? (esperados - total) / esperados : null };
  }
  function porMes(usuario) {
    var g = {};
    filtrar({ usuario: usuario }).forEach(function (t) { (g[t.m] = g[t.m] || []).push(t); });
    return Object.keys(g).sort().map(function (m) { var r = resumen(g[m]); r.mes = m; return r; });
  }
  function variacion() {
    var meses = porMes(estado.usuario);
    if (!meses.length) return null;
    var ult = meses[meses.length - 1], prev = null;
    var ant = mesAnterior(ult.mes);
    meses.forEach(function (m) { if (m.mes === ant) prev = m; });
    if (!prev || ult.pct === null || prev.pct === null) return { sin: true };
    return { dif: ult.pct - prev.pct, ult: ult, prev: prev };
  }
  function usuarios() {
    var g = {};
    filtrar({ mes: estado.mes, sinFila: true }).forEach(function (t) { (g[t.c] = g[t.c] || []).push(t); });
    return Object.keys(g).map(function (u) { var r = resumen(g[u]); r.usuario = u; return r; })
      .sort(function (a, b) { return b.total - a.total || (a.usuario < b.usuario ? -1 : 1); });
  }

  /* ---------- pintado ---------- */
  function pintarEncabezado() {
    var meses = {};
    datos.tickets.forEach(function (t) { meses[t.m] = 1; });
    var claves = Object.keys(meses).sort().reverse();
    var sel = $('#sel-mes');
    sel.innerHTML = '<option value="">Todos</option>' + claves.map(function (c) {
      return '<option value="' + c + '"' + (c === estado.mes ? ' selected' : '') + '>' + esc(etiquetaMes(c)) + '</option>';
    }).join('');
    $('#subtitulo').textContent = 'Datos de ' + datos.archivo + ' · leído el ' + datos.leido +
      ' · solo tickets que aún se pueden modificar';
    var f = $('#filtro-usuario');
    if (estado.usuario) {
      f.hidden = false;
      f.innerHTML = 'Filtrando por <b>' + esc(estado.usuario) + '</b> <button type="button" id="quitar-usuario">Quitar filtro</button>';
    } else { f.hidden = true; f.innerHTML = ''; }
  }

  function kpi(label, valor, clase, sub) {
    return '<div class="kpi"><span class="kpi-label">' + label + '</span><span class="kpi-valor ' + (clase || '') + '">' + valor + '</span>' +
      (sub ? '<span class="kpi-sub">' + sub + '</span>' : '') + '</div>';
  }
  function pintarKpis() {
    var r = resumen(filtrar({ mes: estado.mes, usuario: estado.usuario }));
    var v = variacion(), vv = '—', vc = '', vs = 'Sin mes anterior para comparar';
    if (v && !v.sin) {
      var pts = v.dif * 100, ab = Math.abs(pts).toFixed(1).replace(/\.0$/, '');
      if (Math.abs(pts) < 0.05) { vv = 'Sin cambio'; }
      else {
        vv = (pts > 0 ? '▲ ' : '▼ ') + ab + (ab === '1' ? ' punto' : ' puntos');
        vc = pts > 0 ? 'pos' : 'neg';
      }
      vs = 'vs ' + MESES[Number(v.prev.mes.slice(5, 7)) - 1];
    }
    $('#kpis').innerHTML =
      kpi('% de cumplimiento', r.pct === null ? '—' : pct(r.pct), '', '') +
      kpi('Variación', vv, vc, vs) +
      kpi('Total de omisiones', fmt(r.total), '', '');
  }

  function pintarUsuarios() {
    var us = usuarios(), cont = $('#tabla-usuarios');
    if (!us.length) { cont.innerHTML = '<div class="sin-datos">No hay tickets para este filtro.</div>'; return; }
    var max = us[0].total || 1;
    var maxC = 1; us.forEach(function (u) { u.cols.forEach(function (c) { if (c > maxC) maxC = c; }); });
    var tot = resumen(filtrar({ mes: estado.mes, sinFila: true }));
    var h = '<table><thead><tr><th>Usuario</th>' + CAMPOS.map(function (c) { return '<th>' + c + '</th>'; }).join('') +
      '<th>Total</th><th title="Porcentaje de campos llenados">% cumpl.</th></tr></thead><tbody>';
    us.forEach(function (u, ix) {
      h += '<tr class="usr' + (ix < 3 ? ' top' : '') + (u.usuario === estado.usuario ? ' sel' : '') + '" data-u="' + esc(u.usuario) + '" tabindex="0" title="' + fmt(u.tickets) + ' tickets revisados">' +
        '<td class="nombre">' + (ix < 3 ? '<i class="pos-top">' + (ix + 1) + '</i>' : '') + esc(u.usuario) + '</td>' +
        u.cols.map(function (c) {
          var t = c / maxC;
          return '<td><span class="celda" style="background:rgba(38,125,143,' + (c ? (0.08 + 0.82 * t).toFixed(2) : 0.04) + ');color:' + (t > 0.45 ? '#fff' : '#14202B') + '">' + fmt(c) + '</span></td>';
        }).join('') +
        '<td><div class="tot"><div class="tot-barra"><span style="width:' + Math.max(2, Math.round(u.total / max * 100)) + '%"></span></div><b>' + fmt(u.total) + '</b></div></td>' +
        '<td>' + (u.pct === null ? '—' : pct(u.pct)) + '</td></tr>';
    });
    h += '</tbody><tfoot><tr><td class="nombre">Total</td>' + tot.cols.map(function (c) { return '<td>' + fmt(c) + '</td>'; }).join('') +
      '<td><div class="tot"><b>' + fmt(tot.total) + '</b></div></td><td>' + (tot.pct === null ? '—' : pct(tot.pct)) + '</td></tr></tfoot></table>';
    cont.innerHTML = h;
  }

  function pintarGrafica() {
    var ms = porMes(estado.usuario), cont = $('#grafica-mes');
    if (!ms.length) { cont.innerHTML = '<div class="sin-datos">Sin datos.</div>'; return; }
    var W = Math.max(320, cont.clientWidth || 600), x0 = 10, x1 = W - 10;
    var izq = document.querySelector('.fila-2 > .tarjeta'), tb = document.querySelector('#tabla-usuarios'), H = Math.max(270, 90 + Math.min(440, tb ? tb.scrollHeight : 280) - 88);
    var base = H - 32, mid = Math.round(base / 2), altBar = base - mid - 28, bandaTop = 32, bandaBot = mid - 24;
    var n = ms.length, slot = (x1 - x0) / n, bw = Math.min(40, slot * 0.6);
    var maxT = Math.max.apply(null, ms.map(function (m) { return m.total; })) || 1;
    var pcts = ms.map(function (m) { return m.pct === null ? 0 : m.pct; });
    var minP = Math.min.apply(null, pcts), maxP = Math.max.apply(null, pcts), rango = (maxP - minP) || 0.1;
    var anios = {}; ms.forEach(function (m) { anios[m.mes.slice(0, 4)] = 1; });
    var varios = Object.keys(anios).length > 1;
    var o = '<line x1="' + x0 + '" y1="' + base + '" x2="' + x1 + '" y2="' + base + '" stroke="#C9D2DC"/>';
    var pts = [];
    ms.forEach(function (m, i) {
      var cx = x0 + slot * (i + 0.5), alto = Math.max(2, m.total / maxT * altBar), sel = estado.mes === m.mes;
      o += '<rect x="' + (cx - bw / 2).toFixed(1) + '" y="' + (base - alto).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + alto.toFixed(1) + '" rx="2" fill="' + (sel ? AZUL : '#B5D8DF') + '"/>';
      o += '<text x="' + cx.toFixed(1) + '" y="' + (base - alto - 5).toFixed(1) + '" font-size="11" fill="#14202B" text-anchor="middle">' + fmt(m.total) + '</text>';
      o += '<text x="' + cx.toFixed(1) + '" y="' + (base + 17) + '" font-size="12" fill="' + (sel ? AZUL : '#5B6773') + '" font-weight="' + (sel ? 700 : 400) + '" text-anchor="middle">' + CORTOS[Number(m.mes.slice(5, 7)) - 1] + (varios ? ' ' + m.mes.slice(2, 4) : '') + '</text>';
      var py = bandaBot - ((pcts[i] - minP) / rango) * (bandaBot - bandaTop);
      pts.push([cx, py, m]);
      o += '<rect class="hit" data-m="' + m.mes + '" x="' + (cx - slot / 2).toFixed(1) + '" y="0" width="' + slot.toFixed(1) + '" height="' + (H) + '" fill="transparent" style="cursor:pointer"><title>' + esc(etiquetaMes(m.mes)) + ': ' + fmt(m.total) + ' omisiones, ' + (m.pct === null ? '—' : pct(m.pct)) + '</title></rect>';
    });
    o += '<polyline points="' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '" fill="none" stroke="' + AMBAR + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" style="pointer-events:none"/>';
    pts.forEach(function (p) {
      o += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="4" fill="' + AMBAR + '" stroke="#fff" stroke-width="1.5" style="pointer-events:none"/>';
      o += '<text x="' + p[0].toFixed(1) + '" y="' + (p[1] - 9).toFixed(1) + '" font-size="11" font-weight="600" fill="#8A5A00" text-anchor="middle" style="pointer-events:none">' + (p[2].pct === null ? '' : (p[2].pct * 100).toFixed(1) + '%') + '</text>';
    });
    cont.innerHTML = '<div class="leyenda"><span><i style="background:#B5D8DF"></i>Total de omisiones</span><span><i style="background:' + AMBAR + '"></i>% de cumplimiento</span></div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Omisiones y porcentaje de cumplimiento por mes" font-family="Segoe UI, Arial, sans-serif">' + o + '</svg>';
  }

  var tRes; window.addEventListener('resize', function () { clearTimeout(tRes); tRes = setTimeout(function () { if (datos) pintarGrafica(); }, 150); });

  function celda(v, fecha) {
    if (!v) return '<td class="vacio">—</td>';
    return '<td>' + esc(fecha ? fechaHora(v) : v) + '</td>';
  }
  function pintarDetalle() {
    var q = estado.busqueda.trim().toLowerCase();
    var base = filtrar({ mes: estado.mes, usuario: estado.usuario, sinFila: true });
    var con = base.filter(function (t) { return t.n > 0; });
    var lista = con.filter(function (t) {
      return !q || t.i.indexOf(q) >= 0 || t.c.toLowerCase().indexOf(q) >= 0 || t.o.toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) { return a.t < b.t ? 1 : -1; });
    $('#det-nota').textContent = fmt(con.length) + ' de ' + fmt(base.length) + ' tickets tienen al menos un campo vacío' +
      (q ? ' · ' + fmt(lista.length) + ' coinciden con la búsqueda' : '') + ' · del más reciente al más antiguo';
    var cont = $('#tabla-detalle');
    if (!lista.length) { cont.innerHTML = '<div class="sin-datos">No hay tickets con campos vacíos para este filtro.</div>'; $('#btn-mas').hidden = true; return; }
    var vis = lista.slice(0, estado.mostrar);
    var h = '<table><thead><tr><th>Ticket</th><th style="text-align:left">Creado por</th><th style="text-align:left">Owned by</th><th>Creación</th><th>Estatus</th>' +
      '<th>Punto A</th><th>Punto B</th><th>Fecha inicio</th><th>Fecha fin</th></tr></thead><tbody>';
    vis.forEach(function (t) {
      h += '<tr><td class="nombre">' + esc(t.i) + '</td><td class="nombre">' + esc(t.c) + '</td><td class="nombre">' + esc(t.o) + '</td><td>' + fechaHora(t.t) + '</td>' +
        '<td><span class="est">' + esc(t.s) + '</span></td>' + celda(t.a) + celda(t.b) + celda(t.d1, true) + celda(t.d2, true) + '</tr>';
    });
    cont.innerHTML = h + '</tbody></table>';
    var mas = $('#btn-mas');
    mas.hidden = lista.length <= vis.length;
    mas.textContent = 'Mostrar ' + Math.min(PAGINA, lista.length - vis.length) + ' más (' + fmt(lista.length - vis.length) + ' restantes)';
  }

  function todo() {
    if (!datos) { $('#kpis').innerHTML = ''; return; }
    pintarEncabezado(); pintarKpis(); pintarUsuarios(); pintarGrafica(); pintarDetalle();
  }

  /* ---------- eventos ---------- */
  $('#sel-mes').addEventListener('change', function (ev) { estado.mes = ev.target.value; estado.mostrar = PAGINA; todo(); });
  $('#buscar').addEventListener('input', function (ev) { estado.busqueda = ev.target.value; estado.mostrar = PAGINA; pintarDetalle(); });
  $('#btn-mas').addEventListener('click', function () { estado.mostrar += PAGINA; pintarDetalle(); });
  $('#btn-recargar').addEventListener('click', function () {
    var b = $('#btn-recargar'); b.disabled = true; b.textContent = 'Leyendo…';
    cargar(true).then(function () { todo(); b.disabled = false; b.textContent = 'Recargar'; });
  });
  function elegirUsuario(tr) {
    var u = tr.getAttribute('data-u');
    estado.usuario = estado.usuario === u ? '' : u;
    estado.mostrar = PAGINA;
    todo();
  }
  $('#tabla-usuarios').addEventListener('click', function (ev) { var tr = ev.target.closest('tr.usr'); if (tr) elegirUsuario(tr); });
  $('#tabla-usuarios').addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    var tr = ev.target.closest('tr.usr'); if (tr) { ev.preventDefault(); elegirUsuario(tr); }
  });
  $('#filtro-usuario').addEventListener('click', function (ev) {
    if (ev.target.id === 'quitar-usuario') { estado.usuario = ''; estado.mostrar = PAGINA; todo(); }
  });
  $('#grafica-mes').addEventListener('click', function (ev) {
    var r = ev.target.closest('.hit'); if (!r) return;
    var m = r.getAttribute('data-m');
    estado.mes = estado.mes === m ? '' : m; estado.mostrar = PAGINA; todo();
  });

  cargar(false).then(todo);
})();
