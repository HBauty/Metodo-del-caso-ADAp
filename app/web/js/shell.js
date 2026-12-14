/* TurbineH · estructura común de las pantallas internas (barra lateral + cabecera del Penpot).
   Cada página interna tiene:
     <body data-pagina="clientes" data-cu="CU-06 pasos 1-2">
       <main class="contenido" id="contenido"> ... </main>
       <script src="/js/nucleo.js"></script><script src="/js/shell.js"></script><script src="/js/i18n/en.js"></script>
       <script src="/js/paginas/clientes.js"></script>
   shell.js comprueba la sesión, monta la barra lateral según los permisos (CU-01 paso 4: solo los módulos
   del perfil) y emite el evento `th:listo` con la sesión: document.addEventListener("th:listo", e => e.detail).
   Las páginas públicas (login, registro) usan data-publica="1" y no cargan shell.js. */
(function () {
  "use strict";

  // Menú del Penpot, en su orden. `permiso`: código que debe tener el usuario para ver el módulo.
  const MENU = [
    { id: "bandeja", texto: "Bandeja de entrada", href: "/bandeja.html", permiso: null },
    { id: "clientes", texto: "Clientes", href: "/clientes.html", permiso: "clientes.consultar" },
    { id: "facturas", texto: "Facturas", href: "/facturas.html", permiso: "facturas.consultar" },
    { id: "cobros", texto: "Cobros y conciliación", href: "/cobros.html", permiso: "cobros.consultar" },
    { id: "aprobaciones", texto: "Aprobaciones", href: "/aprobaciones.html", permiso: "aprobaciones.resolver" },
    { id: "incidencias", texto: "Incidencias de correo", href: "/incidencias.html", permiso: "incidencias.gestionar" },
    { id: "recordatorios", texto: "Recordatorios", href: "/recordatorios.html", permiso: "recordatorios.suspender" },
    { id: "usuarios", texto: "Usuarios y permisos", href: "/usuarios.html", permiso: "usuarios.asignar_cartera" },
  ];

  function construir(sesion) {
    const pagina = document.body.dataset.pagina;
    const seccion = document.body.dataset.seccion || pagina;
    const permisos = new Set(sesion.permisos || []);
    const contenido = document.getElementById("contenido");

    const app = document.createElement("div");
    app.className = "app";
    const enlaces = MENU.filter((m) => !m.permiso || permisos.has(m.permiso))
      .map((m) => `<a href="${m.href}" data-i18n${m.id === seccion ? ' aria-current="page"' : ""}>${m.texto}</a>`)
      .join("");
    app.innerHTML = `
      <aside class="lateral" aria-label="Menú principal">
        <div class="lateral__marca"><strong>TurbineH</strong><span data-i18n>Facturación</span></div>
        <nav class="lateral__nav">${enlaces}</nav>
        <div class="lateral__salir"><button type="button" id="th-salir" data-i18n>Cerrar sesión</button></div>
      </aside>
      <div class="principal">
        <header class="cabecera">
          <button class="cabecera__menu" type="button" id="th-menu" aria-label="Abrir menú" data-i18n-aria-label="Abrir menú">☰</button>
          <form id="th-buscar" role="search" class="cabecera__form">
            <input class="cabecera__buscar" type="search" name="q" placeholder="Buscar cliente, factura o NIF…" data-i18n-placeholder aria-label="Buscar" data-i18n-aria-label="Buscar">
          </form>
          <div class="cabecera__usuario">
            <select class="cabecera__idioma" id="th-idioma" aria-label="Idioma"><option value="es">ES</option><option value="en">EN</option></select>
            <span class="cabecera__avatar" aria-hidden="true"></span>
            <div class="cabecera__texto">
              <div class="cabecera__nombre">${TH.esc(sesion.usuario.nombre)}</div>
              <div class="cabecera__rol" data-i18n>${TH.esc(sesion.usuario.rol || "Pendiente de rol")}</div>
            </div>
          </div>
        </header>
      </div>`;
    const principal = app.querySelector(".principal");
    document.body.insertBefore(app, document.body.firstChild);
    principal.appendChild(contenido);

    if (document.body.dataset.cu) {
      const nota = document.createElement("div");
      nota.className = "anotacion-cu";
      nota.textContent = document.body.dataset.cu;
      document.body.appendChild(nota);
    }
    if (TH.param("anotaciones") === "1") document.body.classList.add("con-anotaciones");

    document.getElementById("th-salir").addEventListener("click", async () => {
      try { await TH.api("POST", "/api/acceso/cerrar-sesion"); } finally { location.href = "/login.html"; }
    });
    document.getElementById("th-menu").addEventListener("click", () => document.body.classList.toggle("menu-abierto"));
    const selIdioma = document.getElementById("th-idioma");
    selIdioma.value = TH.idioma;
    selIdioma.addEventListener("change", () => TH.cambiarIdioma(selIdioma.value));
    document.getElementById("th-buscar").addEventListener("submit", (e) => {
      e.preventDefault();
      const q = e.target.q.value.trim();
      if (!q) return;
      location.href = /^[A-Z]{2,4}-\d{4}-\d+/i.test(q) ? "/facturas.html?q=" + encodeURIComponent(q) : "/clientes.html?q=" + encodeURIComponent(q);
    });
  }

  async function iniciar() {
    document.body.style.visibility = "hidden";
    let sesion;
    try {
      sesion = await TH.sesion();
    } catch (e) {
      location.href = "/login.html";
      return;
    }
    construir(sesion);
    TH.traducir();
    document.body.style.visibility = "";
    document.dispatchEvent(new CustomEvent("th:listo", { detail: sesion }));
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
