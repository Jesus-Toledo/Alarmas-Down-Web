/* Enlaces IRU y RN: segmentos (sitio A - sitio B) que más caen, por semana, por mes, causas y ubicación. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var ML = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var AZUL = '#267D8F', COL = { r: '#dc3c3d', n: '#f18a59', v: '#0aac23' };
  var E = null, S = { meses: {}, reg: '', q: '', sel: null, mas: 60, masMx: 15, masCz: 8 }, mapa = null, listo = false;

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
  function semaforo(d) { return d < 14 ? 'r' : d < 21 ? 'n' : 'v'; }
  var ESTADO = { r: 'Activo', n: 'En observación', v: 'Estable' };
  var hayMes = function () { return Object.keys(S.meses).length > 0; };

  function calcular() {
    var por = {}, q = S.q.trim().toLowerCase();
    E.eventos.forEach(function (e) {
      var sg = E.segs[e[1]];
      if (S.reg && sg[1] !== S.reg) return;
      var t = por[e[1]] || (por[e[1]] = { todos: [], mes: [] });
      t.todos.push(e);
      if (!hayMes() || S.meses[e[0].slice(5, 7)]) t.mes.push(e);
    });
    var out = [];
    Object.keys(por).forEach(function (k) {
      var t = por[k]; if (!t.mes.length) return;
      var sg = E.segs[k]; if (q && sg[0].toLowerCase().indexOf(q) < 0) return;
      var u = t.todos[t.todos.length - 1][0];
      out.push({ id: Number(k), nombre: sg[0], lat: sg[2], lon: sg[3], pts: sg[4] || [], n: t.mes.length, ev: t.mes, primera: t.todos[0][0], ultima: u, sinAl: Math.max(0, dias(u, HOY)) });
    });
    out.sort(function (a, b) { return b.n - a.n || (a.ultima < b.ultima ? 1 : -1); });
    return out;
  }

  function lista(segs) {
    $('en-nseg').textContent = fmt(segs.length) + ' segmentos';
    if (!segs.length) { $('en-lista').innerHTML = '<div class="rp-vacio">Sin segmentos con estos filtros.</div>'; return; }
    var mx = segs[0].n, vis = segs.slice(0, S.mas);
    $('en-lista').innerHTML = vis.map(function (s) {
      return '<div class="rp-f' + (S.sel === s.id ? ' sel' : '') + '" data-id="' + s.id + '"><i class="d ' + semaforo(s.sinAl) + '" title="' + s.sinAl + ' días sin alarma"></i>' +
        '<div class="nm">' + esc(s.nombre) + '<span class="bar" style="width:' + Math.max(4, Math.round(s.n / mx * 100)) + '%"></span></div><b>' + s.n + '</b></div>';
    }).join('') + (segs.length > vis.length ? '<button class="rp-mas" id="en-mas" type="button">Ver más (' + (segs.length - vis.length) + ')</button>' : '');
    Array.prototype.forEach.call(document.querySelectorAll('#en-lista .rp-f'), function (el) {
      el.addEventListener('click', function () { S.sel = S.sel === Number(el.dataset.id) ? null : Number(el.dataset.id); pintar(); });
    });
    if ($('en-mas')) $('en-mas').addEventListener('click', function () { S.mas += 60; pintar(); });
  }

  function kpis(segs, s) {
    function k(v, t, c) { return '<div class="rp-k' + (c ? ' ' + c : '') + '"><b>' + v + '</b><span>' + t + '</span></div>'; }
    if (s) {
      var c = semaforo(s.sinAl);
      $('en-kpis').innerHTML = k(corta(s.primera), 'Primera caída') + k(corta(s.ultima), 'Última alarma') + k(s.sinAl, 'Días sin alarma', c) + k(ESTADO[c], 'Estado actual', c);
    } else {
      var sem = { r: 0, n: 0, v: 0 }, ev = 0; segs.forEach(function (x) { sem[semaforo(x.sinAl)]++; ev += x.n; });
      $('en-kpis').innerHTML = k(fmt(ev), 'Eventos') + k(sem.r, 'Segmentos activos', 'r') + k(sem.n, 'En observación', 'n') + k(sem.v, 'Estables', 'v');
    }
  }

  function grafica(evs) {
    if (!evs.length) { $('en-graf').innerHTML = '<div class="rp-vacio">Sin caídas.</div>'; $('en-tsub').textContent = ''; return; }
    var w0 = lunes(evs[0][0]), w1 = lunes(HOY), cnt = {}, ws = [], k;
    evs.forEach(function (e) { var w = lunes(e[0]); cnt[w] = (cnt[w] || 0) + 1; });
    for (k = w0; k <= w1; k = sumar(k, 7)) ws.push(k);
    var n = ws.length, W = 900, H = 340, x0 = 34, x1 = W - 20, base = 300, top = 24;
    var mx = Math.max.apply(null, ws.map(function (w) { return cnt[w] || 0; })) || 1;
    var dx = n > 1 ? (x1 - x0) / (n - 1) : 0, X = function (i) { return n > 1 ? x0 + dx * i : (x0 + x1) / 2; }, Y = function (v) { return base - v / mx * (base - top); };
    var g = '', i, paso = Math.ceil(n / 26), tk = {};
    for (i = 0; i <= 3; i++) { var v = Math.round(mx * i / 3), y = Y(v); if (tk[v]) continue; tk[v] = 1; g += '<line x1="' + x0 + '" x2="' + x1 + '" y1="' + y + '" y2="' + y + '" stroke="#E7E7E7"/><text x="' + (x0 - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="#5B6773">' + v + '</text>'; }
    var pts = ws.map(function (w, i) { return X(i) + ',' + Y(cnt[w] || 0); });
    g += '<path d="M' + X(0) + ',' + base + ' L' + pts.join(' L') + ' L' + X(n - 1) + ',' + base + ' Z" fill="' + AZUL + '" opacity=".1"/>';
    g += '<path d="M' + pts.join(' L') + '" fill="none" stroke="' + AZUL + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';
    ws.forEach(function (w, i) {
      var v2 = cnt[w] || 0;
      g += '<circle cx="' + X(i) + '" cy="' + Y(v2) + '" r="' + (n > 30 ? 3 : 4) + '" fill="' + AZUL + '"><title>Semana ' + isoSem(w) + ' (' + corta(w) + '): ' + v2 + '</title></circle>';
      if (n <= 26 && v2) g += '<text x="' + X(i) + '" y="' + (Y(v2) - 9) + '" text-anchor="middle" font-size="11" fill="#1a1a1a">' + v2 + '</text>';
      if (i % paso === 0) g += '<text x="' + X(i) + '" y="' + (base + 18) + '" text-anchor="middle" font-size="11" fill="#5B6773">S' + isoSem(w) + '</text>';
    });
    $('en-graf').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Caídas por semana">' + g + '</svg>';
    $('en-tsub').textContent = fmt(evs.length) + ' caídas · de la S' + isoSem(w0) + ' a la S' + isoSem(w1) + ' (semana actual)';
  }

  function matriz(segs) {
    var cols = Object.keys(S.meses).length ? Object.keys(S.meses).sort() : ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].filter(function (m) { return Number(m) <= Number(HOY.slice(5, 7)) || segs.some(function (s) { return s.ev.some(function (e) { return e[0].slice(5, 7) === m; }); }); });
    var vis = segs.slice(0, S.masMx), mx = 1, filas = vis.map(function (s) {
      var a = cols.map(function () { return 0; });
      s.ev.forEach(function (e) { var i = cols.indexOf(e[0].slice(5, 7)); if (i >= 0) a[i]++; });
      a.forEach(function (v) { if (v > mx) mx = v; });
      return { s: s, a: a };
    });
    if (!filas.length) { $('en-mx').innerHTML = '<div class="rp-vacio">Sin datos.</div>'; return; }
    $('en-msub').textContent = 'los ' + vis.length + ' segmentos con más caídas';
    $('en-mx').innerHTML = '<table class="en-mx"><tr><th></th>' + cols.map(function (m) { return '<th>' + ML[Number(m) - 1].slice(0, 3) + '</th>'; }).join('') + '<th>Total</th></tr>' +
      filas.map(function (f) {
        return '<tr class="fila' + (S.sel === f.s.id ? ' sel' : '') + '" data-id="' + f.s.id + '"><td title="' + esc(f.s.nombre) + '">' + esc(f.s.nombre) + '</td>' +
          f.a.map(function (v) { return v ? '<td style="background:rgba(38,125,143,' + (0.15 + 0.75 * v / mx).toFixed(2) + ');color:' + (v / mx > 0.5 ? '#fff' : 'inherit') + '">' + v + '</td>' : '<td></td>'; }).join('') +
          '<td>' + f.s.n + '</td></tr>';
      }).join('') + '</table>' + (segs.length > vis.length ? '<button class="rp-mas" id="en-masmx" type="button">Ver todos (' + (segs.length - vis.length) + ' más)</button>' : '');
    Array.prototype.forEach.call(document.querySelectorAll('#en-mx tr.fila'), function (tr) {
      tr.addEventListener('click', function () { S.sel = S.sel === Number(tr.dataset.id) ? null : Number(tr.dataset.id); pintar(); });
    });
    if ($('en-masmx')) $('en-masmx').addEventListener('click', function () { S.masMx = 9999; pintar(); });
  }

  function causas(evs) {
    var c = {}; evs.forEach(function (e) { c[e[2]] = (c[e[2]] || 0) + 1; });
    var l = Object.keys(c).map(function (k) { return { n: E.causas[k], v: c[k] }; }).sort(function (a, b) { return b.v - a.v; });
    $('en-csub').textContent = l.length + ' causas';
    if (!l.length) { $('en-cau').innerHTML = '<div class="rp-vacio">Sin datos.</div>'; return; }
    var mx = l[0].v, vis = l.slice(0, S.masCz);
    $('en-cau').innerHTML = vis.map(function (x) { return '<div class="en-cz"><div>' + esc(x.n) + '<span class="bar" style="width:' + Math.max(3, Math.round(x.v / mx * 100)) + '%"></span></div><b>' + x.v + '</b></div>'; }).join('') +
      (l.length > vis.length ? '<button class="rp-mas" id="en-mascz" type="button">Ver todas (' + (l.length - vis.length) + ' más)</button>' : '');
    if ($('en-mascz')) $('en-mascz').addEventListener('click', function () { S.masCz = 999; pintar(); });
  }

  /* ---------- mapa: Leaflet si hay internet; si no, puntos sobre una rejilla ---------- */
  var LEAF = 0; // 0 sin intentar, 1 cargando, 2 listo, -1 sin internet
  function cargarLeaflet(cb) {
    if (LEAF === 2) return cb(true); if (LEAF === -1) return cb(false);
    if (LEAF === 1) return;
    LEAF = 1;
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(l);
    var s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    var t = setTimeout(function () { if (LEAF === 1) { LEAF = -1; pintar(); } }, 5000);
    s.onload = function () { clearTimeout(t); LEAF = window.L ? 2 : -1; pintar(); };
    s.onerror = function () { clearTimeout(t); LEAF = -1; pintar(); };
    document.head.appendChild(s);
  }
  /* une los puntos de falla del segmento en una ruta: parte del punto más lejano al centro y va al más cercano */
  function ordenar(l) {
    if (l.length < 3) return l.slice();
    var cx = 0, cy = 0, r = [], rest = l.slice(), i;
    l.forEach(function (q) { cx += q[0]; cy += q[1]; }); cx /= l.length; cy /= l.length;
    var d2 = function (a, b) { return (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]); };
    var k = 0; rest.forEach(function (q, j) { if (d2(q, [cx, cy]) > d2(rest[k], [cx, cy])) k = j; });
    r.push(rest.splice(k, 1)[0]);
    while (rest.length) { var m = 0; for (i = 1; i < rest.length; i++) if (d2(rest[i], r[r.length - 1]) < d2(rest[m], r[r.length - 1])) m = i; r.push(rest.splice(m, 1)[0]); }
    return r;
  }
  function mapaPuntos(segs, s) {
    var pts = segs.filter(function (x) { return x.lat != null; });
    $('en-msg2').textContent = s ? (s.pts.length ? fmt(s.pts.length) + ' puntos de falla de ' + s.nombre + ' (ruta trazada con ellos)' : 'Este segmento no tiene coordenadas') : fmt(pts.length) + ' de ' + fmt(segs.length) + ' segmentos con coordenadas';
    var mx = Math.max.apply(null, pts.map(function (p) { return p.n; })) || 1;
    var radio = function (p) { return 4 + 11 * Math.sqrt(p.n / mx); };
    var color = function (p) { return s ? '#9AA5B1' : COL[semaforo(p.sinAl)]; };
    var SEL = '#1d4ed8';
    if (LEAF === 0) { cargarLeaflet(function () {}); }
    if (LEAF === 2) {
      var el = $('en-map'), Lf = window.L;
      if (!mapa) {
        mapa = { m: Lf.map(el, { zoomControl: true, scrollWheelZoom: false, attributionControl: false }).setView([23.5, -102], 5), c: Lf.layerGroup() };
        Lf.control.attribution({ prefix: false }).addTo(mapa.m);
        Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 14, attribution: '© OSM' }).addTo(mapa.m); mapa.c.addTo(mapa.m);
      }
      mapa.c.clearLayers();
      pts.forEach(function (p) {
        if (s && p.id === s.id) return;
        Lf.circleMarker([p.lat, p.lon], { radius: s ? 4 : radio(p), color: '#fff', weight: 1, fillColor: color(p), fillOpacity: s ? 0.45 : 0.8 }).bindTooltip(esc(p.nombre) + ': ' + p.n).addTo(mapa.c);
      });
      var b = [];
      if (s) {
        var lp = s.pts.length ? s.pts : (s.lat != null ? [[s.lat, s.lon]] : []);
        var ruta = ordenar(lp);
        if (ruta.length > 1) { Lf.polyline(ruta, { color: '#fff', weight: 9, opacity: .9 }).addTo(mapa.c); Lf.polyline(ruta, { color: SEL, weight: 5, opacity: .95 }).addTo(mapa.c); }
        ruta.forEach(function (q, i) {
          var m = Lf.circleMarker(q, { radius: 8, color: '#fff', weight: 2, fillColor: SEL, fillOpacity: 1 }).addTo(mapa.c);
          if (i === 0) m.bindTooltip(esc(s.nombre), { permanent: true, direction: 'top', offset: [0, -8], className: 'en-sel-et' });
          else m.bindTooltip(esc(s.nombre));
          b.push(q);
        });
      } else pts.forEach(function (p) { b.push([p.lat, p.lon]); });
      if (b.length === 1) mapa.m.setView(b[0], 10); else if (b.length) mapa.m.fitBounds(b, { padding: [30, 30], maxZoom: 10 });
      setTimeout(function () { mapa.m.invalidateSize(); }, 50);
      return;
    }
    var W = 700, H = 440, lo0 = -118, lo1 = -86, la0 = 14, la1 = 33, g = '', i;
    var X = function (lo) { return 30 + (lo - lo0) / (lo1 - lo0) * (W - 50); }, Y = function (la) { return 10 + (la1 - la) / (la1 - la0) * (H - 40); };
    for (i = -115; i <= -90; i += 5) g += '<line x1="' + X(i) + '" x2="' + X(i) + '" y1="10" y2="' + (H - 30) + '" stroke="#E3E8EE"/><text x="' + X(i) + '" y="' + (H - 14) + '" text-anchor="middle" font-size="10" fill="#8A95A1">' + Math.abs(i) + '°O</text>';
    for (i = 15; i <= 32; i += 5) g += '<line x1="30" x2="' + (W - 20) + '" y1="' + Y(i) + '" y2="' + Y(i) + '" stroke="#E3E8EE"/><text x="24" y="' + (Y(i) + 3) + '" text-anchor="end" font-size="10" fill="#8A95A1">' + i + '°N</text>';
    pts.slice().sort(function (a, b) { return b.n - a.n; }).forEach(function (p) {
      if (s && p.id === s.id) return;
      g += '<circle cx="' + X(p.lon) + '" cy="' + Y(p.lat) + '" r="' + (s ? 3.5 : radio(p)) + '" fill="' + color(p) + '" fill-opacity="' + (s ? 0.45 : 0.75) + '" stroke="#fff"><title>' + esc(p.nombre) + ': ' + p.n + '</title></circle>';
    });
    if (s) {
      var lp2 = s.pts.length ? s.pts : (s.lat != null ? [[s.lat, s.lon]] : []);
      var rt = ordenar(lp2); if (rt.length > 1) g += '<polyline points="' + rt.map(function (q) { return X(q[1]) + ',' + Y(q[0]); }).join(' ') + '" fill="none" stroke="' + SEL + '" stroke-width="4" stroke-linejoin="round"/>';
      lp2.forEach(function (q) { g += '<circle cx="' + X(q[1]) + '" cy="' + Y(q[0]) + '" r="9" fill="' + SEL + '" stroke="#fff" stroke-width="2"><title>' + esc(s.nombre) + '</title></circle>'; });
      if (lp2.length) g += '<text x="' + X(lp2[0][1]) + '" y="' + (Y(lp2[0][0]) - 14) + '" text-anchor="middle" font-size="12" font-weight="700" fill="' + SEL + '">' + esc(s.nombre) + '</text>';
    }
    if (mapa && mapa.m) { mapa.m.remove(); mapa = null; }
    $('en-map').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Ubicación de segmentos">' + g + '</svg>';
  }

  function pintar() {
    var segs = calcular(), s = segs.filter(function (x) { return x.id === S.sel; })[0] || null;
    if (S.sel !== null && !s) S.sel = null;
    lista(segs);
    $('en-tit').textContent = s ? s.nombre : 'Todos los segmentos';
    $('en-todos').hidden = !s;
    kpis(segs, s);
    var todos = [].concat.apply([], segs.map(function (x) { return x.ev; })).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    var evs = s ? s.ev : todos;
    grafica(evs); matriz(segs); causas(evs); mapaPuntos(segs, s);
    $('en-res').textContent = fmt(todos.length) + ' eventos · punto del mapa: tamaño = caídas, color = estado';
  }

  function filtros() {
    var meses = {}; E.eventos.forEach(function (e) { meses[e[0].slice(5, 7)] = 1; });
    var ms = Object.keys(meses).sort(), box = $('en-mes');
    box.innerHTML = '<button type="button" class="mes-b">Todos los meses</button><div class="mes-p" hidden>' +
      ms.map(function (m) { return '<label><input type="checkbox" value="' + m + '"> ' + ML[Number(m) - 1] + '</label>'; }).join('') + '<button type="button" class="mes-x">Quitar selección</button></div>';
    var b = box.querySelector('.mes-b'), p = box.querySelector('.mes-p');
    var etq = function () { var a = Object.keys(S.meses).sort(); b.textContent = !a.length ? 'Todos los meses' : a.length <= 2 ? a.map(function (m) { return ML[Number(m) - 1]; }).join(', ') : a.length + ' meses'; };
    b.addEventListener('click', function (ev) { ev.stopPropagation(); p.hidden = !p.hidden; });
    p.addEventListener('click', function (ev) { ev.stopPropagation(); });
    document.addEventListener('click', function () { p.hidden = true; });
    Array.prototype.forEach.call(p.querySelectorAll('input'), function (c) {
      c.addEventListener('change', function () { if (c.checked) S.meses[c.value] = 1; else delete S.meses[c.value]; etq(); S.mas = 60; pintar(); });
    });
    p.querySelector('.mes-x').addEventListener('click', function () { S.meses = {}; Array.prototype.forEach.call(p.querySelectorAll('input'), function (c) { c.checked = false; }); etq(); S.mas = 60; pintar(); });
    var regs = {}; E.segs.forEach(function (x) { if (x[1] && !/^sin\s/i.test(x[1])) regs[x[1]] = 1; });
    $('en-reg').innerHTML = '<option value="">Todas</option>' + Object.keys(regs).sort().map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('');
    $('en-reg').addEventListener('change', function () { S.reg = $('en-reg').value; S.sel = null; S.mas = 60; pintar(); });
    $('en-q').addEventListener('input', function () { S.q = $('en-q').value; S.mas = 60; pintar(); });
    $('en-todos').addEventListener('click', function () { S.sel = null; pintar(); });
  }

  function cargar() {
    if (listo) return; listo = true;
    fetch('/api/repetitividad', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      if (j.error) { $('en-msg').textContent = j.error; $('en-msg').className = 'rp-msg err'; return; }
      E = j.datos.enlaces; $('en-msg').hidden = true; $('en-app').hidden = false; filtros(); pintar();
    }).catch(function () { $('en-msg').textContent = 'No se pudo leer el servidor del portal.'; $('en-msg').className = 'rp-msg err'; });
  }

  function pestana(enl) {
    $('tab-rep').hidden = enl; $('tab-enl').hidden = !enl;
    $('tb-rep').className = enl ? '' : 'act'; $('tb-enl').className = enl ? 'act' : '';
    $('rp-sub').textContent = enl ? 'Segmentos IRU y RN (sitio A - sitio B): cuáles caen más, cuándo, por qué y dónde.' : 'Sitios que caen más de una vez, desde cuándo y qué tickets tienen.';
    if (enl) { cargar(); if (mapa && mapa.m) setTimeout(function () { mapa.m.invalidateSize(); }, 50); }
    try { history.replaceState(null, '', enl ? '#enlaces' : '#'); } catch (e) {}
  }
  $('tb-rep').addEventListener('click', function () { pestana(false); });
  $('tb-enl').addEventListener('click', function () { pestana(true); });
  if (location.hash === '#enlaces') pestana(true);
})();
