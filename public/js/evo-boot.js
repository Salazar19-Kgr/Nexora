// Interruptor del diseño nuevo. ?clasico=1 vuelve al diseño anterior en este dispositivo; ?clasico=0 activa el nuevo.
// Para apagarlo para todos: cambiar ACTIVO a false.
(function () {
  var ACTIVO = true, m = /[?&]clasico=([01])/.exec(location.search), clasico = false;
  try { if (m) localStorage.setItem('nx_clasico', m[1]); clasico = localStorage.getItem('nx_clasico') === '1'; } catch (e) { clasico = !!m && m[1] === '1'; }
  if (!ACTIVO || clasico) return;
  document.write('<link rel="stylesheet" href="/css/evo.css?v=74"><script src="/js/evo.js?v=74"><\/script><script src="/js/evo-juegos.js?v=74"><\/script>');
})();
