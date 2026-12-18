/* Limpieza de archivos: lista de herramientas y herramienta de limpieza */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  function mostrar() {
    var herr = /^limpieza\/(stb|consi|rp)$/.exec(location.hash.replace('#', ''));
    $('s-limpieza').hidden = !!herr;
    $('s-herr').hidden = !herr;
    $('titulo').parentNode.hidden = !!herr;
    if (herr) { window.Limpieza.abrir(herr[1]); return; }
    window.Limpieza.detener();
  }
  window.addEventListener('hashchange', mostrar);
  mostrar();
})();
