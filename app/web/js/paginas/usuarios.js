/* CU-02 paso 1: buscar un empleado, abrir su ficha o registrar uno nuevo. */
(function () {
  "use strict";

  const form = document.getElementById("buscar");
  const campo = document.getElementById("q");
  const tabla = document.querySelector(".tabla--usuarios");
  const filas = document.getElementById("filas");
  const mas = document.getElementById("mas");
  const errorPagina = document.getElementById("error-pagina");
  const estadoUsuarios = document.getElementById("estado-usuarios");
  const nuevo = document.querySelector(".usuarios__nuevo");

  let empleados = [];
  let cursor = null;
  let cargando = false;
  let error = null;
  let solicitud = 0;
  let demora;

  function estado(empleado) {
    if (empleado.pendiente) return ["Pendiente de rol", "aviso"];
    if (empleado.estado === "ACTIVA") return ["Activo", "exito"];
    return ["Inactivo", "neutra"];
  }

  function renderizar() {
    filas.replaceChildren();
    for (const empleado of empleados) {
      const [texto, tipo] = estado(empleado);
      const fila = filas.insertRow();
      fila.classList.toggle("pendiente", empleado.pendiente);
      const celda = fila.insertCell();
      const nombre = empleado.pendiente ? TH.t("Nuevo: {nombre}", { nombre: empleado.nombre }) : empleado.nombre;
      if (empleado.editable) {
        const enlace = document.createElement("a");
        enlace.className = "usuarios__empleado";
        enlace.href = "/usuario-asignar.html?id=" + encodeURIComponent(empleado.id);
        enlace.textContent = nombre;
        celda.append(enlace);
        fila.classList.add("navegable");
        fila.addEventListener("click", (evento) => {
          if (!evento.target.closest("a") && !window.getSelection()?.toString()) enlace.click();
        });
      } else {
        celda.textContent = nombre;
      }
      fila.insertCell().textContent = empleado.email;
      fila.insertCell().textContent = TH.t(empleado.rol || "— sin asignar —");
      fila.insertCell().textContent = empleado.clientes_asignados;
      const insignia = document.createElement("span");
      insignia.className = "insignia insignia--" + tipo;
      insignia.textContent = TH.t(texto);
      fila.insertCell().append(insignia);
    }
    if (!empleados.length && !error) {
      const celda = filas.insertRow().insertCell();
      celda.colSpan = 5;
      celda.textContent = TH.t(cargando ? "Cargando empleados…" : "No se encontraron empleados.");
    }
    tabla.setAttribute("aria-busy", String(cargando));
    mas.classList.toggle("oculto", !cursor);
    mas.disabled = cargando;
    estadoUsuarios.textContent = cargando || error ? "" : TH.t(
      empleados.length === 1 ? "{n} empleado mostrado" : "{n} empleados mostrados",
      { n: empleados.length },
    );
    if (error) TH.mostrarError(error, errorPagina);
    else errorPagina.classList.add("oculto");
  }

  async function cargar(ampliar = false) {
    const numero = ++solicitud;
    const parametros = new URLSearchParams();
    const texto = campo.value.trim();
    if (texto) parametros.set("q", texto);
    if (ampliar) parametros.set("cursor", cursor);
    else {
      empleados = [];
      cursor = null;
      const url = new URL(location.href);
      if (texto) url.searchParams.set("q", texto);
      else url.searchParams.delete("q");
      history.replaceState(null, "", url);
    }
    cargando = true;
    error = null;
    renderizar();
    try {
      const pagina = await TH.api("GET", "/api/acceso/usuarios?" + parametros);
      if (numero !== solicitud) return;
      empleados = [...empleados, ...pagina.resultados];
      cursor = pagina.siguiente;
    } catch (err) {
      if (numero !== solicitud) return;
      error = err;
    } finally {
      if (numero === solicitud) {
        cargando = false;
        renderizar();
      }
    }
  }

  document.addEventListener("th:listo", ({ detail: sesion }) => {
    if (!sesion.permisos.includes("usuarios.asignar_cartera")) {
      error = new Error("No tienes permiso para esta operación.");
      nuevo.classList.add("oculto");
      form.classList.add("oculto");
      renderizar();
      document.addEventListener("th:idioma", renderizar);
      return;
    }
    campo.value = TH.param("q") || "";
    form.addEventListener("submit", (evento) => {
      evento.preventDefault();
      clearTimeout(demora);
      cargar();
    });
    campo.addEventListener("input", () => {
      clearTimeout(demora);
      solicitud++;
      cargando = true;
      mas.disabled = true;
      tabla.setAttribute("aria-busy", "true");
      demora = setTimeout(cargar, 250);
    });
    mas.addEventListener("click", () => cargar(true));
    document.addEventListener("th:idioma", renderizar);
    const confirmacion = sessionStorage.getItem("th-confirmacion-permisos");
    if (confirmacion) {
      sessionStorage.removeItem("th-confirmacion-permisos");
      TH.mensaje("exito", confirmacion === "baja" ? "Cuenta desactivada" : "Permisos actualizados");
    }
    cargar();
  });
})();
