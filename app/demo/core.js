/* Transporte local de la demo. Se carga solo en el sitio estático generado. */
(function () {
  "use strict";

  const VERSION = 2;
  const ALMACEN = "turbineh-demo-datos";
  const SESION = "turbineh-demo-sesion";
  const modulos = new Map();
  const semillas = [];
  let cola = Promise.resolve();

  const errores = {
    datos_invalidos: [400, "Revisa los datos marcados."],
    dominio_no_corporativo: [400, "Acceso solo para cuentas corporativas"],
    usuario_no_existe: [401, "Usuario no registrado"],
    credenciales_incorrectas: [401, "Credenciales incorrectas o cuenta inactiva"],
    no_autenticado: [403, "Debes iniciar sesión con una cuenta activa."],
    permiso_denegado: [403, "No tienes permiso para esta operación."],
    no_encontrado: [404, "El recurso solicitado no existe."],
    metodo_no_permitido: [405, "Método no permitido."],
    conflicto_concurrencia: [409, "Otro usuario ha modificado estos datos. Recarga para ver la versión actual."],
    correo_ya_registrado: [409, "Correo ya registrado"],
    empleado_ya_registrado: [409, "Ya existe un empleado con este correo. Abre su ficha para editar los permisos."],
    nif_duplicado: [409, "Ya existe un cliente con ese identificador fiscal."],
    operacion_no_permitida: [422, "La operación no está disponible en el estado actual."],
  };

  function error(codigo = "no_encontrado", mensaje, detalles) {
    codigo = codigo.toLowerCase();
    const [estado, texto] = errores[codigo] || [400, "Revisa los datos marcados."];
    if (window.TH) throw new TH.ErrorApi(estado, { error: codigo, mensaje: mensaje || texto, detalles });
    throw Object.assign(new Error(mensaje || texto), { estado, codigo, detalles: detalles || {} });
  }

  function cargar() {
    try {
      const datos = JSON.parse(localStorage.getItem(ALMACEN));
      if (datos?.version === VERSION && datos.state?.usuarios && datos.state?.clientes) return datos.state;
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
    }
    const state = {};
    for (const sembrar of semillas) sembrar(state);
    return state;
  }

  function guardar(state) {
    localStorage.setItem(ALMACEN, JSON.stringify({ version: VERSION, state }));
  }

  function carrera(tarea) {
    // Las operaciones financieras pueden esperar la generación de un PDF. Serializar sus cambios entre pestañas.
    if (navigator.locks) return navigator.locks.request(ALMACEN, tarea);
    const siguiente = cola.then(tarea);
    cola = siguiente.catch(() => {});
    return siguiente;
  }

  function usuarioActual(state) {
    const id = localStorage.getItem(SESION);
    const usuario = id && state.usuarios[id];
    return usuario?.estado === "ACTIVA" && usuario.rol ? usuario : null;
  }

  function activar(id) {
    if (id) localStorage.setItem(SESION, id);
    else localStorage.removeItem(SESION);
  }

  function sesionDe(usuario) {
    if (!usuario) return null;
    const { id, nombre, email, rol, rol_base, clientes } = usuario;
    const permisos = THDemo.permisos(rol);
    return {
      usuario: { id, nombre, email, rol, rol_base },
      permisos,
      modulos: THDemo.menu.filter(([, permiso]) => !permiso || permisos.includes(permiso)).map(([modulo]) => modulo),
      clientes_asignados: clientes.slice(),
    };
  }

  function fechaLocal() {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  }

  function sumarDias(iso, dias) {
    const fecha = new Date(iso + "T00:00:00Z");
    fecha.setUTCDate(fecha.getUTCDate() + dias);
    return fecha.toISOString().slice(0, 10);
  }

  function siguienteMes(iso) {
    return sumarDias(iso.slice(0, 8) + "01", 32).slice(0, 8) + "01";
  }

  function versionar(recurso, version, opcional = false) {
    if (opcional && version == null) return;
    if (!Number.isInteger(version) || version < 1) error("datos_invalidos", "Falta la versión leída (NFR8).", { version: "Obligatorio" });
    if (recurso.version !== version) error("conflicto_concurrencia");
  }

  function api(metodo, entrada, datos) {
    const mutacion = metodo !== "GET" && metodo !== "HEAD";
    const ejecutar = async () => {
      const state = cargar();
      const url = new URL(entrada, location.origin);
      const partes = url.pathname.split("/").filter(Boolean);
      const [prefijo, modulo, ...segmentos] = partes.map(decodeURIComponent);
      const ruta = "/" + segmentos.map(encodeURIComponent).join("/");
      const handler = modulos.get(modulo);
      if (url.origin !== location.origin || prefijo !== "api" || !handler) error();

      const actor = usuarioActual(state);
      const sesion = sesionDe(actor);
      if (modulo !== "acceso" && !sesion) error("no_autenticado");
      const cuerpo = datos instanceof FormData ? Object.fromEntries(datos) : datos || {};
      const consulta = url.searchParams;
      let cambioSesion;

      function exigir(...permisos) {
        if (!sesion) error("no_autenticado");
        if (permisos.some((permiso) => !sesion.permisos.includes(permiso))) error("permiso_denegado");
      }

      function visible(id, otraSesion = sesion) {
        return Boolean(otraSesion && (otraSesion.permisos.includes("clientes.todos") || otraSesion.clientes_asignados.includes(id)));
      }

      function autorizar(permiso, id) {
        exigir(permiso);
        if (id && !visible(id)) error("permiso_denegado", "Cliente fuera de tu cartera.");
      }

      function pagina(filas, base = 50) {
        const cursor = consulta.get("cursor");
        if (cursor && !/^\d{1,8}$/.test(cursor)) error("datos_invalidos", "El cursor no es válido.", { cursor: "Recarga la lista." });
        const inicio = Number(cursor || 0);
        const tam = Number(consulta.get("tam") || base);
        const fin = inicio + (Number.isInteger(tam) && tam > 0 ? Math.min(tam, 200) : base);
        return { resultados: filas.slice(inicio, fin), siguiente: fin < filas.length ? String(fin) : null };
      }

      const resultado = await handler({
        state, actor, sesion, metodo, ruta, segmentos, consulta, cuerpo, pagina, exigir, error, visible, autorizar,
        activar(id) { cambioSesion = id; },
      });
      if (mutacion) guardar(state);
      if (cambioSesion !== undefined) activar(cambioSesion);
      return resultado;
    };
    return mutacion ? carrera(ejecutar) : ejecutar();
  }

  function entrar(id) {
    return carrera(() => {
      const state = cargar();
      const usuario = state.usuarios[id];
      if (!THDemo.cuentas.includes(id) || usuario?.estado !== "ACTIVA" || !usuario.rol) error("credenciales_incorrectas");
      guardar(state);
      activar(id);
    });
  }

  function restablecer() {
    return carrera(() => {
      localStorage.removeItem(ALMACEN);
      activar(null);
      guardar(cargar());
    });
  }

  window.THDemo = {
    api, entrar, restablecer, error, fechaLocal, sumarDias, siguienteMes, versionar, sesionDe,
    nuevoId: () => crypto.randomUUID(),
    sembrar(iniciar) { semillas.push(iniciar); },
    register(modulo, handler) { modulos.set(modulo, handler); },
  };
})();
