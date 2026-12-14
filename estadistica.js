/* Estadística: tickets creados, estatus y repetición, por tipo (Down / Not Responding). Lee datos2026.xlsx. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var LOC = 'es-MX';
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var MES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var ORDEN = ['Abierto', 'Asignado', 'En Proceso', 'Resuelto', 'Cerrado'];
  var COL = { 'Abierto': '#B42318', 'Asignado': '#B54708', 'En Proceso': '#1D4E89', 'Resuelto': '#027A48', 'Cerrado': '#5B6773' };
  var TIPOS = {
    down: { tit: 'Tickets de puertos Down', eq: 'equipo', unico: false },
    nr: { tit: 'Tickets de Not Responding', eq: 'equipo', unico: true }
  };
  var D = null, tipo = 'down', S = { region: '', st: '', yr: '', vista: 'eq' };

  var nf = function (n) { return Number(n).toLocaleString(LOC); };
  var pct = function (a, b) { return b ? (a / b * 100).toLocaleString(LOC, { maximumFractionDigits: 1 }) + '%' : '—'; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  function fdate(k) { if (!k) return '—'; var p = k.split('-'); return p[2] + ' ' + MES[Number(p[1]) - 1] + ' ' + p[0]; }
  function uniq(a) { return Array.from(new Set(a)).sort(function (x, y) { return x.localeCompare(y, LOC); }); }

  function filas() { return D[tipo].filas; }
  function filtradas() {
    return filas().filter(function (r) { return (!S.region || r[3] === S.region) && (!S.st || r[1] === S.st) && (!S.yr || r[2].slice(0, 4) === S.yr); });
  }
  function grupos(rows, porEl) {
    var m = new Map();
    rows.forEach(function (r) {
      var k = porEl ? (r[6] ? r[5] + ' | ' + r[6] : '') : r[5];
      if (!k) return;
      var g = m.get(k); if (!g) { g = { eq: r[5], el: r[6], ciu: r[4], rows: [] }; m.set(k, g); }
      g.rows.push(r);
    });
    return Array.from(m.values());
  }
  function ordSt(a, b) { var i = ORDEN.indexOf(a), j = ORDEN.indexOf(b); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j); }

  function filtros() {
    var f = filas();
    var sel = function (id, label, vals, cur) {
      $(id).innerHTML = '<option value="">' + label + '</option>' + vals.map(function (v) { return '<option' + (v === cur ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('');
    };
    sel('f-reg', 'Todas', uniq(f.map(function (r) { return r[3]; })), S.region);
    sel('f-st', 'Todos', uniq(f.map(function (r) { return r[1]; })).sort(ordSt), S.st);
    sel('f-yr', 'Todos', uniq(f.map(function (r) { return r[2].slice(0, 4); }).filter(Boolean)), S.yr);
  }

  function kpis(rows, gEq, gEl) {
    var total = rows.length, pend = rows.filter(function (r) { return r[1] !== 'Cerrado'; }).length;
    var fs = rows.map(function (r) { return r[2]; }).filter(Boolean).sort();
    var pm = {}; rows.forEach(function (r) { if (r[2]) pm[r[2].slice(0, 7)] = (pm[r[2].slice(0, 7)] || 0) + 1; });
    var pk = null, pv = 0; Object.keys(pm).forEach(function (k) { if (pm[k] > pv) { pv = pm[k]; pk = k; } });
    var rep = gEq.filter(function (g) { return g.rows.length > 1; }), tEq = rep.reduce(function (a, g) { return a + g.rows.length; }, 0);
    var mx = gEq.reduce(function (a, g) { return Math.max(a, g.rows.length); }, 0);
    var t = [
      ['', 'Tickets creados', nf(total), fs.length ? 'Del ' + fdate(fs[0]) + ' al ' + fdate(fs[fs.length - 1]) : 'Sin fechas válidas'],
      ['', 'Mes con más tickets', pv ? nf(pv) : '—', pk ? MES_L[Number(pk.slice(5)) - 1] + ' ' + pk.slice(0, 4) : ''],
      ['w', 'Sin cerrar', nf(pend), pct(pend, total) + ' del total (cualquier estatus distinto de Cerrado)'],
      ['r', 'Equipos con tickets repetidos', nf(rep.length), 'Suman ' + nf(tEq) + ' tickets (' + pct(tEq, total) + '); máximo ' + nf(mx) + ' al mismo equipo']
    ];
    if (!TIPOS[tipo].unico) {
      var re = gEl.filter(function (g) { return g.rows.length > 1; }), tEl = re.reduce(function (a, g) { return a + g.rows.length; }, 0);
      t.push(['r', 'Elementos de red repetidos', nf(re.length), 'Suman ' + nf(tEl) + ' tickets (' + pct(tEl, total) + ') con el mismo equipo y puerto']);
    }
    $('es-kpis').innerHTML = t.map(function (x) { return '<div class="es-k ' + x[0] + '"><span class="t">' + x[1] + '</span><b>' + x[2] + '</b><span class="d">' + esc(x[3]) + '</span></div>'; }).join('');
  }

  function meses(rows) {
    var con = filas().filter(function (r) { return r[2]; });
    if (!con.length) { $('es-mes').innerHTML = '<div class="es-vacio">Sin fechas de creación válidas.</div>'; return; }
    var key = function (k) { return Number(k.slice(0, 4)) * 12 + Number(k.slice(5, 7)) - 1; };
    var ks = con.map(function (r) { return key(r[2]); }), a = Math.min.apply(null, ks), b = Math.max.apply(null, ks);
    var cnt = {}; rows.forEach(function (r) { if (r[2]) cnt[key(r[2])] = (cnt[key(r[2])] || 0) + 1; });
    var mx = 0, pico = -1, k; for (k = a; k <= b; k++) { if ((cnt[k] || 0) > mx) { mx = cnt[k]; pico = k; } }
    var bars = '', lets = '', yrs = [];
    for (k = a; k <= b; k++) {
      var v = cnt[k] || 0, y = Math.floor(k / 12), m = k % 12, h = mx ? Math.round(v / mx * 160) : 0;
      if (v > 0 && h < 3) h = 3;
      bars += '<div class="es-col' + (k === pico && mx ? ' pico' : '') + '" title="' + MES_L[m] + ' ' + y + ': ' + v + '">' + (v ? '<span class="v">' + nf(v) + '</span><div class="b" style="height:' + h + 'px"></div>' : '') + '</div>';
      lets += '<span title="' + MES_L[m] + '">' + MES[m] + '</span>';
      if (yrs.length && yrs[yrs.length - 1].y === y) yrs[yrs.length - 1].n++; else yrs.push({ y: y, n: 1 });
    }
    $('es-mes').innerHTML = '<div class="es-barras">' + bars + '</div><div class="es-meses">' + lets + '</div><div class="es-anio">' + yrs.map(function (o) { return o.y; }).join(' · ') + '</div>';
    $('es-capmes').textContent = mx ? 'Mes con más tickets (barra verde): ' + MES_L[pico % 12] + ' ' + Math.floor(pico / 12) + ', ' + nf(mx) + '.' : 'Sin tickets con los filtros actuales.';
  }

  function estatus(rows) {
    var m = {}; rows.forEach(function (r) { m[r[1]] = (m[r[1]] || 0) + 1; });
    var ks = Object.keys(m).sort(ordSt);
    if (!ks.length) { $('es-st').innerHTML = '<div class="es-vacio">Sin tickets con los filtros actuales.</div>'; return; }
    $('es-st').innerHTML = '<div class="es-stl">' + ks.map(function (k) {
      return '<div class="es-s"><div class="top"><span>' + esc(k) + '</span><span>' + nf(m[k]) + ' <i>(' + pct(m[k], rows.length) + ')</i></span></div><div class="tr"><div class="fi" style="width:' + (m[k] / rows.length * 100) + '%;background:' + (COL[k] || '#344054') + '"></div></div></div>';
    }).join('') + '</div>';
  }

  function repeticion(rows, gEq, gEl) {
    var porEq = TIPOS[tipo].unico || S.vista === 'eq', gs = porEq ? gEq : gEl, etq = porEq ? 'equipos' : 'elementos de red';
    $('es-vista').hidden = TIPOS[tipo].unico;
    $('v-eq').className = porEq ? 'act' : ''; $('v-el').className = porEq ? '' : 'act';
    var conClave = porEq ? rows.filter(function (r) { return r[5]; }).length : rows.filter(function (r) { return r[6]; }).length;
    var ult = function (g) { return g.rows.reduce(function (a, r) { return r[2] > a ? r[2] : a; }, ''); };
    var rep = gs.filter(function (g) { return g.rows.length > 1; }).sort(function (a, b) { return b.rows.length - a.rows.length || (ult(a) < ult(b) ? 1 : -1); });
    var tRep = rep.reduce(function (a, g) { return a + g.rows.length; }, 0);
    var dist = [0, 0, 0, 0]; gs.forEach(function (g) { dist[Math.min(g.rows.length, 4) - 1]++; });
    $('es-repsub').textContent = gs.length ? nf(rep.length) + ' de ' + nf(gs.length) + ' ' + etq + ' tienen más de un ticket; concentran ' + nf(tRep) + ' de ' + nf(conClave) + ' tickets (' + pct(tRep, conClave) + ').' : 'Sin datos con los filtros actuales.';
    $('es-chips').innerHTML = [['1 ticket', dist[0]], ['2 tickets', dist[1]], ['3 tickets', dist[2]], ['4 o más', dist[3]]].map(function (x) { return '<span class="es-chip">' + x[0] + ': <b>' + nf(x[1]) + '</b> ' + etq + '</span>'; }).join('');
    $('es-nota').textContent = tipo === 'down'
      ? 'Equipo: texto después de «IRR» en la descripción corta, hasta « -». Elemento de red: puerto o interfaz que sigue después de « -»; se cuenta junto con su equipo.'
      : 'Equipo: nombre entre la última coma y « - » de la descripción corta. Debajo, en gris, su IP de gestión (lo que sigue después de « - »).';
    if (!rep.length) { $('es-tw').innerHTML = '<div class="es-vacio">No hay ' + etq + ' con tickets repetidos con los filtros actuales.</div>'; return; }
    var max = rep[0].rows.length;
    $('es-tw').innerHTML = '<table class="es-t"><thead><tr><th class="n">#</th><th>' + (porEq ? 'Equipo' : 'Elemento de red') + '</th><th class="n">Tickets</th><th>Ciudad</th><th>Primer ticket</th><th>Último ticket</th><th>Estatus</th><th>Incident ID</th></tr></thead><tbody>' +
      rep.map(function (g, i) {
        var fs = g.rows.map(function (r) { return r[2]; }).filter(Boolean).sort();
        var sts = {}; g.rows.forEach(function (r) { sts[r[1]] = (sts[r[1]] || 0) + 1; });
        var ips = Array.from(new Set(g.rows.map(function (r) { return r[6]; }).filter(Boolean)));
        var sub = porEq ? (tipo === 'nr' && ips.length ? ips.join(', ') : '') : g.el;
        var ids = g.rows.slice().sort(function (a, b) { return a[2] < b[2] ? -1 : 1; }).map(function (r) { return r[0]; }).join(', ');
        return '<tr><td class="n">' + (i + 1) + '</td><td><div class="nm">' + esc(g.eq) + '</div>' + (sub ? '<div class="pt">' + esc(sub) + '</div>' : '') + '</td>' +
          '<td class="n"><div class="es-tb"><i style="width:' + Math.round(g.rows.length / max * 60) + 'px"></i><b>' + g.rows.length + '</b></div></td><td>' + esc(g.ciu || '—') + '</td><td>' + fdate(fs[0]) + '</td><td>' + fdate(fs[fs.length - 1]) + '</td>' +
          '<td>' + Object.keys(sts).sort(ordSt).map(function (k) { return esc(k) + ' ×' + sts[k]; }).join(', ') + '</td><td class="ids">' + esc(ids) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function pintar() {
    var rows = filtradas(), gEq = grupos(rows, false), gEl = grupos(rows, true), fl = [];
    if (S.region) fl.push(S.region); if (S.st) fl.push(S.st); if (S.yr) fl.push(S.yr);
    $('es-rango').textContent = nf(rows.length) + ' de ' + nf(filas().length) + ' tickets' + (fl.length ? ' · ' + fl.join(' · ') : '');
    kpis(rows, gEq, gEl); meses(rows); estatus(rows); repeticion(rows, gEq, gEl);
  }

  function abrirTab(t) {
    tipo = t; S = { region: '', st: '', yr: '', vista: 'eq' };
    $('t-down').className = t === 'down' ? 'act' : ''; $('t-nr').className = t === 'nr' ? 'act' : '';
    $('es-tit').textContent = TIPOS[t].tit;
    if (D[t].error) { $('es-app').hidden = true; $('es-msg').hidden = false; $('es-msg').className = 'es-msg err'; $('es-msg').textContent = D[t].error; return; }
    $('es-msg').hidden = true; $('es-app').hidden = false;
    filtros(); pintar();
    try { history.replaceState(null, '', '#' + t); } catch (e) { /* nada */ }
  }

  $('t-down').addEventListener('click', function () { if (D) abrirTab('down'); });
  $('t-nr').addEventListener('click', function () { if (D) abrirTab('nr'); });
  $('f-reg').addEventListener('change', function (e) { S.region = e.target.value; pintar(); });
  $('f-st').addEventListener('change', function (e) { S.st = e.target.value; pintar(); });
  $('f-yr').addEventListener('change', function (e) { S.yr = e.target.value; pintar(); });
  $('f-reset').addEventListener('click', function () { S.region = S.st = S.yr = ''; filtros(); pintar(); });
  $('v-eq').addEventListener('click', function () { S.vista = 'eq'; pintar(); });
  $('v-el').addEventListener('click', function () { S.vista = 'el'; pintar(); });

  fetch('/api/estadistica', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
    if (j.error) { $('es-msg').className = 'es-msg err'; $('es-msg').textContent = j.error; return; }
    D = j.datos; $('es-sub').textContent = 'Hojas TICKETS-DOWN y TICKET-NOTRESPONDING de ' + D.archivo + '.';
    abrirTab(location.hash === '#nr' ? 'nr' : 'down');
  }).catch(function () { $('es-msg').className = 'es-msg err'; $('es-msg').textContent = 'No se pudo leer el servidor del portal.'; });
})();
