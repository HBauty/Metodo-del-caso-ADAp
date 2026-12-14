/* Visor de documentos de la demostración: lee ?ruta= y muestra el PDF generado por la API local. */
(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  const ruta = params.get("ruta");
  const contenedor = document.createElement("div");
  contenedor.style.padding = "1rem";
  contenedor.innerHTML = "<h2>Documento</h2><p>Cargando&hellip;</p>";
  document.body.appendChild(contenedor);

  if (!ruta) {
    contenedor.innerHTML = "<h2>Documento</h2><p style='color:red'>Falta el par&aacute;metro ruta.</p>";
    return;
  }

  TH.api("GET", ruta).then((blob) => {
    const url = URL.createObjectURL(blob);
    contenedor.innerHTML = "<h2>Documento</h2><embed type='application/pdf' width='100%' height='100vh' style='border:0' src='" + url + "'>";
  }).catch((err) => {
    contenedor.innerHTML = "<h2>Documento</h2><p style='color:red'>No se pudo cargar el documento: " + TH.esc(err.message || "Error inesperado") + "</p>";
  });
})();
