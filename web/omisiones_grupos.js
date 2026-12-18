(function () {
  'use strict';

  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var CAMPOS = ['Punto A', 'Punto B', 'Fecha inicio', 'Fecha fin'];
  var COLOR = { A: '#267D8F', B: '#7A5BA6', C: '#D9603B', D: '#D99A0B' };

  var datos = null;
  var estado = { mes: '', grupo: '' };

  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(n) { return Number(n).toLocaleString('en-US'); }
  function pct(x) { return (x * 100).toFixed(2) + '%'; }
  function etiquetaMes(c) { var p = c.split('-'); return MESES[Number(p[1]) - 1] + ' ' + p[0]; }
  function cortoMes(c) { return CORTOS[Number(c.split('-')[1]) - 1]; }
  function mesAnterior(c) {
    var y = Number(c.slice(0, 4)), m = Number(c.slice(5, 7)) - 1;
    if (m === 0) { m = 12; y -= 1; }
    return y + '-' + (m < 10 ? '0' + m : m);
  }
  function grupos() { return Object.keys(datos.grupos).sort(); }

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
        j.tickets = preparar(j.tickets); datos = j; avisar('');
      })
      .catch(function () { avisar('No pude comunicarme con el programa. Revisa que iniciar.bat siga abierto.'); });
  }

  function resumen(lista) {
    var total = 0, cols = [0, 0, 0, 0];
    lista.forEach(function (t) { total += t.n; t.e.forEach(function (v, i) { if (v) cols[i]++; }); });
    var esp = lista.length * 4;
    return { tickets: lista.length, total: total, cols: cols, pct: esp ? (esp - total) / esp : null };
  }
  function filtrar(o) {
    return datos.tickets.filter(function (t) {
      if (o.mes && t.m !== o.mes) return false;
      if (o.grupo !== undefined && o.grupo !== null && o.grupo !== '*' && t.g !== o.grupo) return false;
      if (o.sinFila && t.f) return false;
      return true;
    });
  }
  function mesesDe(lista) {
    var g = {};
    lista.forEach(function (t) { (g[t.m] = g[t.m] || []).push(t); });
    return Object.keys(g).sort().map(function (m) { var r = resumen(g[m]); r.mes = m; return r; });
  }
  function variacion() {
    var ms = mesesDe(filtrar({ grupo: estado.grupo || '*' }).filter(function (t) { return !estado.grupo || t.g === estado.grupo; }));
    if (!ms.length) return null;
    var ult = ms[ms.length - 1], prev = null, ant = mesAnterior(ult.mes);
    ms.forEach(function (m) { if (m.mes === ant) prev = m; });
    if (!prev || ult.pct === null || prev.pct === null) return { sin: true };
    return { dif: ult.pct - prev.pct, ult: ult, prev: prev };
  }

  function pintarEncabezado() {
    var meses = {};
    datos.tickets.forEach(function (t) { meses[t.m] = 1; });
    $('#sel-mes').innerHTML = '<option value="">Todos</option>' + Object.keys(meses).sort().reverse().map(function (c) {
      return '<option value="' + c + '"' + (c === estado.mes ? ' selected' : '') + '>' + esc(etiquetaMes(c)) + '</option>';
    }).join('');
    $('#sel-grupo').innerHTML = '<option value="">Todos</option>' + grupos().map(function (g) {
      return '<option value="' + g + '"' + (g === estado.grupo ? ' selected' : '') + '>' + g + ' · ' + esc(datos.grupos[g]) + '</option>';
    }).join('');
    $('#subtitulo').textContent = 'Datos de ' + datos.archivo + ' · leído el ' + datos.leido + ' · solo tickets que aún se pueden modificar';
  }

  function kpi(label, valor, clase, sub) {
    return '<div class="kpi"><span class="kpi-label">' + label + '</span><span class="kpi-valor ' + (clase || '') + '">' + valor + '</span>' +
      (sub ? '<span class="kpi-sub">' + sub + '</span>' : '') + '</div>';
  }
  function pintarKpis() {
    var l = filtrar({ mes: estado.mes, grupo: estado.grupo || '*' });
    var r = resumen(l);
    var v = variacion(), vv = '—', vc = '', vs = 'Sin mes anterior para comparar';
    if (v && !v.sin) {
      var pp = v.dif * 100;
      vv = (pp > 0 ? '+' : '') + pp.toFixed(2) + ' pp';
      vc = pp > 0 ? 'pos' : (pp < 0 ? 'neg' : '');
      vs = cortoMes(v.prev.mes) + ' ' + pct(v.prev.pct) + ' → ' + cortoMes(v.ult.mes) + ' ' + pct(v.ult.pct);
    }
    var quien = estado.grupo ? 'Grupo ' + estado.grupo + ' · ' + datos.grupos[estado.grupo] + ' · ' : '';
    $('#kpis').innerHTML =
      kpi('% de cumplimiento', r.pct === null ? '—' : pct(r.pct), '', quien + fmt(r.tickets) + ' tickets × 4 campos') +
      kpi('Variación vs mes anterior', vv, vc, vs) +
      kpi('Total de omisiones', fmt(r.total), '', 'Campos vacíos en los tickets revisados');
  }

  function pintarRanking() {
    var l = filtrar({ mes: estado.mes, grupo: '*', sinFila: true }), noc = resumen(l);
    var filas = grupos().map(function (g) { var r = resumen(filtrar({ mes: estado.mes, grupo: g, sinFila: true })); r.g = g; return r; })
      .filter(function (f) { return f.pct !== null; }).sort(function (a, b) { return b.pct - a.pct; });
    var h = '';
    filas.forEach(function (f) {
      h += '<div class="rk' + (estado.grupo && estado.grupo !== f.g ? ' apagado' : '') + '" data-g="' + f.g + '" tabindex="0" role="button" title="' + fmt(f.tickets) + ' tickets · ' + fmt(f.total) + ' omisiones">' +
        '<div class="rk-l">Grupo ' + f.g + '<small>' + esc(datos.grupos[f.g]) + '</small></div>' +
        '<div class="rk-bar"><span style="width:' + (f.pct * 100).toFixed(1) + '%;background:' + COLOR[f.g] + '"></span>' +
        (noc.pct === null ? '' : '<u style="left:' + (noc.pct * 100).toFixed(1) + '%"></u>') + '</div>' +
        '<b>' + (f.pct * 100).toFixed(1) + '%</b></div>';
    });
    $('#ranking').innerHTML = h || '<div class="sin-datos">Sin datos.</div>';
    $('#nota-sin-grupo').textContent = datos.sin_grupo.length
      ? 'Sin grupo (no aparecen aquí): ' + datos.sin_grupo.join(', ') + '. Agrégalos a USUARIO_GRUPO en omisiones.py.' : '';
  }

  function pintarCampos() {
    var noc = resumen(filtrar({ mes: estado.mes, grupo: '*', sinFila: true }));
    var fr = noc.cols.map(function (c) { return noc.tickets ? c / noc.tickets : 0; });
    var peor = fr.indexOf(Math.max.apply(null, fr));
    $('#nota-campos').textContent = '% de tickets que no tienen el campo lleno' + (noc.tickets ? ' · ' + CAMPOS[peor] + ' es el más omitido en el NOC (' + (fr[peor] * 100).toFixed(1) + '%)' : '');
    var h = '<table><thead><tr><th>Grupo</th>' + CAMPOS.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>';
    grupos().forEach(function (g) {
      var r = resumen(filtrar({ mes: estado.mes, grupo: g, sinFila: true }));
      h += '<tr class="' + (estado.grupo && estado.grupo !== g ? 'apagado' : '') + '"><td><b style="color:' + COLOR[g] + '">' + g + '</b> · ' + esc(datos.grupos[g]) + '</td>' +
        r.cols.map(function (c, i) {
          var p = r.tickets ? c / r.tickets * 100 : 0;
          return '<td><div class="mb"><div><span style="width:' + p.toFixed(1) + '%"></span></div><b>' + Math.round(p) + '%</b></div></td>';
        }).join('') + '</tr>';
    });
    $('#tabla-campos').innerHTML = h + '</tbody></table>';
  }

  /* una gráfica pequeña por grupo, contra el promedio NOC */
  function pintarMini() {
    var noc = mesesDe(filtrar({ grupo: '*', sinFila: true })), porG = {}, meses = {};
    noc.forEach(function (m) { meses[m.mes] = 1; });
    grupos().forEach(function (g) { porG[g] = {}; mesesDe(filtrar({ grupo: g, sinFila: true })).forEach(function (m) { porG[g][m.mes] = m; }); });
    var ms = Object.keys(meses).sort(), cont = $('#mini-grupos');
    if (!ms.length) { cont.innerHTML = '<div class="sin-datos">Sin datos.</div>'; return; }
    var nocPor = {}; noc.forEach(function (m) { nocPor[m.mes] = m; });
    var vals = [];
    noc.forEach(function (m) { if (m.pct !== null) vals.push(m.pct); });
    grupos().forEach(function (g) { ms.forEach(function (m) { if (porG[g][m] && porG[g][m].pct !== null) vals.push(porG[g][m].pct); }); });
    var mn = Math.max(0, Math.floor(Math.min.apply(null, vals) / 0.1) * 0.1), mx = Math.min(1, Math.ceil(Math.max.apply(null, vals) / 0.1) * 0.1);
    if (mx - mn < 0.2) mx = mn + 0.2;
    var W = 320, H = 150, L = 34, R = 10, T = 10, B = 22;
    function X(i) { return ms.length === 1 ? (L + W - R) / 2 : L + (W - L - R) * i / (ms.length - 1); }
    function Y(p) { return T + (H - T - B) * (1 - (p - mn) / (mx - mn)); }
    var anios = {}; ms.forEach(function (m) { anios[m.slice(0, 4)] = 1; });
    var varios = Object.keys(anios).length > 1, paso = ms.length > 8 ? 2 : 1;
    function serie(get) {
      var p = [];
      ms.forEach(function (m, i) { var r = get(m); if (r && r.pct !== null) p.push(X(i).toFixed(1) + ',' + Y(r.pct).toFixed(1)); });
      return p.join(' ');
    }
    var h = '';
    grupos().forEach(function (g) {
      var s = '';
      for (var v = Math.round(mn * 10); v <= Math.round(mx * 10); v += (Math.round(mx * 10) - Math.round(mn * 10) > 5 ? 2 : 1)) {
        var y = Y(v / 10);
        s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="#EEF1F5"/><text x="' + (L - 6) + '" y="' + (y + 3).toFixed(1) + '" font-size="10" fill="#5B6773" text-anchor="end">' + (v * 10) + '%</text>';
      }
      ms.forEach(function (m, i) {
        if (i % paso === 0) s += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 6) + '" font-size="10" fill="#5B6773" text-anchor="middle">' + CORTOS[Number(m.slice(5, 7)) - 1] + (varios ? ' ' + m.slice(2, 4) : '') + '</text>';
      });
      s += '<polyline points="' + serie(function (m) { return nocPor[m]; }) + '" fill="none" stroke="#B8C3CF" stroke-width="2" stroke-dasharray="4 3"/>';
      s += '<polyline points="' + serie(function (m) { return porG[g][m]; }) + '" fill="none" stroke="' + COLOR[g] + '" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/>';
      var ult = null, ui = -1;
      ms.forEach(function (m, i) { if (porG[g][m] && porG[g][m].pct !== null) { ult = porG[g][m]; ui = i; } });
      if (ult) s += '<circle cx="' + X(ui).toFixed(1) + '" cy="' + Y(ult.pct).toFixed(1) + '" r="4" fill="' + COLOR[g] + '"/>';
      ms.forEach(function (m, i) {
        var r = porG[g][m]; if (!r || r.pct === null) return;
        s += '<rect x="' + (X(i) - 8).toFixed(1) + '" y="' + T + '" width="16" height="' + (H - T - B) + '" fill="transparent"><title>' + esc(etiquetaMes(m)) + ': ' + (r.pct * 100).toFixed(1) + '% · NOC ' + (nocPor[m] && nocPor[m].pct !== null ? (nocPor[m].pct * 100).toFixed(1) + '%' : '—') + '</title></rect>';
      });
      h += '<div class="mini-g' + (estado.grupo && estado.grupo !== g ? ' apagado' : '') + '" data-g="' + g + '"><div class="mini-cab"><b style="color:' + COLOR[g] + '">' + g + ' · ' + esc(datos.grupos[g]) + '</b>' +
        (ult ? '<span>' + etiquetaCorta(ms[ui]) + ' ' + (ult.pct * 100).toFixed(0) + '%</span>' : '') + '</div>' +
        '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Cumplimiento mensual del grupo ' + g + '" font-family="Segoe UI, Arial, sans-serif">' + s + '</svg></div>';
    });
    cont.innerHTML = h;
  }
  function etiquetaCorta(m) { return CORTOS[Number(m.slice(5, 7)) - 1]; }

  function todo() {
    if (!datos) { $('#kpis').innerHTML = ''; return; }
    pintarEncabezado(); pintarKpis(); pintarRanking(); pintarCampos(); pintarMini();
  }
  function elegir(g) { estado.grupo = estado.grupo === g ? '' : g; todo(); }

  $('#sel-mes').addEventListener('change', function (e) { estado.mes = e.target.value; todo(); });
  $('#sel-grupo').addEventListener('change', function (e) { estado.grupo = e.target.value; todo(); });
  $('#btn-recargar').addEventListener('click', function () {
    var b = $('#btn-recargar'); b.disabled = true; b.textContent = 'Leyendo…';
    cargar(true).then(function () { todo(); b.disabled = false; b.textContent = 'Recargar'; });
  });
  $('#ranking').addEventListener('click', function (e) { var r = e.target.closest('.rk'); if (r) elegir(r.getAttribute('data-g')); });
  $('#ranking').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var r = e.target.closest('.rk'); if (r) { e.preventDefault(); elegir(r.getAttribute('data-g')); }
  });
  $('#mini-grupos').addEventListener('click', function (e) { var r = e.target.closest('.mini-g'); if (r) elegir(r.getAttribute('data-g')); });

  cargar(false).then(todo);
})();
