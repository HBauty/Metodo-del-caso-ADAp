(function () {
  "use strict";

  const ROL_CUENTAS = "usuarios.asignar_cartera";
  const ROL_ADMINISTRAR = "usuarios.crear_administrador";
  const rolesAsignables = [
    { nombre: "Lector", rol_base: "Lector", descripcion: "Gestiona clientes y consulta facturas y cobros de su cartera." },
    { nombre: "Lector con facturación manual", rol_base: "Lector", descripcion: "Puede crear y emitir facturas manuales para su cartera." },
    { nombre: "Administrador", rol_base: "Administrador", descripcion: "Gestiona clientes, facturación, cobros y permisos de lectores." },
  ];

  const texto = (valor) => typeof valor === "string" ? valor.trim() : "";
  const correo = (valor) => texto(valor).toLowerCase();

  function validarCorreo(email) {
    if (!/^[^\s@]+@[^\s@]+$/.test(email) || !email.endsWith("@" + THDemo.dominioPublico)) {
      THDemo.error("dominio_no_corporativo", null, { email: "Usa un correo ficticio @" + THDemo.dominioPublico + "." });
    }
  }

  function alta(state, email, nombre, preregistrado) {
    const id = THDemo.nuevoId();
    const usuario = {
      id, nombre, email, rol: null, rol_base: null, clientes: [], estado: "PENDIENTE",
      version: 1, fecha_registro: new Date().toISOString(), preregistrado,
    };
    state.usuarios[id] = usuario;
    return usuario;
  }

  function acceso(ctx) {
    const { state, actor, sesion, metodo, ruta, segmentos, consulta, cuerpo, pagina, exigir, error, visible, activar } = ctx;
    const usuarios = Object.values(state.usuarios);
    const email = correo(cuerpo.email);
    const nombre = texto(cuerpo.nombre);
    const usuarioCorreo = () => usuarios.find((usuario) => usuario.email === email);

    if (metodo === "GET" && ruta === "/csrf") return { ok: true };
    if (metodo === "GET" && ruta === "/sesion") {
      exigir();
      return sesion;
    }
    if (metodo === "POST" && ruta === "/cerrar-sesion") {
      activar(null);
      return { ok: true };
    }
    if (metodo === "POST" && ruta === "/iniciar-sesion") {
      if (!email || !cuerpo.clave) {
        const campos = Object.fromEntries([["email", email], ["clave", cuerpo.clave]].filter(([, valor]) => !valor).map(([campo]) => [campo, "Obligatorio"]));
        error("datos_invalidos", "Introduce tu correo corporativo y tu contraseña.", campos);
      }
      validarCorreo(email);
      const usuario = usuarioCorreo();
      if (!usuario) error("usuario_no_existe");
      if (cuerpo.clave !== THDemo.clavePublica || !usuario.rol || usuario.estado !== "ACTIVA" || usuario.preregistrado) {
        error("credenciales_incorrectas");
      }
      activar(usuario.id);
      return THDemo.sesionDe(usuario);
    }
    if (metodo === "POST" && ruta === "/registro") {
      if (!nombre || !email || !cuerpo.clave) error("datos_invalidos", "Completa todos los campos.");
      validarCorreo(email);
      if (cuerpo.repetir_clave !== undefined && cuerpo.clave !== cuerpo.repetir_clave) {
        error("datos_invalidos", "Las contraseñas no coinciden.", { repetir_clave: "Las contraseñas no coinciden." });
      }
      if (cuerpo.clave !== THDemo.clavePublica) {
        error("datos_invalidos", "Usa la contraseña pública de la demo.", { clave: "Usa la contraseña pública de la demo: " + THDemo.clavePublica + "." });
      }
      let usuario = usuarioCorreo();
      if (usuario && !usuario.preregistrado) error("correo_ya_registrado", null, { redirigir: "/login.html" });
      if (usuario) Object.assign(usuario, { nombre, preregistrado: false, version: usuario.version + 1 });
      else usuario = alta(state, email, nombre, false);
      return { id: usuario.id, estado: usuario.estado };
    }

    exigir(ROL_CUENTAS);
    const esSuper = sesion.permisos.includes(ROL_ADMINISTRAR);
    const enAlcance = (usuario) => esSuper || !usuario.rol_base || usuario.rol_base === "Lector";
    const editable = (usuario) => usuario.id !== actor.id && usuario.rol_base !== "Superadministrador" && enAlcance(usuario);
    const detalle = (usuario) => ({
      id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol: usuario.rol, rol_base: usuario.rol_base,
      estado: usuario.estado, pendiente: usuario.estado === "PENDIENTE", clientes_asignados: usuario.clientes.length,
      fecha_registro: usuario.fecha_registro, version: usuario.version, editable: editable(usuario), clientes: usuario.clientes.slice(),
    });

    if (metodo === "GET" && ruta === "/usuarios") {
      const q = correo(consulta.get("q"));
      return pagina(usuarios.filter((u) => enAlcance(u) && (u.nombre.toLowerCase().includes(q) || u.email.includes(q)))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")).map(detalle));
    }
    if (metodo === "GET" && ruta === "/roles") return { resultados: rolesAsignables.filter((rol) => rol.nombre !== "Administrador" || esSuper) };
    if (metodo === "GET" && ruta === "/clientes-asignables") {
      return {
        resultados: Object.values(state.clientes).filter((c) => c.estado_ficha !== "BAJA" && visible(c.id))
          .sort((a, b) => a.nombre_empresa.localeCompare(b.nombre_empresa, "es")).map(({ id, nombre_empresa }) => ({ id, nombre_empresa })),
      };
    }
    if (metodo === "POST" && ruta === "/usuarios/asignar") {
      const rol = rolesAsignables.find((r) => r.nombre === cuerpo.rol);
      if (!rol) error("datos_invalidos", "Selecciona un rol válido.", { rol: "Rol no válido" });
      if (rol.nombre === "Administrador" && !esSuper) error("permiso_denegado", "Solo el Superadministrador puede asignar el rol Administrador.");
      const clientes = cuerpo.clientes ?? [];
      if (!Array.isArray(clientes) || clientes.some((id) => !Object.hasOwn(state.clientes, id) || state.clientes[id].estado_ficha === "BAJA" || !visible(id))) {
        error("datos_invalidos", "Selecciona clientes disponibles.", { clientes: "Cartera no válida." });
      }
      if (cuerpo.activa !== undefined && typeof cuerpo.activa !== "boolean") {
        error("datos_invalidos", "Revisa los datos del formulario.", { activa: "Debe ser verdadero o falso." });
      }
      let usuario = cuerpo.id_usuario ? usuarios.find((u) => u.id === cuerpo.id_usuario) : usuarioCorreo();
      if (cuerpo.id_usuario && (!usuario || !enAlcance(usuario))) error("no_encontrado", "Empleado no encontrado");
      if (!cuerpo.id_usuario) validarCorreo(email);
      if (usuario && !editable(usuario)) error("permiso_denegado");
      if (usuario && !cuerpo.id_usuario && cuerpo.version === undefined) {
        error("empleado_ya_registrado", null, { id_usuario: usuario.id, email: "Correo ya registrado" });
      }
      if (usuario) THDemo.versionar(usuario, cuerpo.version);
      else usuario = alta(state, email, nombre || email.split("@")[0].replace(/[._-]/g, " "), true);
      Object.assign(usuario, {
        rol: rol.nombre, rol_base: rol.rol_base, clientes: [...new Set(clientes)], estado: cuerpo.activa === false ? "BAJA" : "ACTIVA",
        version: usuario.version + 1,
      });
      return detalle(usuario);
    }

    if (segmentos[0] === "usuarios" && segmentos.length >= 2) {
      const usuario = usuarios.find((u) => u.id === segmentos[1] && enAlcance(u));
      if (!usuario) error("no_encontrado", "Empleado no encontrado");
      if (metodo === "GET" && segmentos.length === 2) return detalle(usuario);
      if (metodo === "POST" && segmentos[2] === "desactivar" && segmentos.length === 3) {
        if (!editable(usuario)) error("permiso_denegado");
        THDemo.versionar(usuario, cuerpo.version);
        if (usuario.estado === "BAJA") error("operacion_no_permitida", "La cuenta ya está desactivada.");
        usuario.estado = "BAJA";
        usuario.version++;
        return detalle(usuario);
      }
    }
    error();
  }

  THDemo.register("acceso", acceso);
})();
