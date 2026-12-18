/* Repetitividad de enlaces: sitio = ciudad - sitio A - equipo. Lee la hoja "Eventos 2026". */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var AZUL = '#267D8F';
  var D = null, S = { meses: {}, reg: '', q: '', sel: null, mas: 60 };

  var fmt = function (n) { return Number(n).toLocaleString('en-US'); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  function key(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function utc(k) { var p = k.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
  function sumar(k, n) { var t = new Date(utc(k) + n * 86400000); return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate()); }
  function dias(a, b) { return Math.round((utc(b) - utc(a)) / 86400000); }
  function lunes(k) { var d = new Date(utc(k)).getUTCDay(); return sumar(k, -((d + 6) % 7)); }
  function isoSem(k) { var t = new Date(utc(k)); var d = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - d); var y0 = Date.UTC(t.getUTCFullYear(), 0, 1); return Math.ceil(((t - y0) / 86400000 + 1) / 7); }
  function corta(k) { var p = k.split('-'); return Number(p[2]) + ' ' + MES[Number(p[1]) - 1] + ' ' + p[0]; }
  var HOY = key(new Date());

  /* menos de 14 días: activo; 14 a 20: en observación (3.ª semana); 21 o más: estable */
  function semaforo(d) { return d < 14 ? 'r' : d < 21 ? 'n' : 'v'; }
  var ESTADO = { r: 'Activo', n: 'En observación', v: 'Estable' };

  function calcular() {
    var ri = S.reg === '' ? -1 : D.regiones.indexOf(S.reg), hay = Object.keys(S.meses).length, por = {};
    D.eventos.forEach(function (e) {
      if (ri >= 0 && D.sitioRegion[e[1]] !== ri) return;
      var t = por[e[1]] || (por[e[1]] = { todos: [], mes: [] });
      t.todos.push(e);
      if (!hay || S.meses[e[0].slice(5, 7)]) t.mes.push(e);
    });
    var q = S.q.trim().toLowerCase();
    var sitios = [];
    Object.keys(por).forEach(function (k) {
      var t = por[k]; if (!t.mes.length) return;
      var nombre = D.sitios[k]; if (q && nombre.toLowerCase().indexOf(q) < 0) return;
      var u = t.todos[t.todos.length - 1][0];
      sitios.push({ id: Number(k), nombre: nombre, n: t.mes.length, ev: t.mes, primera: t.todos[0][0], ultima: u, sinAl: Math.max(0, dias(u, HOY)) });
    });
    sitios.sort(function (a, b) { return b.n - a.n || (a.ultima < b.ultima ? 1 : -1); });
    return sitios;
  }

  function lista(sitios) {
    $('rp-nsit').textContent = fmt(sitios.length) + ' sitios';
    if (!sitios.length) { $('rp-lista').innerHTML = '<div class="rp-vacio">Sin sitios con estos filtros.</div>'; return; }
    var mx = sitios[0].n, vis = sitios.slice(0, S.mas);
    $('rp-lista').innerHTML = vis.map(function (s) {
      return '<div class="rp-f' + (S.sel === s.id ? ' sel' : '') + '" data-id="' + s.id + '"><i class="d ' + semaforo(s.sinAl) + '" title="' + s.sinAl + ' días sin alarma"></i>' +
        '<div class="nm">' + esc(s.nombre) + '<span class="bar" style="width:' + Math.max(4, Math.round(s.n / mx * 100)) + '%"></span></div><b>' + s.n + '</b></div>';
    }).join('') + (sitios.length > vis.length ? '<button class="rp-mas" id="rp-mas" type="button">Ver más (' + (sitios.length - vis.length) + ')</button>' : '');
    Array.prototype.forEach.call(document.querySelectorAll('#rp-lista .rp-f'), function (el) {
      el.addEventListener('click', function () { S.sel = S.sel === Number(el.dataset.id) ? null : Number(el.dataset.id); pintar(); });
    });
    if ($('rp-mas')) $('rp-mas').addEventListener('click', function () { S.mas += 60; pintar(); });
  }

  function kpis(sitios, s) {
    function k(v, t, c) { return '<div class="rp-k' + (c ? ' ' + c : '') + '"><b>' + v + '</b><span>' + t + '</span></div>'; }
    if (s) {
      var c = semaforo(s.sinAl);
      $('rp-kpis').innerHTML = k(corta(s.primera), 'Primera caída') + k(corta(s.ultima), 'Última alarma') + k(s.sinAl, 'Días sin alarma', c) + k(ESTADO[c], 'Estado actual', c);
    } else {
      var sem = { r: 0, n: 0, v: 0 }, ev = 0; sitios.forEach(function (x) { sem[semaforo(x.sinAl)]++; ev += x.n; });
      $('rp-kpis').innerHTML = k(fmt(ev), 'Eventos') + k(sem.r, 'Sitios activos', 'r') + k(sem.n, 'En observación', 'n') + k(sem.v, 'Estables', 'v');
    }
  }

  function grafica(evs) {
    if (!evs.length) { $('rp-graf').innerHTML = '<div class="rp-vacio">Sin caídas.</div>'; $('rp-tsub').textContent = ''; return; }
    var w0 = lunes(evs[0][0]), w1 = lunes(HOY), cnt = {}, ws = [], k;
    evs.forEach(function (e) { var w = lunes(e[0]); cnt[w] = (cnt[w] || 0) + 1; });
    for (k = w0; k <= w1; k = sumar(k, 7)) ws.push(k);
    var n = ws.length, W = 900, H = 230, x0 = 34, x1 = W - 20, base = 190, top = 24;
    var mx = Math.max.apply(null, ws.map(function (w) { return cnt[w] || 0; })) || 1;
    var dx = n > 1 ? (x1 - x0) / (n - 1) : 0, X = function (i) { return n > 1 ? x0 + dx * i : (x0 + x1) / 2; }, Y = function (v) { return base - v / mx * (base - top); };
    var g = '', i, paso = Math.ceil(n / 26);
    var tk = {}; for (i = 0; i <= 3; i++) { var v = Math.round(mx * i / 3), y = Y(v); if (tk[v]) continue; tk[v] = 1; g += '<line x1="' + x0 + '" x2="' + x1 + '" y1="' + y + '" y2="' + y + '" stroke="#E7E7E7"/><text x="' + (x0 - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="#5B6773">' + v + '</text>'; }
    var pts = ws.map(function (w, i) { return X(i) + ',' + Y(cnt[w] || 0); });
    g += '<path d="M' + X(0) + ',' + base + ' L' + pts.join(' L') + ' L' + X(n - 1) + ',' + base + ' Z" fill="' + AZUL + '" opacity=".1"/>';
    g += '<path d="M' + pts.join(' L') + '" fill="none" stroke="' + AZUL + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';
    ws.forEach(function (w, i) {
      var v2 = cnt[w] || 0;
      g += '<circle cx="' + X(i) + '" cy="' + Y(v2) + '" r="' + (n > 30 ? 3 : 4) + '" fill="' + AZUL + '"><title>Semana ' + isoSem(w) + ' (' + corta(w) + '): ' + v2 + '</title></circle>';
      if (n <= 26 && v2) g += '<text x="' + X(i) + '" y="' + (Y(v2) - 9) + '" text-anchor="middle" font-size="11" fill="#1a1a1a">' + v2 + '</text>';
      if (i % paso === 0) g += '<text x="' + X(i) + '" y="' + (base + 18) + '" text-anchor="middle" font-size="11" fill="#5B6773">S' + isoSem(w) + '</text>';
    });
    $('rp-graf').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Caídas por semana">' + g + '</svg>';
    $('rp-tsub').textContent = fmt(evs.length) + ' caídas · de la S' + isoSem(w0) + ' a la S' + isoSem(w1) + ' (semana actual)';
  }

  function tickets(evs, todos) {
    var l = evs.slice().sort(function (a, b) { return a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0; }), lim = todos ? 100 : 500;
    $('rp-ntk').textContent = fmt(evs.length) + ' tickets' + (todos && l.length > lim ? ' · los 100 más recientes' : '');
    if (!l.length) { $('rp-tk').innerHTML = '<div class="rp-vacio">Sin tickets.</div>'; return; }
    $('rp-tk').innerHTML = '<div class="rp-tkw"><table class="rp-t"><colgroup><col style="width:92px"><col style="width:112px"><col style="width:96px"><col></colgroup><tr><th>Ticket</th><th>GP</th><th>Creado</th><th>Descripción</th></tr>' +
      l.slice(0, lim).map(function (e) {
        return '<tr><td>' + esc(e[4] || '—') + '</td><td>' + (e[5] ? '<span class="rp-b">' + esc(e[5]) + '</span>' : '<span class="rp-b sin">Sin GP</span>') +
          '</td><td>' + corta(e[0]) + '</td><td>' + esc(e[6]) + '</td></tr>';
      }).join('') + '</table></div>';
  }

  function pintar() {
    var sitios = calcular(), s = sitios.filter(function (x) { return x.id === S.sel; })[0] || null;
    if (S.sel !== null && !s) S.sel = null;
    lista(sitios);
    $('rp-tit').textContent = s ? s.nombre : 'Todos los sitios';
    $('rp-todos').hidden = !s;
    kpis(sitios, s);
    var evs = s ? s.ev : [].concat.apply([], sitios.map(function (x) { return x.ev; })).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    grafica(evs); tickets(evs, !s);
  }

  function filtros() {
    var meses = {}; D.eventos.forEach(function (e) { meses[e[0].slice(5, 7)] = 1; });
    var ML = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    var ms = Object.keys(meses).sort(), box = $('f-mes');
    box.innerHTML = '<button type="button" id="mes-b" class="mes-b">Todos los meses</button><div class="mes-p" id="mes-p" hidden>' +
      ms.map(function (m) { return '<label><input type="checkbox" value="' + m + '"> ' + ML[Number(m) - 1] + '</label>'; }).join('') + '<button type="button" id="mes-x" class="mes-x">Quitar selección</button></div>';
    var etq = function () { var a = Object.keys(S.meses).sort(); $('mes-b').textContent = !a.length ? 'Todos los meses' : a.length <= 2 ? a.map(function (m) { return ML[Number(m) - 1]; }).join(', ') : a.length + ' meses'; };
    $('mes-b').addEventListener('click', function (ev) { ev.stopPropagation(); $('mes-p').hidden = !$('mes-p').hidden; });
    $('mes-p').addEventListener('click', function (ev) { ev.stopPropagation(); });
    document.addEventListener('click', function () { $('mes-p').hidden = true; });
    Array.prototype.forEach.call(document.querySelectorAll('#mes-p input'), function (c) {
      c.addEventListener('change', function () { if (c.checked) S.meses[c.value] = 1; else delete S.meses[c.value]; etq(); S.mas = 60; pintar(); });
    });
    $('mes-x').addEventListener('click', function () { S.meses = {}; Array.prototype.forEach.call(document.querySelectorAll('#mes-p input'), function (c) { c.checked = false; }); etq(); S.mas = 60; pintar(); });
    var blanco = function (r) { return !r || /^sin\s/i.test(r); };
    $('f-reg').innerHTML = '<option value="">Todas</option>' + D.regiones.filter(function (r) { return !blanco(r); }).sort().map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('');
    $('f-reg').addEventListener('change', function () { S.reg = $('f-reg').value; S.sel = null; S.mas = 60; pintar(); });
    $('f-q').addEventListener('input', function () { S.q = $('f-q').value; S.mas = 60; pintar(); });
    $('rp-todos').addEventListener('click', function () { S.sel = null; pintar(); });
  }

  fetch('/api/repetitividad', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
    if (j.error) { $('rp-msg').textContent = j.error; $('rp-msg').className = 'rp-msg err'; return; }
    D = j.datos; $('rp-msg').hidden = true; $('rp-app').hidden = false;
    if (!$('tab-rep').hidden) $('rp-sub').textContent = 'Hoja Eventos 2026 de ' + D.archivo + ' · último evento: ' + corta(D.ultimo) + ' · sitio = ciudad - sitio A - equipo';
    filtros(); pintar();
  }).catch(function () { $('rp-msg').textContent = 'No se pudo leer el servidor del portal.'; $('rp-msg').className = 'rp-msg err'; });
})();
