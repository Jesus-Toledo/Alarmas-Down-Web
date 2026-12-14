/* Reportes semanales dentro del portal: GPON vs Quejas, Inestabilidad GPON e Inestabilidad STB's.
   Leen lo que dejó la última limpieza (Base Consi, RP, STB) y entregan la diapositiva en JPG y PowerPoint. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };

  /* ====================== CONFIGURACIÓN ====================== */
  var MES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var CAUSAS = {
    'cambio acometida gpon': 'Cambio de acometida GPON', 'instalacion ont broadpeak': 'Instalación ONT', 'desconectado en fat/tap': 'Desconectado en FAT/TAP',
    'sin falla al momento': 'Sin falla al momento', 'reparacion de acometida': 'Reparación de acometida', 'cambio de conector': 'Cambio de conector',
    'configuracion wifi': 'Configuración Wifi', 'gen. orden mantenimiento': 'Gen. orden mantenimiento'
  };
  var CAUSA_CORTA = { 'Cambio de acometida GPON': 'Acometida GPON' };
  var FILTRO_QUEJAS = 'quejas', FILTRO_INSTALACIONES = 'instalaciones', VAL_OK = 'si';
  // Historia de totales por semana (lo que antes se capturaba a mano). Semilla: S37 a S43 de 2026.
  var SEMILLA_ONT = {
    '2026-37': { y: 2026, w: 37, total: 142742, warning: 75480, critical: 37904, cp: 29358, huawei: 60318, zte: 55440, nokia: 26984 },
    '2026-38': { y: 2026, w: 38, total: 141905, warning: 75003, critical: 37660, cp: 29242, huawei: 59325, zte: 55648, nokia: 26932 },
    '2026-39': { y: 2026, w: 39, total: 141571, warning: 74648, critical: 37680, cp: 29243, huawei: 59091, zte: 55423, nokia: 27057 },
    '2026-40': { y: 2026, w: 40, total: 141661, warning: 75016, critical: 37095, cp: 29550, huawei: 58903, zte: 55737, nokia: 27021 },
    '2026-41': { y: 2026, w: 41, total: 140589, warning: 74294, critical: 37011, cp: 29284, huawei: 58636, zte: 55313, nokia: 26640 },
    '2026-42': { y: 2026, w: 42, total: 142036, warning: 75330, critical: 37430, cp: 29276, huawei: 59216, zte: 55781, nokia: 27039 },
    '2026-43': { y: 2026, w: 43, total: 141983, warning: 75300, critical: 37515, cp: 29168, huawei: 59120, zte: 55630, nokia: 27233 }
  };
  var C = { INK: '#12233B', GRAY: '#5B6675', BLUE: '#1E4E8C', ALERT: '#C2410C', BORDER: '#D5DCE6', LB: '#9DB4D3', ORG: '#E59A6A', LT: '#C9D5E5', MID: '#6C8CB5', PALE: '#BBCBDE' };
  var CARD = 'background:#FFFFFF;padding:22px 24px;border:1px solid ' + C.BORDER + ';border-radius:16px;display:flex;flex-direction:column;gap:8px';
  var LOGO = '';   // data URI del logo NOC Central si existe logo_noc.png junto al portal

  /* ====================== UTILIDADES ====================== */
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
  var fmt = function (n) { return Number(n).toLocaleString('en-US'); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  var norm = function (s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(); };
  var isoKey = function (y, m, d) { return y + '-' + pad(m) + '-' + pad(d); };
  function parts(key) { var p = key.split('-').map(Number); return { y: p[0], m: p[1], d: p[2] }; }
  function addDays(key, n) { var p = parts(key); var t = new Date(Date.UTC(p.y, p.m - 1, p.d + n)); return isoKey(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); }
  function dow(key) { var p = parts(key); return (new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay() + 6) % 7; }
  function mondayOf(key) { return addDays(key, -dow(key)); }
  function dm(key) { var p = parts(key); return p.d + ' ' + MES_C[p.m - 1]; }
  function isoWeek(key) { var p = parts(key); var t = new Date(Date.UTC(p.y, p.m - 1, p.d)); var day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); var y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 86400000 + 1) / 7); }
  function isoYear(key) { var p = parts(key); var t = new Date(Date.UTC(p.y, p.m - 1, p.d)); var day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); return t.getUTCFullYear(); }
  function rangoTexto(days) { var a = parts(days[0]), b = parts(days[6]); return a.m === b.m ? a.d + '–' + b.d + ' ' + MES_C[b.m - 1] : a.d + ' ' + MES_C[a.m - 1] + '–' + b.d + ' ' + MES_C[b.m - 1]; }
  function labelCausa(raw) { var n = norm(raw); if (CAUSAS[n]) return CAUSAS[n]; return String(raw).replace(/broad\s?peak/ig, ' ').replace(/\s+/g, ' ').trim(); }

  /* ====================== CINTA Y ESTIRAR ====================== */
  function cinta(titulo, der) {
    var logo = LOGO
      ? '<img src="' + LOGO + '" alt="NOC Central" style="height:66px;width:auto">'
      : '<div style="font-size:30px;font-weight:700;color:#FFFFFF;letter-spacing:1px;white-space:nowrap">NOC Central</div>';
    return '<div style="margin:-24px -56px 0 -56px;height:84px;padding:0 56px;background:linear-gradient(90deg,#1E4E8C 0%,#173B6C 62%,#12233B 100%);display:flex;align-items:center;justify-content:space-between;gap:24px;flex:none"><h1 style="font-size:' + (String(titulo).length > 46 ? 44 : 50) + 'px;font-weight:700;line-height:1.1;color:#FFFFFF;white-space:nowrap;margin:0">' + titulo + '</h1><div style="display:flex;align-items:center;gap:28px"><div style="font-size:26px;color:#D5E1F3;display:flex;align-items:center;gap:20px;white-space:nowrap">' + (der || '') + '</div>' + logo + '</div></div>';
  }
  function estirar(html) {
    var tpl = document.createElement('template'); tpl.innerHTML = html.trim();
    var root = tpl.content.firstElementChild; if (!root) return html;
    var st = function (e) { return e.getAttribute('style') || ''; };
    var add = function (e, p) { e.setAttribute('style', st(e).replace(/;?\s*$/, ';') + p); };
    var esCard = function (e) { return /border-radius:16px/.test(st(e)) && /border:1px solid/.test(st(e)); };
    var esFlex = function (e) { return /display:flex/.test(st(e)); }, esCol = function (e) { return /flex-direction:column/.test(st(e)); }, tieneFlex = function (e) { return /(^|;)\s*flex:/.test(st(e)); };
    var hijos = function (e) { return Array.prototype.slice.call(e.children); };
    var tarjeta = function (c) {
      hijos(c).forEach(function (x, i) {
        if (i === 0) return;
        var lista = esFlex(x) && esCol(x) && x.children.length >= 6;
        if (lista) add(x, 'flex:1 1 auto;justify-content:space-between;');
        else if (!/position:absolute/.test(st(x))) add(x, 'margin-top:auto;margin-bottom:auto;');
      });
    };
    var columna = function (c) {
      hijos(c).forEach(function (h) {
        if (esCard(h)) { if (!tieneFlex(h)) add(h, 'flex:1 1 auto;'); tarjeta(h); }
        else if (esFlex(h) && !esCol(h)) { hijos(h).forEach(function (x) { if (esCard(x)) tarjeta(x); }); }
      });
    };
    var hayPrincipal = hijos(root).slice(1).some(function (k) { return /(^|;)\s*flex:\s*1(;|\s)/.test(st(k)); });
    hijos(root).forEach(function (k, i) {
      if (i === 0) return;
      var t = st(k);
      if (/position:absolute/.test(t) || /flex:none/.test(t)) return;
      if (hayPrincipal && !tieneFlex(k)) { add(k, 'flex:none;'); return; }
      add(k, tieneFlex(k) ? 'min-height:0;' : 'flex:1 1 auto;min-height:0;');
      if (esFlex(k) && !esCol(k)) { hijos(k).forEach(function (c) { if (esCard(c)) tarjeta(c); else if (esFlex(c) && esCol(c)) columna(c); }); }
      else if (esCard(k)) tarjeta(k);
    });
    return root.outerHTML;
  }
  var SLIDE_ROOT = 'class="slide" style="width:1920px;height:1080px;overflow:hidden;background:#F5F7FA;color:' + C.INK + ';font-family:\'Barlow\',Arial,sans-serif;padding:24px 56px 36px;display:flex;flex-direction:column;gap:16px;box-sizing:border-box"';
  function lerp(a, b, t) { return a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }); }
  function hex(c) { return '#' + c.map(function (v) { return v.toString(16).padStart(2, '0'); }).join('').toUpperCase(); }
  function ramp(v, max) { var t = Math.sqrt(v / (max || 1)); var c = t < 0.5 ? lerp([253, 241, 234], [229, 154, 106], t / 0.5) : lerp([229, 154, 106], [194, 65, 12], (t - 0.5) / 0.5); return { c: hex(c), t: t }; }

  /* ====================== REPORTE 1 · GPON vs Quejas ====================== */
  // grupos: [fecha, semana, región, tipo(norm), causa, val, n]
  function filasGq(grupos) {
    return grupos.map(function (g) { return { k: g[0], s: g[1], r: g[2], t: g[3], d: g[4], v: g[5], c: g[6] }; });
  }
  function calcularGq(rows, weekStart) {
    var days = []; for (var i = 0; i < 7; i++) days.push(addDays(weekStart, i));
    var pos = {}; days.forEach(function (k, i) { pos[k] = i; });
    var enSem = rows.filter(function (r) { return pos[r.k] !== undefined; });
    var sems = {}; enSem.forEach(function (r) { if (r.s != null) sems[r.s] = 1; });
    if (Object.keys(sems).length > 1) { var w = isoWeek(weekStart); enSem = enSem.filter(function (r) { return r.s === w; }); }
    var z = function () { return [0, 0, 0, 0, 0, 0, 0]; };
    var qd = z(), idd = z(), dd = z(), reg = {}, cau = {}, n = 0;
    enSem.forEach(function (r) {
      var i = pos[r.k], c = r.c || 1; n += c;
      var t = norm(r.t);
      if (t === FILTRO_QUEJAS) { qd[i] += c; var g = labelRegion(r.r); (reg[g] || (reg[g] = z()))[i] += c; }
      else if (t === FILTRO_INSTALACIONES) { idd[i] += c; }
      if (r.d !== '' && norm(r.v) === VAL_OK) { dd[i] += c; var l = labelCausa(r.d); (cau[l] || (cau[l] = z()))[i] += c; }
    });
    var regions = Object.keys(reg).map(function (nm) { return { name: nm, vals: reg[nm], total: sum(reg[nm]) }; }).sort(function (a, b) { return b.total - a.total; });
    var causes = Object.keys(cau).map(function (nm) { return { name: nm, byDay: cau[nm], total: sum(cau[nm]) }; }).sort(function (a, b) { return b.total - a.total; });
    return { weekStart: weekStart, days: days, qd: qd, idd: idd, dd: dd, regions: regions, causes: causes, filasSemana: n };
  }
  var REGIONES = { OCCIDENTE: 'Occidente', PACIFICO: 'Pacífico', BAJIO: 'Bajío', NORTE: 'Norte', CDMX: 'CDMX', SURESTE: 'Sureste', GOLFO: 'Golfo', CENTRO: 'Centro', TCO: 'TCO', PENINSULA: 'Península', SONORA: 'Sonora', SINALOA: 'Sinaloa' };
  function labelRegion(r) { var k = norm(r).toUpperCase(); if (REGIONES[k]) return REGIONES[k]; var t = String(r == null ? '' : r).trim(); return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(); }

  function slideGq(d) {
    var days = d.days;
    var qmax = Math.max.apply(null, d.qd), qi = d.qd.indexOf(qmax);
    var rng = rangoTexto(days);
    var top = d.causes.slice(0, 8), rest = d.causes.slice(8);
    var filas = top.map(function (c, i) { return { n: esc(c.name), v: c.total, l: c.byDay[qi], col: i < 3 ? C.BLUE : C.LB }; });
    if (rest.length) filas.push({ n: 'Otros (' + rest.length + ' ' + (rest.length === 1 ? 'categoría' : 'categorías') + ')', v: sum(rest.map(function (x) { return x.total; })), l: sum(rest.map(function (x) { return x.byDay[qi]; })), col: C.LT });
    var maxF = Math.max.apply(null, [1].concat(filas.map(function (f) { return f.v; })));
    var ultimoLbl = dm(days[qi]);
    var filasHTML = filas.map(function (f) { return '<div style="display:flex;align-items:center;gap:12px;height:42px;border-top:1px solid #E6EAF0"><p style="width:362px;font-size:26px;font-weight:500;color:' + C.INK + '">' + f.n + '</p><div style="width:500px;display:flex;align-items:center;gap:12px"><div style="width:' + Math.max(f.v / maxF * 400, 3).toFixed(1) + 'px;height:26px;background:' + f.col + ';border-radius:4px"></div><p style="font-size:26px;font-weight:700;color:' + C.INK + '">' + fmt(f.v) + '</p></div><p style="width:176px;height:42px;line-height:42px;background:#FDF1EA;font-size:28px;font-weight:700;color:' + C.ALERT + ';text-align:center">' + (f.l ? fmt(f.l) : '–') + '</p></div>'; }).join('');
    var totDef = sum(d.dd);
    var tabla = '<div style="' + CARD + ';gap:6px">' +
      '<h3 style="font-size:30px;font-weight:700;color:' + C.INK + '">Definitivos de ONT´s por causa</h3>' +
      '<div style="display:flex;align-items:center;gap:12px"><p style="width:362px;font-size:24px;color:' + C.GRAY + '">Causa</p><p style="width:500px;font-size:24px;color:' + C.GRAY + '">Total ' + rng + '</p><p style="width:176px;font-size:24px;font-weight:700;color:' + C.ALERT + ';text-align:center">' + ultimoLbl + '</p></div>' +
      '<div style="display:flex;flex-direction:column">' + filasHTML +
      '<div style="display:flex;align-items:center;gap:12px;height:46px;border-top:2px solid ' + C.INK + '"><p style="width:362px;font-size:28px;font-weight:700;color:' + C.INK + '">Total</p><div style="width:500px"><p style="font-size:30px;font-weight:700;color:' + C.INK + '">' + fmt(totDef) + '</p></div><p style="width:176px;height:46px;line-height:46px;background:#FDF1EA;font-size:30px;font-weight:700;color:' + C.ALERT + ';text-align:center">' + fmt(d.dd[qi]) + '</p></div></div>' +
      '</div>';
    var c1 = d.causes[0];
    var nz = d.idd.map(function (v, i) { return [v, i]; }).filter(function (x) { return x[0] > 0; });
    var txtInst = '<b>Instalaciones:</b> sin datos.';
    if (nz.length) { var a = nz[0][0], b = nz[nz.length - 1][0]; txtInst = a === b ? '<b>Instalaciones:</b> se mantienen en ' + fmt(a) + '.' : '<b>Instalaciones:</b> ' + (b < a ? 'bajan' : 'suben') + ' de ' + fmt(a) + ' a ' + fmt(b) + '.'; }
    var itm = function (col, t) { return '<div style="flex:1;display:flex;gap:14px;align-items:stretch"><div style="width:8px;background:' + col + ';border-radius:4px"></div><p style="flex:1;font-size:26px;line-height:1.2;color:' + C.INK + '">' + t + '</p></div>'; };
    var hall = '<div style="' + CARD + ';gap:8px;width:614px"><h3 style="font-size:30px;font-weight:700;color:' + C.INK + '">Hallazgos</h3><div style="display:flex;flex-direction:column;gap:6px">' +
      itm(C.ALERT, '<b>' + dm(days[qi]) + ':</b> pico de quejas, ' + fmt(qmax) + ' en total.') +
      (c1 ? itm(C.ALERT, '<b>' + (CAUSA_CORTA[c1.name] || esc(c1.name)) + ':</b> causa #1, con ' + fmt(c1.total) + '.') : '') +
      itm(C.BLUE, txtInst) + '</div></div>';
    var ini = d.idd.findIndex(function (v) { return v > 0; }), fin = d.idd.length - 1 - d.idd.slice().reverse().findIndex(function (v) { return v > 0; });
    var inst = '';
    if (ini >= 0) {
      var vals = d.idd.slice(ini, fin + 1), mx = Math.max.apply(null, vals), n = vals.length;
      var xs = vals.map(function (_, i) { return n === 1 ? 160 : 40 + Math.min(52, 240 / (n - 1)) * i; });
      var ys = vals.map(function (v) { return 76 - v / mx * 40; });
      var line = 'M' + xs.map(function (x, i) { return x.toFixed(1) + ',' + ys[i].toFixed(1); }).join(' L');
      var pts = xs.map(function (x, i) { return '<circle cx="' + x.toFixed(1) + '" cy="' + ys[i].toFixed(1) + '" r="' + (i === n - 1 ? 8 : 6) + '" fill="' + (i === n - 1 ? C.ALERT : C.GRAY) + '"/>'; }).join('');
      var lab = xs.map(function (x, i) { return '<div style="position:absolute;left:' + (x - 32).toFixed(1) + 'px;top:' + (ys[i] - 33).toFixed(1) + 'px;width:64px;text-align:center;font-size:24px;line-height:29px;font-weight:700;color:' + (i === n - 1 ? C.ALERT : C.INK) + '">' + fmt(vals[i]) + '</div>'; }).join('');
      var dl = xs.map(function (x, i) { return '<div style="position:absolute;left:' + (x - 32).toFixed(1) + 'px;top:79px;width:64px;text-align:center;font-size:24px;line-height:29px;color:' + C.GRAY + '">' + parts(days[ini + i]).d + '</div>'; }).join('');
      inst = '<div style="position:relative;width:320px;height:108px"><svg width="320" height="108" viewBox="0 0 320 108" aria-label="Instalaciones con ONT´s alarmadas por día"><path d="' + line + ' L' + xs[n - 1].toFixed(1) + ',80 L' + xs[0].toFixed(1) + ',80 Z" fill="#E6EAF0"/><path d="' + line + '" fill="none" stroke="' + C.GRAY + '" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>' + pts + '</svg>' + lab + dl + '</div>';
    }
    var instCard = '<div style="' + CARD + ';width:500px;gap:4px"><p style="font-size:24px;font-weight:700;color:' + C.GRAY + '">Instalaciones con ONT´s alarmadas</p>' + inst + '</div>';
    var left = '<div style="flex:1;display:flex;flex-direction:column;gap:16px">' + tabla + '<div style="display:flex;gap:16px">' + hall + instCard + '</div></div>';
    var kpi = function (c, n, l) { return '<div style="flex:1;background:#FFFFFF;padding:10px 16px 12px;border:1px solid ' + C.BORDER + ';border-top:6px solid ' + c + ';border-radius:16px;display:flex;flex-direction:column;gap:2px"><p style="font-size:52px;font-weight:700;color:' + C.INK + ';line-height:1.05">' + n + '</p><p style="font-size:24px;color:' + C.GRAY + '">' + l + '</p></div>'; };
    var kp = '<div style="display:flex;gap:16px">' + kpi(C.LB, fmt(totDef), 'Definitivos') + kpi(C.BLUE, fmt(sum(d.qd)), 'Quejas') + kpi('#5B6675', fmt(sum(d.idd)), 'Instalaciones') + '</div>';
    var t3 = d.causes.slice(0, 3), tr = d.causes.slice(3);
    var trV = sum(tr.map(function (x) { return x.total; }));
    var T = function (n, v, w, h, dark) { var bg = dark ? C.BLUE : C.LT, c = dark ? '#FFFFFF' : C.INK; return '<div style="width:' + w + 'px;height:' + h + 'px;background:' + bg + ';border-radius:6px;padding:8px;display:flex;flex-direction:column;gap:2px;box-sizing:border-box"><p style="font-size:24px;font-weight:600;color:' + c + '">' + n + '</p><p style="font-size:30px;font-weight:700;color:' + c + '">' + fmt(v) + '</p></div>'; };
    var tree = '';
    if (t3.length === 3) {
      var a3 = t3[0].total, b3 = t3[1].total, cc = t3[2].total, o = trV;
      var cl = function (w) { return Math.max(150, Math.min(592 - 150, w)); };
      var w1 = cl(Math.round(592 * a3 / (a3 + b3))), w3 = cl(Math.round(592 * cc / (cc + o || 1)));
      var s1 = a3 + b3, s2 = cc + o, H = 248;
      var h1 = Math.max(110, Math.min(H - 110, Math.round(H * s1 / (s1 + s2)))), h2 = H - h1;
      tree = '<div style="display:flex;flex-direction:column;gap:4px"><div style="display:flex;gap:4px">' + T(esc(t3[0].name), a3, w1, h1, true) + T(esc(t3[1].name), b3, 592 - w1, h1, true) + '</div><div style="display:flex;gap:4px">' + T(esc(t3[2].name), cc, w3, h2, true) + T('Otros (' + tr.length + ' ' + (tr.length === 1 ? 'categoría' : 'categorías') + ')', o, 592 - w3, h2, false) + '</div></div>';
    }
    var treeCard = '<div style="' + CARD + '"><h3 style="font-size:30px;font-weight:700;color:' + C.INK + '">Definitivos por causa</h3>' + tree + '</div>';
    var top5 = d.regions.slice(0, 5);
    var hmax = Math.max.apply(null, [1].concat([].concat.apply([], top5.map(function (r) { return r.vals; }))));
    var hdr = '<div style="display:flex;gap:4px;align-items:center"><div style="width:112px"></div>' + days.map(function (k, i) { return i === qi ? '<p style="width:64px;font-size:24px;font-weight:700;color:#FFFFFF;background:' + C.ALERT + ';border-radius:6px;text-align:center">' + parts(k).d + '</p>' : '<p style="width:64px;font-size:24px;color:' + C.GRAY + ';text-align:center">' + parts(k).d + '</p>'; }).join('') + '</div>';
    var rowsH = top5.map(function (r) { return '<div style="display:flex;gap:4px;align-items:center"><p style="width:112px;font-size:24px;font-weight:600;color:' + C.INK + '">' + esc(r.name) + '</p>' + r.vals.map(function (v) { var q = ramp(v, hmax); return '<p style="width:64px;height:28px;line-height:28px;background:' + q.c + ';border-radius:4px;font-size:24px;font-weight:700;color:' + (q.t >= 0.62 ? '#FFFFFF' : C.INK) + ';text-align:center">' + fmt(v) + '</p>'; }).join('') + '</div>'; }).join('');
    var heat = '<div style="' + CARD + ';flex:1;gap:4px"><p style="font-size:24px;font-weight:700;color:' + C.GRAY + '">Quejas con ONT´s alarmadas · top 5 regiones</p>' + hdr + rowsH + '</div>';
    var right = '<div style="width:646px;display:flex;flex-direction:column;gap:16px">' + kp + treeCard + heat + '</div>';
    return estirar('<div ' + SLIDE_ROOT + '>' + cinta('Problemas de Inestabilidad GPON vs Quejas', 'Semana ' + isoWeek(d.weekStart)) + '<div style="display:flex;gap:32px">' + left + right + '</div></div>');
  }

  /* ====================== REPORTE 2 · Inestabilidad GPON ====================== */
  function histPunto(h) { return { total: h.total, warning: h.warning, critical: h.critical, cp: h.cp, huawei: h.huawei, zte: h.zte, nokia: h.nokia }; }
  function armarOnt(sel, archivo, hist, baseM) {
    var mapa = {}, k, h;
    for (k in SEMILLA_ONT) { h = SEMILLA_ONT[k]; mapa[k] = Object.assign({ y: h.y, w: h.w }, histPunto(h)); }
    for (k in (hist || {})) { h = hist[k]; mapa[k] = Object.assign({ y: h.y, w: h.w }, histPunto(h)); }
    for (k in (archivo || {})) { h = archivo[k]; mapa[k] = Object.assign({ y: h.y, w: h.w }, histPunto(h)); }
    var claves = Object.keys(mapa).map(function (x) { return mapa[x]; }).sort(function (a, b) { return a.y - b.y || a.w - b.w; });
    var idx = claves.findIndex(function (x) { return x.y === sel.y && x.w === sel.w; });
    var ult = claves.slice(Math.max(0, idx - 6), idx + 1);
    var prev = idx > 0 ? claves[idx - 1] : null;
    var regiones = Object.keys(sel.reg).map(function (n) { return { name: esc(n), total: sel.reg[n] }; }).sort(function (a, b) { return b.total - a.total; });
    var adm = {}; Object.keys(sel.adm).forEach(function (n) { adm[esc(n)] = sel.adm[n]; });
    return { y: sel.y, w: sel.w, fin: sel.fin, total: sel.total, warning: sel.warning, critical: sel.critical, cp: sel.cp, huawei: sel.huawei, zte: sel.zte, nokia: sel.nokia,
      regiones: regiones, adm: adm, prev: prev ? Object.assign({ w: prev.w }, histPunto(prev)) : null, historia: ult.map(function (x) { return { w: x.w, total: x.total }; }), baseM: baseM };
  }
  function posEtiquetas(vals, ys) {
    var n = vals.length, pos = [], i;
    for (i = 0; i < n; i++) {
      var l = i > 0 ? vals[i - 1] : null, r = i < n - 1 ? vals[i + 1] : null; var nb = [l, r].filter(function (x) { return x != null; }); var up;
      if (!nb.length) up = true; else if (nb.length === 1) up = vals[i] >= nb[0]; else if (vals[i] >= Math.max.apply(null, nb)) up = true; else if (vals[i] <= Math.min.apply(null, nb)) up = false; else up = vals[i] >= (nb[0] + nb[1]) / 2; pos.push(up);
    }
    for (i = 1; i < n; i++) { if (pos[i] === pos[i - 1] && Math.abs(ys[i] - ys[i - 1]) < 30) pos[i] = !pos[i]; }
    return pos;
  }
  function slideOnt(d) {
    var total = d.total, p = d.prev;
    var dif = p ? total - p.total : 0, pct = p ? dif / p.total * 100 : 0;
    var signo = function (v) { return v > 0 ? '+' : v < 0 ? '−' : ''; };
    var fpct = function (v) { return signo(v) + Math.abs(v).toFixed(2) + '%'; };
    var flecha = dif > 0 ? '▲' : dif < 0 ? '▼' : '●';
    var colDif = dif > 0 ? C.ALERT : C.BLUE;
    var kpi = '<div style="' + CARD + ';gap:6px"><h3 style="font-size:28px;font-weight:600;color:' + C.GRAY + '">ONT\'s con problemas</h3><p style="font-size:80px;font-weight:700;color:' + C.BLUE + ';line-height:1">' + fmt(total) + '</p><p style="font-size:28px;font-weight:700;color:' + colDif + '">' + (p ? flecha + ' ' + signo(dif) + fmt(Math.abs(dif)) + ' vs S' + p.w + ' (' + fpct(pct) + ')' : 'Sin semana anterior') + '</p></div>';
    var admTop = Object.keys(d.adm).map(function (k) { return [k, d.adm[k]]; }).filter(function (e) { return e[1] > 0; }).sort(function (x, y) { return y[1] - x[1]; }).slice(0, 5);
    var fila = function (n, v, hl) { return '<div style="display:flex;justify-content:space-between;align-items:center;padding:2px 12px;border-radius:8px;' + (hl ? 'background:#FBEDE5;border:2px dashed ' + C.ALERT + ';' : 'background:#F5F7FA;border:2px solid #F5F7FA;') + '"><p style="font-size:26px;font-weight:600;color:' + (hl ? C.ALERT : C.INK) + '">' + n + '</p><p style="font-size:26px;font-weight:700;color:' + (hl ? C.ALERT : C.INK) + '">' + fmt(v) + '</p></div>'; };
    var adm = '<div style="' + CARD + ';gap:10px;flex:1"><h3 style="font-size:28px;font-weight:600;color:' + C.GRAY + '">Estado administrativo</h3>' + admTop.map(function (e) { return fila(e[0], e[1], e[0] === 'PCN'); }).join('') + '</div>';
    var izq = '<div style="width:400px;display:flex;flex-direction:column;gap:16px">' + kpi + adm + '</div>';
    var mx = d.regiones.length ? d.regiones[0].total : 1;
    var rowsR = d.regiones.map(function (r, i) { return '<div style="display:flex;align-items:center;gap:12px"><p style="width:130px;font-size:26px;font-weight:600;color:' + C.INK + '">' + r.name + '</p><div style="width:' + Math.max(r.total / mx * 480, 3).toFixed(1) + 'px;height:26px;background:' + (i < 3 ? C.BLUE : C.LB) + ';border-radius:4px"></div><p style="font-size:26px;font-weight:700;color:' + C.INK + '">' + fmt(r.total) + '</p></div>'; }).join('\n');
    var reg = '<div style="' + CARD + ';gap:10px;flex:1"><div style="display:flex;justify-content:space-between;align-items:baseline"><h3 style="font-size:30px;font-weight:700;color:' + C.INK + '">ONT\'s por región</h3></div><div style="display:flex;flex-direction:column;gap:4px">' + rowsR + '</div></div>';
    var circ = 2 * Math.PI * 90, pw = d.warning / total, pc = d.critical / total, pk = d.cp / total;
    var lw = pw * circ, lc = pc * circ, lk = pk * circ;
    var ang = [pw / 2, pw + pc / 2, pw + pc + pk / 2].map(function (f) { return f * 2 * Math.PI; });
    var pxy = function (a) { return [150 + 90 * Math.sin(a), 150 - 90 * Math.cos(a) + 9]; };
    var tx = function (a, v, col) { var q = pxy(a); return '<text x="' + q[0].toFixed(1) + '" y="' + q[1].toFixed(1) + '" text-anchor="middle" font-size="27" font-weight="700" fill="' + col + '" font-family="Barlow, Arial, sans-serif">' + fmt(v) + '</text>'; };
    var dona = '<svg width="260" height="260" viewBox="0 0 300 300" aria-label="Nivel de criticidad"><g transform="rotate(-90 150 150)" fill="none" stroke-width="100"><circle cx="150" cy="150" r="90" stroke="' + C.LB + '" stroke-dasharray="' + lw.toFixed(1) + ' ' + (circ - lw).toFixed(1) + '" stroke-dashoffset="0"/><circle cx="150" cy="150" r="90" stroke="' + C.ORG + '" stroke-dasharray="' + lc.toFixed(1) + ' ' + (circ - lc).toFixed(1) + '" stroke-dashoffset="' + (-lw).toFixed(1) + '"/><circle cx="150" cy="150" r="90" stroke="' + C.ALERT + '" stroke-dasharray="' + lk.toFixed(1) + ' ' + (circ - lk).toFixed(1) + '" stroke-dashoffset="' + (-(lw + lc)).toFixed(1) + '"/></g>' + tx(ang[0], d.warning, C.INK) + tx(ang[1], d.critical, C.INK) + tx(ang[2], d.cp, '#FFFFFF') + '</svg>';
    var leg = function (c, n) { return '<div style="display:flex;gap:8px;align-items:center"><div style="width:16px;height:16px;background:' + c + ';border-radius:4px"></div><p style="font-size:26px;font-weight:600;color:' + C.INK + '">' + n + '</p></div>'; };
    var crit = '<div style="' + CARD + ';gap:10px;width:440px"><h3 style="font-size:30px;font-weight:700;color:' + C.INK + '">Nivel de criticidad</h3><div style="display:flex;justify-content:center">' + dona + '</div><div style="display:flex;justify-content:center;gap:16px">' + leg(C.LB, 'Warning') + leg(C.ORG, 'Critical') + leg(C.ALERT, 'Critical+') + '</div></div>';
    var fila1 = '<div style="display:flex;gap:32px">' + izq + reg + crit + '</div>';
    var H = d.historia, vals = H.map(function (h) { return h.total; }), n = vals.length;
    var mn = Math.min.apply(null, vals), mxv = Math.max.apply(null, vals), rg = (mxv - mn) || 1;
    var xs = vals.map(function (_, i) { return n === 1 ? 285 : 50 + (470 / (n - 1)) * i; });
    var ys = vals.map(function (v) { return 140 - (v - mn) / rg * 88; });
    var pos = posEtiquetas(vals, ys);
    var iMin = vals.indexOf(mn);
    var line = 'M' + xs.map(function (x, i) { return x.toFixed(1) + ',' + ys[i].toFixed(1); }).join(' L');
    var circ2 = xs.map(function (x, i) { return '<circle cx="' + x.toFixed(1) + '" cy="' + ys[i].toFixed(1) + '" r="8" fill="' + (i === iMin ? C.ALERT : C.BLUE) + '"/>'; }).join('');
    var etq = xs.map(function (x, i) { return '<text x="' + x.toFixed(1) + '" y="' + (pos[i] ? ys[i] - 14 : ys[i] + 32).toFixed(1) + '" text-anchor="middle" font-size="24" font-weight="700" fill="' + (i === iMin ? C.ALERT : C.INK) + '" font-family="Barlow, Arial, sans-serif">' + fmt(vals[i]) + '</text>'; }).join('');
    var sem = xs.map(function (x, i) { return '<text x="' + x.toFixed(1) + '" y="206" text-anchor="middle" font-size="24" fill="' + C.GRAY + '" font-family="Barlow, Arial, sans-serif">S' + H[i].w + '</text>'; }).join('');
    var evo = '<div style="' + CARD + ';gap:10px;width:620px"><div style="display:flex;justify-content:space-between;align-items:baseline"><h3 style="font-size:30px;font-weight:700;color:' + C.INK + '">Evolución semanal</h3><p style="font-size:24px;color:' + C.GRAY + '">Escala ajustada a la serie</p></div><svg width="570" height="214" viewBox="0 0 570 214" aria-label="Evolución semanal"><path d="' + line + ' L' + xs[n - 1].toFixed(1) + ',178 L' + xs[0].toFixed(1) + ',178 Z" fill="#DCE6F3"/><path d="' + line + '" fill="none" stroke="' + C.BLUE + '" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>' + circ2 + etq + sem + '</svg></div>';
    var vt = d.huawei + d.zte + d.nokia || 1;
    var vp = [d.huawei, d.zte, d.nokia].map(function (v) { return Math.round(v / vt * 100); });
    var seg = function (w, bg, tc, t) { return '<div style="width:' + w + 'px;background:' + bg + ';display:flex;align-items:center;justify-content:center"><p style="font-size:26px;font-weight:700;color:' + tc + '">' + t + '</p></div>'; };
    var vrow = function (c, nm, v) { return '<div style="display:flex;justify-content:space-between;align-items:center"><div style="display:flex;gap:12px;align-items:center"><div style="width:16px;height:16px;background:' + c + ';border-radius:4px"></div><p style="font-size:26px;font-weight:600;color:' + C.INK + '">' + nm + '</p></div><p style="font-size:26px;font-weight:700;color:' + C.INK + '">' + fmt(v) + '</p></div>'; };
    var ven = '<div style="' + CARD + ';gap:10px;width:360px"><h3 style="font-size:30px;font-weight:700;color:' + C.INK + '">ONT\'s por vendor</h3><div style="display:flex;height:56px;border-radius:8px;overflow:hidden">' + seg((d.huawei / vt * 360).toFixed(0), C.BLUE, '#FFFFFF', vp[0] + '%') + seg((d.zte / vt * 360).toFixed(0), C.MID, C.INK, vp[1] + '%') + seg((d.nokia / vt * 360).toFixed(0), C.PALE, C.INK, vp[2] + '%') + '</div><div style="display:flex;flex-direction:column;gap:10px;margin-top:6px">' + vrow(C.BLUE, 'Huawei', d.huawei) + vrow(C.MID, 'ZTE', d.zte) + vrow(C.PALE, 'Nokia', d.nokia) + '</div></div>';
    var estable = p && Math.abs(pct) < 1;
    var top3 = d.regiones.slice(0, 3), sh3 = Math.round(sum(top3.map(function (r) { return r.total; })) / total * 100);
    var nombres3 = top3.length >= 3 ? top3[0].name + ', ' + top3[1].name + ' y ' + top3[2].name : top3.map(function (r) { return r.name; }).join(' y ');
    var dC = p ? d.critical - p.critical : 0, dK = p ? d.cp - p.cp : 0;
    var txtD = function (nm, v) { return v === 0 ? nm + ' sin cambio' : nm + ' ' + (v > 0 ? 'sube +' : 'baja −') + fmt(Math.abs(v)); };
    var itm = function (col, t) { return '<div style="display:flex;gap:16px;align-items:flex-start"><div style="width:8px;height:56px;background:' + col + ';border-radius:4px"></div><p style="flex:1;font-size:26px;line-height:1.25;color:' + C.INK + '">' + t + '</p></div>'; };
    var share = d.baseM > 0 ? total / (d.baseM * 1e6) * 100 : null;
    var baseTxt = share != null ? ', equivalente a ≈' + share.toFixed(1) + '% de la base de ' + d.baseM.toFixed(2) + ' M ONT\'s' : '';
    var h1 = p ? itm(C.BLUE, '<b>Total ' + (estable ? 'estable' : dif > 0 ? 'al alza' : 'a la baja') + ':</b> ' + fpct(pct) + ' vs S' + p.w + baseTxt + '.')
      : itm(C.BLUE, '<b>Total:</b> ' + fmt(total) + ' ONT\'s con problemas' + baseTxt + '.');
    var hall = '<div style="' + CARD + ';gap:10px;flex:1"><h3 style="font-size:30px;font-weight:700;color:' + C.INK + '">Hallazgos</h3>' + h1 +
      itm(C.ALERT, '<b>Concentración:</b> ' + nombres3 + ' suman el ' + sh3 + '% de los casos.') +
      itm(C.ALERT, '<b>Severidad:</b> Warning pesa ' + Math.round(d.warning / total * 100) + '%' + (p ? '; ' + txtD('Critical', dC) + ' y ' + txtD('Critical+', dK) + '.' : '.')) + '</div>';
    var fila2 = '<div style="display:flex;gap:32px">' + evo + ven + hall + '</div>';
    return estirar('<div ' + SLIDE_ROOT + '>' + cinta('Problemas de inestabilidad GPON', 'Semana ' + d.w) + fila1 + fila2 + '</div>');
  }

  /* ====================== REPORTE 3 · Inestabilidad STB's ====================== */
  function histStb(h) { return { y: h.y, w: h.w, total: h.total, normal: h.normal, warning: h.warning, critical: h.critical, cp: h.cp }; }
  function armarStb(sel, archivo, hist) {
    var mapa = {}, k;
    for (k in (hist || {})) mapa[k] = histStb(hist[k]);
    for (k in (archivo || {})) mapa[k] = histStb(archivo[k]);
    var kp = addDays(sel.fin, -7), pid = isoYear(kp) + '-' + isoWeek(kp);
    var prev = mapa[pid] || null, aviso = null;
    if (prev) {
      var otras = Object.keys(mapa).map(function (x) { return mapa[x]; }).filter(function (h) { return h.y * 100 + h.w < prev.y * 100 + prev.w; }).sort(function (a, b) { return a.y * 100 + a.w - (b.y * 100 + b.w); }).slice(-4).map(function (h) { return h.total; }).sort(function (a, b) { return a - b; });
      if (otras.length >= 2) {
        var med = otras.length % 2 ? otras[(otras.length - 1) / 2] : (otras[otras.length / 2 - 1] + otras[otras.length / 2]) / 2;
        if (prev.total < med * 0.5) aviso = 'La semana anterior (S' + prev.w + ') tiene solo ' + fmt(prev.total) + " STB's, frente a " + fmt(otras[0]) + '–' + fmt(otras[otras.length - 1]) + ' en las semanas previas. Puede estar incompleta: la variación contra ella podría no ser real.';
      }
    }
    var regs = Object.keys(sel.reg).map(function (n) { return Object.assign({ name: esc(n) }, sel.reg[n]); }).sort(function (a, b) { return b.total - a.total; });
    return { y: sel.y, w: sel.w, fin: sel.fin, total: sel.total, normal: sel.normal, warning: sel.warning, critical: sel.critical, cp: sel.cp, regs: regs, prev: prev ? { w: prev.w, total: prev.total } : null, aviso: aviso };
  }
  function arbolStb(items) {
    var W = 874, H = 400, g = 4;
    var tile = function (it, w, h, dark) { var bg = dark ? C.BLUE : C.LT, col = dark ? '#FFFFFF' : C.INK; return '<div style="width:' + w + 'px;height:' + h + 'px;background:' + bg + ';border-radius:6px;padding:8px;display:flex;flex-direction:column;gap:2px;box-sizing:border-box"><p style="font-size:24px;font-weight:600;color:' + col + '">' + it.name + '</p><p style="font-size:30px;font-weight:700;color:' + col + '">' + fmt(it.total) + '</p></div>'; };
    var tot = sum(items.map(function (i) { return i.total; })) || 1;
    var fila = function (arr, wAvail, h) {
      var sr = sum(arr.map(function (i) { return i.total; })) || 1, av = wAvail - g * (arr.length - 1), used = 0;
      return '<div style="display:flex;gap:' + g + 'px">' + arr.map(function (it, j) { var w = j === arr.length - 1 ? av - used : Math.round(av * it.total / sr); used += w; return tile(it, w, h, false); }).join('') + '</div>';
    };
    var used;
    if (items.length < 5) {
      var av = W - g * (items.length - 1); used = 0;
      return '<div style="display:flex;gap:' + g + 'px">' + items.map(function (it, j) { var w = j === items.length - 1 ? av - used : Math.round(av * it.total / tot); used += w; return tile(it, w, H, j < 2); }).join('') + '</div>';
    }
    var c1 = items.slice(0, 2), rest = items.slice(2);
    var s1 = sum(c1.map(function (i) { return i.total; })), s2 = tot - s1;
    var w1 = Math.round((W - g) * s1 / tot), w2 = W - g - w1;
    var h11 = Math.round((H - g) * c1[0].total / s1), h12 = H - g - h11;
    var col1 = '<div style="display:flex;flex-direction:column;gap:' + g + 'px">' + tile(c1[0], w1, h11, true) + tile(c1[1], w1, h12, true) + '</div>';
    var acc = 0, cut = 1, best = Infinity;
    for (var i = 0; i < rest.length - 1; i++) { acc += rest[i].total; var dd = Math.abs(acc - s2 / 2); if (dd < best) { best = dd; cut = i + 1; } }
    var A = rest.slice(0, cut), B = rest.slice(cut), sa = sum(A.map(function (i) { return i.total; }));
    var ha = Math.round((H - g) * sa / s2), hb = H - g - ha;
    var col2 = '<div style="display:flex;flex-direction:column;gap:' + g + 'px">' + fila(A, w2, ha) + fila(B, w2, hb) + '</div>';
    return '<div style="display:flex;gap:' + g + 'px">' + col1 + col2 + '</div>';
  }
  function slideStb(d) {
    var total = d.total, p = d.prev;
    var K = 1026 / total, pc = function (v) { return v / total * 100; };
    var seg = function (v, c, l) { return '<div style="width:' + (v * K).toFixed(1) + 'px;height:52px;background:' + c + ';display:flex;align-items:center;justify-content:center">' + (l ? '<p style="font-size:28px;font-weight:700;color:#FFFFFF">' + l + '</p>' : '') + '</div>'; };
    var lab = function (c, n) { return '<p style="font-size:24px;color:' + C.GRAY + ';border-left:16px solid ' + c + ';padding-left:8px">' + n + '</p>'; };
    var lg = function (c, n, v, pct, uno) { return '<div style="flex:1;display:flex;flex-direction:column;gap:2px">' + lab(c, n) + '<p style="font-size:30px;font-weight:700;color:' + C.INK + '">' + fmt(v) + ' · ' + (uno ? pct.toFixed(1) : Math.round(pct)) + '%</p></div>'; };
    var strip = '<div style="' + CARD + ';flex:1"><h3 style="font-size:30px;font-weight:700;color:' + C.INK + '">Estado de la ONT en los STB\'s con problemas</h3><div style="display:flex;border-radius:8px;overflow:hidden">' + seg(d.normal, C.BLUE, Math.round(pc(d.normal)) + '% · ' + fmt(d.normal)) + seg(d.warning, C.LB, '') + seg(d.critical, C.ORG, '') + seg(d.cp, C.ALERT, '') + '</div><div style="display:flex;gap:16px">' + lg(C.BLUE, 'Normal', d.normal, pc(d.normal), false) + lg(C.LB, 'Warning', d.warning, pc(d.warning), true) + lg(C.ORG, 'Critical', d.critical, pc(d.critical), true) + lg(C.ALERT, 'Critical+', d.cp, pc(d.cp), true) + '</div></div>';
    var dif = p ? total - p.total : 0, pct = p && p.total ? dif / p.total * 100 : 0;
    var signo = function (v) { return v > 0 ? '+' : v < 0 ? '−' : ''; };
    var palabra = pct >= 100 ? 'Salto' : pct >= 10 ? 'Aumento' : pct > -10 ? 'Estable' : pct > -50 ? 'Baja' : 'Caída';
    var itm = function (col, t) { return '<div style="display:flex;gap:16px;align-items:stretch"><div style="width:8px;background:' + col + ';border-radius:4px"></div><p style="flex:1;font-size:26px;line-height:1.25;color:' + C.INK + '">' + t + '</p></div>'; };
    var noNormal = d.warning + d.critical + d.cp;
    var t2 = d.regs.slice(0, 2), s2 = sum(t2.map(function (r) { return r.total; }));
    var hall = '<div style="' + CARD + ';width:700px;gap:12px"><h3 style="font-size:30px;font-weight:700;color:' + C.INK + '">Hallazgos</h3>' +
      (p ? itm(dif > 0 ? C.ALERT : C.BLUE, '<b>' + palabra + ':</b> de ' + fmt(p.total) + ' a ' + fmt(total) + " STB's (" + signo(pct) + Math.round(Math.abs(pct)) + '%).') : itm(C.BLUE, '<b>Total:</b> ' + fmt(total) + " STB's con problemas.")) +
      itm(C.BLUE, '<b>' + Math.round(pc(d.normal)) + '%</b> con ONT normal; <b>' + fmt(noNormal) + '</b> no normales.') +
      (t2.length === 2 ? itm(C.ALERT, '<b>' + t2[0].name + ' y ' + t2[1].name + '</b> concentran el ' + Math.round(s2 / total * 100) + '% (' + fmt(s2) + ').') : '') + '</div>';
    var banda = '<div style="display:flex;gap:32px">' + strip + hall + '</div>';
    var mxv = p ? Math.max(p.total, total) : total;
    var bar = function (v, hh, c, l) { return '<div style="display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px"><p style="font-size:28px;font-weight:700;color:' + C.INK + '">' + fmt(v) + '</p><div style="width:130px;height:' + Math.max(hh, 6).toFixed(0) + 'px;background:' + c + ';border-radius:6px 6px 0 0"></div><p style="font-size:24px;color:' + C.GRAY + '">' + l + '</p></div>'; };
    var kpi = '<div style="' + CARD + ';width:380px;justify-content:space-between"><div style="display:flex;flex-direction:column;gap:6px"><h3 style="font-size:28px;font-weight:600;color:' + C.GRAY + '">STB\'s con problemas</h3><p style="font-size:84px;font-weight:700;color:' + C.BLUE + ';line-height:1">' + fmt(total) + '</p><p style="font-size:28px;font-weight:700;color:' + (dif > 0 ? C.ALERT : C.BLUE) + '">' + (p ? (dif > 0 ? '▲' : dif < 0 ? '▼' : '●') + ' ' + signo(dif) + fmt(Math.abs(dif)) + ' (' + signo(pct) + Math.round(Math.abs(pct)) + '%)' : '&#160;') + '</p></div><div style="display:flex;justify-content:space-around;align-items:flex-end">' + (p ? bar(p.total, p.total / mxv * 220, C.LB, 'Anterior') : '') + bar(total, total / mxv * 220, C.BLUE, 'Actual') + '</div></div>';
    var incl = d.regs.filter(function (r) { return r.total / total >= 0.01; }), excl = d.regs.filter(function (r) { return r.total / total < 0.01; });
    var exSum = sum(excl.map(function (r) { return r.total; }));
    var nota = excl.length ? 'No incluye ' + excl.map(function (r) { return r.name; }).join(' y ') + ' (' + fmt(exSum) + " STB's, " + (exSum / total * 100).toFixed(1) + '%)' : '';
    var tree = '<div style="' + CARD + '"><div style="display:flex;justify-content:space-between;align-items:baseline"><h3 style="font-size:30px;font-weight:700;color:' + C.INK + '">STB\'s con problemas por región</h3><p style="font-size:24px;color:' + C.GRAY + '">Área = volumen</p></div>' + arbolStb(incl) + (nota ? '<p style="font-size:24px;color:' + C.GRAY + '">' + nota + '</p>' : '') + '</div>';
    var filas = d.regs.map(function (r) { return { n: r.name, w: r.warning, c: r.critical, k: r.cp, t: r.warning + r.critical + r.cp }; }).filter(function (r) { return r.t > 0; }).sort(function (a, b) { return b.t - a.t || a.n.localeCompare(b.n, 'es'); });
    var mb = Math.max.apply(null, [1].concat([].concat.apply([], filas.map(function (r) { return [r.w, r.c, r.k]; }))));
    var bub = function (v, c, tc) {
      if (!v) return '<div style="width:64px;height:40px;display:flex;align-items:center;justify-content:center"><p style="font-size:24px;color:#A3ACB8">–</p></div>';
      var dd = mb === 1 ? 24 : Math.round(24 + 16 * (v - 1) / (mb - 1));
      return '<div style="width:64px;height:40px;display:flex;align-items:center;justify-content:center"><p style="width:' + dd + 'px;height:' + dd + 'px;border-radius:' + dd + 'px;background:' + c + ';font-size:24px;font-weight:700;line-height:' + dd + 'px;text-align:center;color:' + tc + '">' + v + '</p></div>';
    };
    var rowsM = filas.map(function (r) { return '<div style="display:flex;align-items:center;gap:6px;border-top:1px solid #E6EAF0"><p style="width:116px;font-size:26px;font-weight:600;color:' + C.INK + '">' + r.n + '</p>' + bub(r.w, C.LB, C.INK) + bub(r.c, C.ORG, C.INK) + bub(r.k, C.ALERT, '#FFFFFF') + '<p style="width:50px;font-size:26px;font-weight:700;color:' + C.INK + ';text-align:right">' + r.t + '</p></div>'; }).join('\n');
    var sw = function (c) { return '<div style="width:16px;height:16px;background:' + c + ';border-radius:4px"></div>'; };
    var mat = '<div style="' + CARD + ';width:440px;gap:6px"><h3 style="font-size:30px;font-weight:700;color:' + C.INK + '">ONT no normal por región</h3><div style="display:flex;gap:14px;align-items:center">' + lab(C.LB, 'Warning') + lab(C.ORG, 'Critical') + lab(C.ALERT, 'Critical+') + '</div><div style="display:flex;align-items:center;gap:6px"><p style="width:116px;font-size:24px;color:' + C.GRAY + '">Región</p><div style="width:64px;display:flex;justify-content:center">' + sw(C.LB) + '</div><div style="width:64px;display:flex;justify-content:center">' + sw(C.ORG) + '</div><div style="width:64px;display:flex;justify-content:center">' + sw(C.ALERT) + '</div><p style="width:50px;font-size:24px;color:' + C.GRAY + ';text-align:right">Total</p></div><div style="display:flex;flex-direction:column">' + rowsM + '</div></div>';
    var main = '<div style="display:flex;gap:32px">' + kpi + tree + mat + '</div>';
    return estirar('<div ' + SLIDE_ROOT + '>' + cinta("Problemas de Inestabilidad STB's", 'Semana ' + d.w) + banda + main + '</div>');
  }


  /* ====================== REPORTE · Saturación (captura -> diapositiva) ====================== */
  var SAT_BLOQUES = [['ds', 'Saturación DS'], ['us', 'Saturación US'], ['snr', 'Problemas SNR en Upstream']];
  function slideSat(d) {
    var ws = d.semanas, wlast = ws[ws.length - 1];
    var tarjetas = SAT_BLOQUES.map(function (b) {
      var x = d[b[0]], vals = x.serie.map(Number), n = vals.length, last = vals[n - 1];
      var mn = Math.min.apply(null, vals), mxv = Math.max.apply(null, vals), rg = (mxv - mn) || 1;
      var xs = vals.map(function (_, i) { return n === 1 ? 260 : 40 + (440 / (n - 1)) * i; });
      var ys = vals.map(function (v) { return 118 - (v - mn) / rg * 62; });
      var pos = posEtiquetas(vals, ys);
      var line = 'M' + xs.map(function (q, i) { return q.toFixed(1) + ',' + ys[i].toFixed(1); }).join(' L');
      var pts = xs.map(function (q, i) { return '<circle cx="' + q.toFixed(1) + '" cy="' + ys[i].toFixed(1) + '" r="' + (i === n - 1 ? 8 : 6) + '" fill="' + C.BLUE + '"/>'; }).join('');
      var etq = xs.map(function (q, i) { return '<text x="' + Math.min(Math.max(q, 24), 496).toFixed(1) + '" y="' + (pos[i] ? ys[i] - 14 : ys[i] + 32).toFixed(1) + '" text-anchor="middle" font-size="24" font-weight="700" fill="' + C.INK + '" font-family="Barlow, Arial, sans-serif">' + fmt(vals[i]) + '</text>'; }).join('');
      var sem = xs.map(function (q, i) { return '<text x="' + q.toFixed(1) + '" y="196" text-anchor="middle" font-size="24" fill="' + C.GRAY + '" font-family="Barlow, Arial, sans-serif">S' + ws[i] + '</text>'; }).join('');
      var svg = '<svg width="520" height="206" viewBox="0 0 520 206"><path d="' + line + ' L' + xs[n - 1].toFixed(1) + ',160 L' + xs[0].toFixed(1) + ',160 Z" fill="#DCE6F3"/><path d="' + line + '" fill="none" stroke="' + C.BLUE + '" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>' + pts + etq + sem + '</svg>';
      var regs = Object.keys(x.regiones).map(function (k) { return { n: esc(k), v: Number(x.regiones[k]) || 0 }; }).sort(function (a, c) { return c.v - a.v; }).slice(0, 9);
      var mx = regs.length ? regs[0].v || 1 : 1;
      var filas = regs.map(function (r, i) {
        var w = Math.max(r.v / mx * 250, 4), col = i === 0 ? C.ALERT : C.BLUE;
        return '<div style="display:flex;align-items:center;gap:12px"><p style="width:128px;font-size:24px;font-weight:600;color:' + C.INK + '">' + r.n + '</p><div style="flex:1;display:flex;align-items:center"><div style="width:' + w.toFixed(1) + 'px;height:3px;background:#D5DCE6"></div><div style="width:18px;height:18px;border-radius:18px;background:' + col + ';flex:none"></div><p style="margin-left:10px;font-size:24px;font-weight:700;color:' + C.INK + '">' + fmt(r.v) + '</p></div></div>';
      }).join('');
      return '<div style="' + CARD + ';flex:1;gap:6px"><h3 style="font-size:32px;font-weight:700;color:' + C.INK + '">' + b[1] + '</h3><p style="font-size:100px;font-weight:700;color:' + C.BLUE + ';line-height:1">' + fmt(last) + '</p>' + svg + '<div style="display:flex;flex-direction:column;gap:6px">' + filas + '</div></div>';
    }).join('');
    var der = 'Semana ' + wlast + '<span style="display:flex;align-items:center;gap:8px"><span style="width:16px;height:16px;background:' + C.ALERT + ';border-radius:4px;display:inline-block"></span>Mayor volumen</span>';
    return estirar('<div ' + SAT_ROOT + '>' + cinta('Problemas Inestabilidad - HFC - Tickets abiertos Mtto', der) + '<div style="display:flex;gap:32px">' + tarjetas + '</div></div>');
  }
  var SAT_ROOT = SLIDE_ROOT;

  // Texto editable <-> datos
  function satATexto(x) {
    var t = 'Serie: ' + (x.serie || []).map(function (v) { return v == null ? '' : v; }).join(' ') + '\n';
    Object.keys(x.regiones || {}).forEach(function (k) { t += k + ': ' + (x.regiones[k] == null ? '' : x.regiones[k]) + '\n'; });
    return t;
  }
  function numero(s) { var v = parseFloat(String(s).replace(/,/g, '').trim()); return isFinite(v) ? v : null; }
  function textoASat(t) {
    var serie = [], reg = {};
    String(t).split(/\r?\n/).forEach(function (l) {
      var m = /^\s*([^:]+?)\s*:\s*(.*)$/.exec(l); if (!m) return;
      if (/^serie$/i.test(m[1])) serie = m[2].trim().split(/[\s,;]+/).filter(Boolean).map(numero);
      else { var v = numero(m[2]); if (v != null) reg[m[1]] = v; }
    });
    return { serie: serie, regiones: reg };
  }
  function satDesdeForm() {
    var ws = $('r-sat-sem').value.trim().split(/[\s,;]+/).filter(Boolean).map(Number);
    var d = { semanas: ws };
    SAT_BLOQUES.forEach(function (b) { d[b[0]] = textoASat($('r-sat-' + b[0]).value); });
    return d;
  }
  function satAForm(d) {
    $('r-sat-sem').value = (d.semanas || []).join(' ');
    SAT_BLOQUES.forEach(function (b) { $('r-sat-' + b[0]).value = satATexto(d[b[0]] || { serie: [], regiones: {} }); });
  }
  function satValido(d) {
    if (!d.semanas.length || d.semanas.some(function (x) { return !isFinite(x); })) return 'Escribe las semanas (por ejemplo: 42 43 44 45 46 47).';
    for (var i = 0; i < SAT_BLOQUES.length; i++) {
      var b = SAT_BLOQUES[i], x = d[b[0]];
      if (x.serie.length !== d.semanas.length || x.serie.some(function (v) { return v == null; })) return b[1] + ': la serie debe tener ' + d.semanas.length + ' números, uno por semana.';
      if (!Object.keys(x.regiones).length) return b[1] + ': faltan las regiones.';
    }
    return '';
  }
  function dibujarSat() {
    var d = satDesdeForm(), err = satValido(d);
    if (err) { estado(err, 'err'); $('r-jpg').disabled = $('r-ppt').disabled = true; return; }
    S.html = slideSat(d); S.nombre = 'Saturacion_S' + d.semanas[d.semanas.length - 1];
    $('r-slide').innerHTML = S.html; escalar();
    $('r-jpg').disabled = $('r-ppt').disabled = false;
    estado('Lista. Revisa que los números coincidan con tu captura y descarga.', 'ok');
  }
  function leerArchivoImagen(f) {
    if (!f || !/^image\//.test(f.type)) { estado('Pega o elige una imagen.', 'err'); return; }
    var fr = new FileReader();
    fr.onload = function () {
      var url = fr.result; S.img = { b64: url.split(',')[1], media: f.type };
      $('r-sat-img').src = url; $('r-sat-img').hidden = false; $('r-sat-leer').disabled = false;
      estado('Imagen lista. Pulsa "Leer números de la captura".');
    };
    fr.readAsDataURL(f);
  }
  function leerConClaude() {
    if (!S.img) return;
    $('r-sat-leer').disabled = true; estado('Leyendo la captura con Claude… puede tardar unos segundos.');
    fetch('/api/leer_imagen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo: 'sat', imagen: S.img.b64, media: S.img.media }) })
      .then(function (r) { return r.json(); }).then(function (j) {
        $('r-sat-leer').disabled = false;
        if (j.error) { estado(j.error, 'err'); return; }
        var d = j.datos || {}; d.semanas = (d.semanas || []).map(Number);
        SAT_BLOQUES.forEach(function (b) { d[b[0]] = d[b[0]] || { serie: [], regiones: {} }; });
        satAForm(d); dibujarSat();
      }).catch(function () { $('r-sat-leer').disabled = false; estado('No se pudo hablar con el servidor del portal.', 'err'); });
  }
  function abrirSat() {
    S.tipo = 'sat'; S.datos = null; S.html = ''; S.img = null;
    $('r-tit').textContent = 'Saturación'; $('r-aviso').innerHTML = ''; $('r-slide').innerHTML = '';
    $('r-jpg').disabled = $('r-ppt').disabled = true;
    $('r-fuente').textContent = 'Pega la captura (Ctrl+V) o elígela. Si la lectura automática falla, puedes corregir o escribir los números a mano.';
    var ta = SAT_BLOQUES.map(function (b) { return '<label class="campo"><span>' + b[1] + '</span><textarea id="r-sat-' + b[0] + '" rows="6" spellcheck="false"></textarea></label>'; }).join('');
    $('r-ctl').innerHTML = '<div id="r-sat-zona" tabindex="0" class="r-zona">Pega aquí la captura (Ctrl+V)<br><small>o</small><br><input id="r-sat-file" type="file" accept="image/*"></div>' +
      '<img id="r-sat-img" alt="Captura" hidden style="max-width:100%;border:1px solid #DDE3EA;border-radius:4px">' +
      '<button id="r-sat-leer" class="btn-prim" type="button" disabled>Leer números de la captura</button>' +
      '<label class="campo"><span>Semanas <em>(de la más antigua a la actual)</em></span><input id="r-sat-sem" type="text" placeholder="42 43 44 45 46 47"></label>' + ta +
      '<button id="r-sat-act" class="btn-prim" type="button">Armar diapositiva</button>';
    var zona = $('r-sat-zona');
    zona.addEventListener('paste', function (e) { var it = Array.prototype.find.call(e.clipboardData.items, function (x) { return /^image\//.test(x.type); }); if (it) { e.preventDefault(); leerArchivoImagen(it.getAsFile()); } });
    $('r-sat-file').addEventListener('change', function () { leerArchivoImagen(this.files[0]); });
    $('r-sat-leer').addEventListener('click', leerConClaude);
    $('r-sat-act').addEventListener('click', dibujarSat);
    zona.focus(); estado('Pega la captura para empezar.');
  }

  /* ====================== EXPORTAR: JPG y PowerPoint ====================== */
  function aCanvas(html) {
    return new Promise(function (ok, mal) {
      var tpl = document.createElement('template'); tpl.innerHTML = html.trim();
      var xml = new XMLSerializer().serializeToString(tpl.content.firstElementChild);
      xml = '<div xmlns="http://www.w3.org/1999/xhtml"><style>*{margin:0;padding:0;box-sizing:border-box}</style>' + xml.replace(/^<div xmlns="http:\/\/www.w3.org\/1999\/xhtml"/, '<div') + '</div>';
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><foreignObject x="0" y="0" width="1920" height="1080">' + xml + '</foreignObject></svg>';
      var img = new Image();
      img.onload = function () {
        var cv = document.createElement('canvas'); cv.width = 1920; cv.height = 1080;
        var cx = cv.getContext('2d'); cx.fillStyle = '#F5F7FA'; cx.fillRect(0, 0, 1920, 1080); cx.drawImage(img, 0, 0, 1920, 1080);
        ok(cv);
      };
      img.onerror = function () { mal(new Error('No se pudo generar la imagen en este navegador.')); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  function bajar(url, nombre) { var a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); }
  function cargaScript(src) {
    return new Promise(function (ok, mal) {
      if (window.PptxGenJS) return ok();
      var s = document.createElement('script'); s.src = src; s.onload = function () { ok(); }; s.onerror = function () { mal(new Error('No se pudo cargar el generador de PowerPoint.')); };
      document.head.appendChild(s);
    });
  }

  /* ====================== PANTALLA ====================== */
  var NOMBRES = { gq: 'GPON vs Quejas', ont: 'Inestabilidad GPON', stb: "Inestabilidad STB's" };
  var FUENTE = { gq: 'consi', ont: 'rp', stb: 'stb' };
  var LIMP = { consi: 'Base Consi', rp: 'RP', stb: 'STB' };
  var S = { tipo: null, datos: null, html: '', nombre: '', token: 0 };

  function leerBase() { try { return localStorage.getItem('noc_baseM') || ''; } catch (e) { return ''; } }
  function guardarBase(v) { try { localStorage.setItem('noc_baseM', v); } catch (e) { /* sin almacenamiento */ } }

  function escalar() {
    var cont = $('r-prev'), sl = $('r-slide'); if (!cont || !sl) return;
    var k = cont.clientWidth / 1920; sl.style.transform = 'scale(' + k + ')'; cont.style.height = (1080 * k) + 'px';
  }
  function estado(msg, cls) { var e = $('r-est'); e.textContent = msg || ''; e.className = 'h-est' + (cls ? ' ' + cls : ''); }
  function semanasGq(rows) {
    var set = {}; rows.forEach(function (r) { set[mondayOf(r.k)] = 1; });
    return Object.keys(set).sort().reverse();
  }
  function etiquetaSemana(lunes) { var dias = []; for (var i = 0; i < 7; i++) dias.push(addDays(lunes, i)); return 'Semana ' + isoWeek(lunes) + ' · ' + rangoTexto(dias); }

  function construirControles() {
    var t = S.tipo, d = S.datos, ctl = $('r-ctl'), opts = '';
    if (t === 'gq') {
      var ls = semanasGq(d.rows);
      opts = ls.map(function (l) { return '<option value="' + l + '">' + etiquetaSemana(l) + '</option>'; }).join('');
      ctl.innerHTML = '<label class="campo"><span>Semana</span><select id="r-sem">' + opts + '</select></label>';
    } else {
      var ids = Object.keys(d.semanas).sort(function (a, b) { var x = d.semanas[a], y = d.semanas[b]; return y.y - x.y || y.w - x.w; });
      opts = ids.map(function (id) { var s = d.semanas[id]; return '<option value="' + id + '">Semana ' + s.w + ' · ' + s.y + '</option>'; }).join('');
      ctl.innerHTML = '<label class="campo"><span>Semana</span><select id="r-sem">' + opts + '</select></label>' +
        (t === 'ont' ? '<label class="campo"><span>Base de ONT\'s <em>(millones, opcional)</em></span><input id="r-base" type="number" step="0.01" min="0" placeholder="Ej. 6.30" value="' + esc(leerBase()) + '"></label>' : '');
    }
    $('r-sem').addEventListener('change', dibujar);
    if ($('r-base')) $('r-base').addEventListener('input', function () { guardarBase(this.value); dibujar(); });
  }

  function dibujar() {
    var t = S.tipo, d = S.datos, v = $('r-sem').value, html = '', avisos = '';
    try {
      if (t === 'gq') {
        html = slideGq(calcularGq(d.rows, v)); S.nombre = 'GPON_vs_Quejas_S' + isoWeek(v);
      } else if (t === 'ont') {
        var sel = d.semanas[v], base = $('r-base') ? parseFloat($('r-base').value) : NaN;
        var a = armarOnt(sel, d.semanas, d.historial, isFinite(base) && base > 0 ? base : 0);
        html = slideOnt(a); S.nombre = 'Inestabilidad_GPON_S' + sel.w;
        if (!a.prev) avisos = 'No hay semana anterior en el historial: la diapositiva sale sin comparativo.';
      } else {
        var s2 = d.semanas[v], a2 = armarStb(s2, d.semanas, d.historial);
        html = slideStb(a2); S.nombre = 'Inestabilidad_STBs_S' + s2.w;
        if (a2.aviso) avisos = a2.aviso; else if (!a2.prev) avisos = 'No hay semana anterior en el historial: la diapositiva sale sin comparativo.';
      }
    } catch (e) { estado('No se pudo armar la diapositiva: ' + e.message, 'err'); return; }
    S.html = html; $('r-slide').innerHTML = html; escalar();
    $('r-aviso').innerHTML = avisos ? '<div class="rs-av">' + esc(avisos) + '</div>' : '';
    $('r-jpg').disabled = $('r-ppt').disabled = false;
    estado('Lista. Revisa la vista previa y descarga.', 'ok');
  }

  function cargar(tipo) {
    S.tipo_tok = (S.tipo_tok || 0) + 1; var tok = S.tipo_tok;
    S.tipo = tipo; S.datos = null; S.html = '';
    $('r-tit').textContent = NOMBRES[tipo]; $('r-ctl').innerHTML = ''; $('r-slide').innerHTML = ''; $('r-aviso').innerHTML = '';
    $('r-jpg').disabled = $('r-ppt').disabled = true;
    $('r-fuente').textContent = 'Lee la última limpieza de ' + LIMP[FUENTE[tipo]] + '.';
    estado('Leyendo la última limpieza…');
    fetch('/api/limpieza/resumen?tipo=' + FUENTE[tipo], { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      if (tok !== S.tipo_tok) return;
      if (j.error) { estado(j.error, 'err'); return; }
      var r = j.resumen;
      if (tipo === 'gq') S.datos = { rows: filasGq(r.grupos) };
      else S.datos = { semanas: r.semanas, historial: j.historial || {} };
      var vacio = tipo === 'gq' ? !S.datos.rows.length : !Object.keys(S.datos.semanas).length;
      if (vacio) { estado('La última limpieza no tiene datos para este reporte.', 'err'); return; }
      construirControles(); dibujar();
    }).catch(function () { if (tok === S.tipo_tok) estado('No se pudo leer el servidor del portal.', 'err'); });
  }

  function cargarLogo() {
    fetch('/logo_noc.png', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) {
      var fr = new FileReader(); fr.onload = function () { LOGO = fr.result; if (S.tipo && S.datos) dibujar(); }; fr.readAsDataURL(b);
    }).catch(function () { /* sin logo: se usa el texto */ });
  }

  function iniciar() {
    $('r-jpg').addEventListener('click', function () {
      if (!S.html) return; estado('Generando JPG…');
      aCanvas(S.html).then(function (cv) { bajar(cv.toDataURL('image/jpeg', 0.93), S.nombre + '.jpg'); estado('JPG descargado.', 'ok'); }).catch(function (e) { estado(e.message, 'err'); });
    });
    $('r-ppt').addEventListener('click', function () {
      if (!S.html) return; estado('Generando PowerPoint…');
      Promise.all([aCanvas(S.html), cargaScript('/pptxgen.bundle.js')]).then(function (r) {
        var p = new window.PptxGenJS(); p.layout = 'LAYOUT_16x9';
        p.addSlide().addImage({ data: r[0].toDataURL('image/jpeg', 0.93), x: 0, y: 0, w: 10, h: 5.625 });
        return p.writeFile({ fileName: S.nombre + '.pptx' });
      }).then(function () { estado('PowerPoint descargado.', 'ok'); }).catch(function (e) { estado(e.message, 'err'); });
    });
    window.addEventListener('resize', escalar);
    cargarLogo();
  }

  var listo = false;
  window.Reportes = {
    abrir: function (tipo) { if (!listo) { iniciar(); listo = true; } if (tipo === 'sat') { S.tipo_tok = (S.tipo_tok || 0) + 1; abrirSat(); } else cargar(tipo); },
    detener: function () { S.tipo_tok = (S.tipo_tok || 0) + 1; },
    _t: { slideGq: slideGq, slideOnt: slideOnt, slideStb: slideStb, slideSat: slideSat, calcularGq: calcularGq, armarOnt: armarOnt, armarStb: armarStb, filasGq: filasGq, aCanvas: aCanvas }
  };
})();
