/* CU-02: seleccionar al empleado, asignar un rol y una cartera y guardar los permisos (FR4, NFR8). */
(function () {
  "use strict";

  const form = document.getElementById("form-asignar");
  const email = document.getElementById("email");
  const rol = document.getElementById("rol");
  const activa = document.getElementById("activa");
  const filtro = document.getElementById("filtro");
  const lista = document.getElementById("clientes");
  const contador = document.getElementById("contador");
  const clientesNoDisponibles = document.getElementById("clientes-no-disponibles");
  const guardar = document.getElementById("guardar");
  const avisoBaja = document.getElementById("aviso-baja");
  const errorPagina = document.getElementById("error-pagina");
  const abrirFicha = document.getElementById("abrir-ficha");
  const carga = document.getElementById("carga");
  const miga = document.getElementById("miga");
  const titulo = document.getElementById("titulo");
  const id = TH.param("id");
  const rutaUsuarios = "/api/acceso/usuarios";
  const controles = [email, rol, activa, filtro, lista, guardar];

  let empleado;
  let catalogo = [];
  let seleccion = new Set();
  let noDisponibles = 0;
  let editable = false;
  let guardando = false;
  let error = null;

  function actualizarContador() {
    const n = seleccion.size;
    contador.textContent = TH.t(n === 1 ? "{n} cliente seleccionado" : "{n} clientes seleccionados", { n });
    clientesNoDisponibles.classList.toggle("oculto", !noDisponibles);
    clientesNoDisponibles.textContent = TH.t(
      noDisponibles === 1 ? "Se conserva {n} cliente fuera del catálogo." : "Se conservan {n} clientes fuera del catálogo.",
      { n: noDisponibles },
    );
  }

  function normalizar(texto) {
    return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  }

  function mostrarClientes() {
    const consulta = normalizar(filtro.value);
    const visibles = catalogo.filter((cliente) => normalizar(cliente.nombre_empresa).includes(consulta));
    lista.querySelectorAll(".casilla, .asignar__vacio").forEach((el) => el.remove());
    for (const cliente of visibles) {
      const etiqueta = document.createElement("label");
      etiqueta.className = "casilla";
      const casilla = document.createElement("input");
      casilla.type = "checkbox";
      casilla.value = cliente.id;
      casilla.checked = seleccion.has(cliente.id);
      etiqueta.append(casilla, cliente.nombre_empresa);
      lista.append(etiqueta);
    }
    if (!visibles.length) {
      const vacio = document.createElement("span");
      vacio.className = "asignar__vacio";
      vacio.textContent = TH.t(consulta ? "No se encontraron clientes." : "No hay clientes disponibles.");
      lista.append(vacio);
    }
  }

  function sincronizarEstado() {
    controles.forEach((elemento) => { elemento.disabled = !editable || guardando; });
    avisoBaja.classList.toggle("oculto", !editable || activa.checked || empleado?.estado === "BAJA");
  }

  function mostrarError(err, enfocar = false) {
    error = err;
    errorPagina.classList.toggle("oculto", !err);
    abrirFicha.classList.add("oculto");
    form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
    if (!err) return;
    TH.mostrarError(err, errorPagina, form);
    const idFicha = err.codigo === "empleado_ya_registrado" ? err.detalles.id_usuario : empleado?.id;
    if (idFicha && ["empleado_ya_registrado", "conflicto_concurrencia"].includes(err.codigo)) {
      abrirFicha.href = "/usuario-asignar.html?id=" + encodeURIComponent(idFicha);
      abrirFicha.textContent = TH.t(err.codigo === "empleado_ya_registrado" ? "Abrir ficha del empleado" : "Cargar la versión actual");
      abrirFicha.classList.remove("oculto");
    }
    if (enfocar) errorPagina.focus();
  }

  function traducirDatos() {
    miga.textContent = empleado?.nombre || TH.t(id ? "Asignar rol y cartera" : "Registrar empleado");
    titulo.textContent = empleado ? TH.t("{nombre} · asignar permisos", { nombre: empleado.nombre }) : miga.textContent;
    for (const opcion of rol.options) opcion.textContent = TH.t(opcion.value || "Selecciona un rol");
    const vacio = lista.querySelector(".asignar__vacio");
    if (vacio) vacio.textContent = TH.t(filtro.value.trim() ? "No se encontraron clientes." : "No hay clientes disponibles.");
    if (rol.options.length) actualizarContador();
    if (error) mostrarError(error);
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (!editable || guardando) return;
    mostrarError(null);
    if (!email.checkValidity() || !rol.value) {
      const detalles = {};
      if (!email.checkValidity()) detalles.email = "Introduce un correo electrónico válido.";
      if (!rol.value) detalles.rol = "Selecciona un rol válido.";
      mostrarError(new TH.ErrorApi(400, {
        error: "datos_invalidos",
        mensaje: detalles.email || detalles.rol,
        detalles,
      }), true);
      return;
    }
    const cuerpo = { rol: rol.value, clientes: [...seleccion], activa: activa.checked };
    if (empleado) {
      cuerpo.id_usuario = empleado.id;
      cuerpo.version = empleado.version;
    } else {
      cuerpo.email = email.value.trim();
    }
    guardando = true;
    sincronizarEstado();
    try {
      const actualizado = await TH.api("POST", rutaUsuarios + "/asignar", cuerpo);
      sessionStorage.setItem("th-confirmacion-permisos", actualizado.estado === "BAJA" ? "baja" : "ok");
      location.href = "/usuarios.html";
    } catch (err) {
      guardando = false;
      if (err.codigo === "conflicto_concurrencia") editable = false;
      sincronizarEstado();
      mostrarError(err, true);
    }
  }

  document.addEventListener("th:listo", async ({ detail: sesion }) => {
    traducirDatos();
    document.addEventListener("th:idioma", traducirDatos);
    if (!sesion.permisos.includes("usuarios.asignar_cartera")) {
      form.classList.add("oculto");
      mostrarError(new Error("No tienes permiso para esta operación."));
      return;
    }
    carga.classList.remove("oculto");
    form.setAttribute("aria-busy", "true");
    try {
      const [rolesApi, clientesApi, detalle] = await Promise.all([
        TH.api("GET", "/api/acceso/roles"),
        TH.api("GET", "/api/acceso/clientes-asignables"),
        id ? TH.api("GET", rutaUsuarios + "/" + encodeURIComponent(id)) : null,
      ]);
      empleado = detalle;
      catalogo = clientesApi.resultados;
      const roles = rolesApi.resultados.map((opcion) => opcion.nombre);
      seleccion = new Set(empleado?.clientes || []);
      const disponibles = new Set(catalogo.map((cliente) => cliente.id));
      noDisponibles = [...seleccion].filter((cliente) => !disponibles.has(cliente)).length;
      editable = !empleado || empleado.editable;

      rol.add(new Option("", ""));
      rol.options[0].disabled = true;
      if (empleado?.rol && !roles.includes(empleado.rol)) roles.push(empleado.rol);
      for (const nombre of roles) rol.add(new Option("", nombre));
      rol.value = empleado?.rol || "";
      email.readOnly = Boolean(empleado);
      email.value = empleado?.email || "";
      activa.checked = !empleado || empleado.estado === "ACTIVA" || empleado.pendiente;
      mostrarClientes();
      traducirDatos();
      sincronizarEstado();
      if (!editable) mostrarError(new Error("No tienes permiso para editar los datos de este empleado."));
    } catch (err) {
      form.classList.add("oculto");
      mostrarError(err);
    } finally {
      form.removeAttribute("aria-busy");
      carga.classList.add("oculto");
    }
  });

  lista.addEventListener("change", (evento) => {
    const casilla = evento.target;
    if (casilla.checked) seleccion.add(casilla.value);
    else seleccion.delete(casilla.value);
    actualizarContador();
  });
  filtro.addEventListener("input", mostrarClientes);
  activa.addEventListener("change", sincronizarEstado);
  form.addEventListener("submit", enviar);
})();
