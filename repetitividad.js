/* Repetitividad: cuántas veces cae un sitio (ciudad - sitio A - equipo) y si ya tiene GP. Lee la hoja "Eventos 2026". */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var MES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var AZUL = '#267D8F';
  var D = null, S = { per: '4s', reg: '', tipo: '', umb: 3, sin: false, q: '', mas: 15, sel: null, gran: 'sem' };

  var fmt = function (n) { return Number(n).toLocaleString('en-US'); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  function key(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function utc(k) { var p = k.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
  function sumar(k, n) { var t = new Date(utc(k) + n * 86400000); return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate()); }
  function dias(a, b) { return Math.round((utc(b) - utc(a)) / 86400000); }
  function lunes(k) { var d = new Date(utc(k)).getUTCDay(); return sumar(k, -((d + 6) % 7)); }
  function isoSem(k) { var t = new Date(utc(k)); var d = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - d); var y0 = Date.UTC(t.getUTCFullYear(), 0, 1); return Math.ceil(((t - y0) / 86400000 + 1) / 7); }
  function corta(k) { var p = k.split('-'); return Number(p[2]) + ' ' + MES[Number(p[1]) - 1]; }
  var HOY = key(new Date());

  function semaforo(d) { return d < 14 ? 'r' : d < 21 ? 'n' : 'v'; }

  /* ---------- datos filtrados ---------- */
  function rango() {
    if (S.per === '4s') return [sumar(HOY, -27), HOY];
    if (S.per === '8s') return [sumar(HOY, -55), HOY];
    if (S.per === 'todo') return ['2026-01-01', '2026-12-31'];
    var m = S.per.split(':')[1]; var fin = new Date(Date.UTC(2026, Number(m), 0)).getUTCDate();
    return ['2026-' + m + '-01', '2026-' + m + '-' + pad(fin)];
  }
  function base() {
    var ri = S.reg === '' ? -1 : D.regiones.indexOf(S.reg), ti = S.tipo === '' ? -1 : D.tipos.indexOf(S.tipo);
    return D.eventos.filter(function (e) { return (ri < 0 || D.sitioRegion[e[1]] === ri) && (ti < 0 || e[3] === ti); });
  }
  function calcular() {
    var ev = base(), r = rango(), por = {}, i;
    var todo = {};
    ev.forEach(function (e) { var t = todo[e[1]] || (todo[e[1]] = { ultima: e[0], gp: null, gpd: '', gpf: '' }); if (e[0] >= t.ultima) t.ultima = e[0]; if (e[5]) { if (!t.gp || e[0] >= t.gpf) { t.gp = e[5]; t.gpd = e[7]; t.gpf = e[0]; } } });
    var enPer = ev.filter(function (e) { return e[0] >= r[0] && e[0] <= r[1]; });
    enPer.forEach(function (e) { (por[e[1]] || (por[e[1]] = [])).push(e); });
    var sitios = Object.keys(por).map(function (k) {
      var l = por[k], t = todo[k], n = l.length, f0 = l[0][0], f1 = l[n - 1][0];
      return { id: Number(k), nombre: D.sitios[k], reg: D.regiones[D.sitioRegion[k]], n: n, ev: l, ultima: t.ultima, sinAl: Math.max(0, dias(t.ultima, HOY)), gp: t.gp, gpd: t.gpd,
        cada: n >= 2 ? Math.max(1, Math.round(dias(f0, f1) / (n - 1))) : null };
    });
    sitios.sort(function (a, b) { return b.n - a.n || (a.ultima < b.ultima ? 1 : -1); });
    return { ev: enPer, sitios: sitios, rango: r, todo: todo };
  }

  /* ---------- pintar ---------- */
  function kpis(c) {
    var reinc = c.sitios.filter(function (s) { return s.n >= S.umb; });
    var sinGp = reinc.filter(function (s) { return !s.gp; });
    var sem = { r: 0, n: 0, v: 0 }; c.sitios.forEach(function (s) { sem[semaforo(s.sinAl)]++; });
    $('rp-kpis').innerHTML =
      k(fmt(c.ev.length), 'Eventos en el periodo') + k(fmt(c.sitios.length), 'Sitios con caídas') +
      k(fmt(reinc.length), 'Reincidentes (' + S.umb + ' o más)') + k(fmt(sinGp.length), 'Reincidentes sin GP', 'alerta') +
      '<div class="rp-k"><div class="rp-sem"><span><i class="d r"></i>' + sem.r + '</span><span><i class="d n"></i>' + sem.n + '</span><span><i class="d v"></i>' + sem.v + '</span></div><span>Rojo, naranja, verde</span></div>';
    function k(v, t, c2) { return '<div class="rp-k' + (c2 ? ' ' + c2 : '') + '"><b>' + v + '</b><span>' + t + '</span></div>'; }
  }

  function tabla(c) {
    var q = S.q.trim().toLowerCase();
    var lista = c.sitios.filter(function (s) { return s.n >= S.umb && (!S.sin || !s.gp) && (!q || s.nombre.toLowerCase().indexOf(q) >= 0); });
    // los que ya cumplen y no tienen GP, primero
    lista.sort(function (a, b) { return (a.gp ? 1 : 0) - (b.gp ? 1 : 0) || b.n - a.n || (a.ultima < b.ultima ? 1 : -1); });
    if (!lista.length) { $('rp-tabla').innerHTML = '<div class="rp-vacio">No hay sitios con ' + S.umb + ' o más caídas con estos filtros.</div>'; return; }
    var mx = Math.max.apply(null, lista.map(function (s) { return s.n; }));
    var vis = lista.slice(0, S.mas);
    $('rp-tabla').innerHTML = '<table class="rp-t"><tr><th>Sitio</th><th>Región</th><th class="n">Eventos</th><th>Cada cuánto cae</th><th>Última alarma</th><th class="n">Días sin alarma</th><th>GP</th></tr>' +
      vis.map(function (s) {
        return '<tr class="fila' + (S.sel === s.id ? ' sel' : '') + '" data-id="' + s.id + '"><td>' + esc(s.nombre) + '</td><td>' + esc(s.reg) + '</td>' +
          '<td class="n"><span class="rp-bar" style="width:' + Math.round(s.n / mx * 60) + 'px"></span><b>' + s.n + '</b></td>' +
          '<td>' + (s.cada ? 'cada ' + s.cada + (s.cada === 1 ? ' día' : ' días') : '—') + '</td><td>' + corta(s.ultima) + '</td>' +
          '<td class="n"><i class="d ' + semaforo(s.sinAl) + '"></i>' + s.sinAl + '</td>' +
          '<td>' + (s.gp ? '<span class="rp-b con">' + esc(s.gp) + '</span>' : '<span class="rp-b sin">Sin GP</span>') + '</td></tr>';
      }).join('') + '</table>' +
      (lista.length > vis.length ? '<button class="rp-mas" id="rp-mas" type="button">Ver más (' + (lista.length - vis.length) + ')</button>' : '');
    Array.prototype.forEach.call(document.querySelectorAll('#rp-tabla tr.fila'), function (tr) { tr.addEventListener('click', function () { S.sel = S.sel === Number(tr.dataset.id) ? null : Number(tr.dataset.id); pintar(); }); });
    if ($('rp-mas')) $('rp-mas').addEventListener('click', function () { S.mas += 20; pintar(); });
  }

  function detalle(c) {
    var s = c.sitios.filter(function (x) { return x.id === S.sel; })[0];
    if (!s) { $('rp-det').innerHTML = ''; return; }
    var evs = s.ev.slice().reverse();
    $('rp-det').innerHTML = '<div class="rp-det"><h4>' + esc(s.nombre) + ' · ' + s.n + ' eventos' + (s.gp ? ' · GP ' + esc(s.gp) : ' · sin GP') + '</h4>' +
      (s.gp && s.gpd ? '<p class="rp-nota" style="margin:0 0 8px">' + esc(s.gpd) + '</p>' : '') +
      '<table class="rp-t"><tr><th>Fecha</th><th>Ticket</th><th>GP</th><th>Descripción corta</th></tr>' +
      evs.map(function (e) { return '<tr><td>' + corta(e[0]) + '</td><td>' + esc(e[4] || '') + '</td><td>' + esc(e[5] || '') + '</td><td>' + esc(e[6]) + '</td></tr>'; }).join('') + '</table></div>';
  }

  function semanas(r) {
    var l = [], k = lunes(r[0]), fin = r[1] > HOY ? HOY : r[1];
    while (k <= fin) { l.push(k); k = sumar(k, 7); }
    return l.slice(-16);
  }
  function heat(c) {
    var sem = semanas(c.rango), top = c.sitios.slice(0, 10);
    if (!top.length || !sem.length) { $('rp-heat').innerHTML = '<div class="rp-vacio">Sin datos.</div>'; return; }
    var cols = '150px repeat(' + sem.length + ', minmax(0, 1fr))', html = '<div class="hm" style="grid-template-columns:' + cols + '"><span></span>' + sem.map(function (w) { return '<span class="w">S' + isoSem(w) + '</span>'; }).join('');
    var mx = 1; var mat = top.map(function (s) { var a = sem.map(function () { return 0; }); s.ev.forEach(function (e) { var i = sem.indexOf(lunes(e[0])); if (i >= 0) a[i]++; }); a.forEach(function (v) { if (v > mx) mx = v; }); return a; });
    top.forEach(function (s, r) { html += '<span class="l" title="' + esc(s.nombre) + '">' + esc(s.nombre) + '</span>' + mat[r].map(function (v) { return v ? '<i style="background:rgba(38,125,143,' + (0.35 + 0.65 * v / mx).toFixed(2) + ')">' + v + '</i>' : '<i></i>'; }).join(''); });
    $('rp-heat').innerHTML = html + '</div><p class="rp-nota">Fila llena: sitio crónico. Un solo pico: ráfaga puntual.</p>';
  }
  function hist(c) {
    var g = [0, 0, 0, 0]; c.sitios.forEach(function (s) { g[Math.min(s.n, 4) - 1]++; });
    var mx = Math.max.apply(null, g) || 1;
    var etq = ['1 vez', '2 veces', '3 veces', '4 o más'];
    var t = c.sitios.length, ev = c.ev.length, top = Math.max(1, Math.ceil(t * 0.1)), suma = c.sitios.slice(0, top).reduce(function (a, s) { return a + s.n; }, 0);
    $('rp-hist').innerHTML = g.map(function (v, i) { return '<div class="rp-h"><span class="e">' + etq[i] + '</span><span class="bar" style="width:' + Math.round(v / mx * 200) + 'px;background:' + (i >= S.umb - 1 ? '#f18a59' : AZUL) + '"></span><b>' + fmt(v) + '</b></div>'; }).join('') +
      (ev ? '<p class="rp-nota">El 10% de los sitios (' + top + ') concentra el ' + Math.round(suma / ev * 100) + '% de los eventos.</p>' : '');
  }
  function tend(c) {
    var ev = base(), pts = [], i;
    if (S.gran === 'sem') {
      var fin = lunes(c.rango[1] > HOY ? HOY : c.rango[1]), ini = sumar(fin, -7 * 15), ws = {};
      for (i = 0; i < 16; i++) { var w = sumar(ini, 7 * i); ws[w] = { e: 0, s: {} }; pts.push({ k: w, l: 'S' + isoSem(w), o: ws[w] }); }
      ev.forEach(function (e) { var o = ws[lunes(e[0])]; if (o) { o.e++; o.s[e[1]] = 1; } });
    } else {
      var ms = {}; for (i = 1; i <= 12; i++) { var o2 = { e: 0, s: {} }; ms[pad(i)] = o2; pts.push({ k: pad(i), l: MES[i - 1], o: o2 }); }
      ev.forEach(function (e) { var o = ms[e[0].slice(5, 7)]; if (o) { o.e++; o.s[e[1]] = 1; } });
      var ult = Number(D.ultimo.slice(5, 7)); pts = pts.slice(0, ult);
    }
    var n = pts.length, W = 900, H = 200, x0 = 30, dx = (W - 60) / Math.max(n - 1, 1), mx = Math.max.apply(null, pts.map(function (p) { return p.o.e; })) || 1;
    var bw = Math.min(34, dx * 0.6), g = '';
    pts.forEach(function (p, i) { var x = x0 + dx * i, h = p.o.e / mx * 120; g += '<rect x="' + (x - bw / 2) + '" y="' + (150 - h) + '" width="' + bw + '" height="' + h + '" rx="3" fill="' + AZUL + '" opacity=".28"/><text x="' + x + '" y="' + (144 - h) + '" text-anchor="middle" font-size="11" fill="#5B6773">' + p.o.e + '</text><text x="' + x + '" y="172" text-anchor="middle" font-size="11" fill="#5B6773">' + p.l + '</text>'; });
    var line = pts.map(function (p, i) { return (x0 + dx * i) + ',' + (150 - Object.keys(p.o.s).length / mx * 120); }).join(' L');
    g += '<path d="M' + line + '" fill="none" stroke="#f47230" stroke-width="2.5" stroke-linejoin="round"/>';
    pts.forEach(function (p, i) { var y = 150 - Object.keys(p.o.s).length / mx * 120; g += '<circle cx="' + (x0 + dx * i) + '" cy="' + y + '" r="4" fill="#f47230"/><text x="' + (x0 + dx * i) + '" y="' + (y + 17) + '" text-anchor="middle" font-size="11" fill="#c2410c">' + Object.keys(p.o.s).length + '</text>'; });
    $('rp-tend').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Eventos y sitios distintos">' + g + '</svg>' +
      '<p class="rp-nota"><span style="color:' + AZUL + '">■</span> Barras: eventos · <span style="color:#f47230">●</span> Línea: sitios distintos. Si las barras suben y la línea no, son los mismos sitios cayendo más veces; si ambas suben, el problema se está extendiendo.</p>';
  }

  function pintar() { var c = calcular(); kpis(c); tabla(c); detalle(c); heat(c); hist(c); tend(c); }

  function filtros() {
    var meses = {}; D.eventos.forEach(function (e) { meses[e[0].slice(5, 7)] = 1; });
    $('f-per').innerHTML = '<option value="4s">Últimas 4 semanas</option><option value="8s">Últimas 8 semanas</option>' +
      Object.keys(meses).sort().reverse().map(function (m) { return '<option value="m:' + m + '">' + MES_L[Number(m) - 1] + '</option>'; }).join('') + '<option value="todo">Todo 2026</option>';
    $('f-reg').innerHTML = '<option value="">Todas</option>' + D.regiones.slice().sort().map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('');
    $('f-tipo').innerHTML = '<option value="">Todos</option>' + D.tipos.map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('');
    var rd = function () { S.per = $('f-per').value; S.reg = $('f-reg').value; S.tipo = $('f-tipo').value; S.umb = Math.max(2, Number($('f-umb').value) || 3); S.sin = $('f-sin').checked; S.q = $('f-q').value; S.mas = 15; S.sel = null; pintar(); };
    ['f-per', 'f-reg', 'f-tipo', 'f-umb', 'f-sin'].forEach(function (id) { $(id).addEventListener('change', rd); });
    $('f-q').addEventListener('input', rd);
    $('g-sem').addEventListener('click', function () { S.gran = 'sem'; $('g-sem').className = 'act'; $('g-mes').className = ''; pintar(); });
    $('g-mes').addEventListener('click', function () { S.gran = 'mes'; $('g-mes').className = 'act'; $('g-sem').className = ''; pintar(); });
  }

  fetch('/api/repetitividad', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
    if (j.error) { $('rp-msg').textContent = j.error; $('rp-msg').className = 'rp-msg err'; return; }
    D = j.datos; $('rp-msg').hidden = true; $('rp-filtros').hidden = false; $('rp-app').hidden = false;
    $('rp-sub').textContent = 'Hoja Eventos 2026 de ' + D.archivo + ' · último evento: ' + corta(D.ultimo) + ' · sitio = ciudad - sitio A - equipo';
    filtros(); pintar();
  }).catch(function () { $('rp-msg').textContent = 'No se pudo leer el servidor del portal.'; $('rp-msg').className = 'rp-msg err'; });
})();
