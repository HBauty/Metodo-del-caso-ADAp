/* Datos ficticios del prototipo, basados en persistencia/management/commands/cargar_demo.py. */
(function () {
  "use strict";

  const lector = [
    "clientes.consultar", "clientes.crear", "clientes.editar", "clientes.baja",
    "suscripciones.pausar", "suscripciones.registrar", "facturas.consultar", "cobros.consultar",
    "cobros.revisar_diferencia", "clientes.importar", "facturas.seguimiento",
  ];
  const administrador = [
    ...lector, "facturas.crear_manual", "clientes.todos", "usuarios.registrar_lector", "usuarios.asignar_cartera",
    "facturas.editar_borrador", "aprobaciones.resolver", "revisiones.resolver", "recordatorios.suspender",
    "incidencias.gestionar", "comprobantes.generar", "informes.consultar", "clientes.fusionar",
    "etiquetas.administrar", "facturas.exportar",
  ];
  const roles = new Map([
    ["Lector", lector],
    ["Lector con facturación manual", [...lector, "facturas.crear_manual"]],
    ["Administrador", administrador],
    ["Superadministrador", [...administrador, "usuarios.crear_administrador", "plantilla.modificar", "recordatorios.configurar", "configuracion.actualizar"]],
  ]);
  const cuentas = [
    ["superadministrador", "Marta Ruiz", "marta.ruiz", "Superadministrador", []],
    ["administrador", "Laura Pérez", "laura.perez", "Administrador", []],
    ["lector", "Carlos Díaz", "carlos.diaz", "Lector", ["mar-azul", "sol", "rio-verde"]],
  ];
  const clientes = [
    ["mar-azul", "Hotel Mar Azul S.L.", "Hotel Mar Azul", "B12345678", "Av. Andalucía 12, 29002 Málaga", "Hotel", "pro"],
    ["sierra-nevada", "Grupo Sierra Nevada", "Grupo Sierra Nevada", "B87654321", "Camino de Ronda 80, 18004 Granada", "Hotel", "premium"],
    ["sol", "Apartamentos Sol", "Apartamentos Sol", "B11223344", "Av. Ricardo Soriano 25, 29601 Marbella", "Apartamentos", "pro"],
    ["alameda", "Hostal La Alameda", "Hostal La Alameda", "B55667788", "Alameda de Hércules 40, 41002 Sevilla", "Hostal", "basico"],
    ["rio-verde", "Camping Río Verde", "Camping Río Verde", "B33445566", "Camino del Río 5, 11610 Grazalema", "Camping", "pro"],
    ["costa-brava", "Resort Costa Brava", "Resort Costa Brava", "B77889900", "Passeig del Mar 21, 17230 Palamós", "Resort", "premium"],
  ];
  const tarifas = [
    ["basico", "Básico", "0.00", "249999.99", "120.00"],
    ["pro", "Pro", "250000.00", "500000.00", "180.00"],
    ["premium", "Premium", "500000.01", "9999999999.99", "250.00"],
  ];
  const campos = [
    ["nombre_empresa", "Nombre de empresa", 200, true],
    ["nombre_comercial", "Nombre comercial", 200],
    ["razon_social", "Razón social", 200, true],
    ["nif_identificador_fiscal", "NIF", 20, true],
    ["pais", "País", 100, true],
    ["moneda", "Moneda", 3, true],
    ["direccion", "Dirección fiscal"],
    ["datos_contacto_general", "Datos de contacto generales"],
    ["condiciones_pago_particulares", "Condiciones de pago particulares"],
    ["fecha_contratacion", "Fecha de contratación", 10, true],
    ["sector", "Sector", 100],
    ["contactos", "Contactos"],
  ];
  const obligatorios = ["nombre_comercial", "direccion", "contactos", "condiciones_pago_particulares"];
  const menu = [
    ["bandeja", null], ["clientes", "clientes.consultar"], ["facturas", "facturas.consultar"],
    ["cobros", "cobros.consultar"], ["aprobaciones", "aprobaciones.resolver"], ["incidencias", "incidencias.gestionar"],
    ["recordatorios", "recordatorios.suspender"], ["usuarios", "usuarios.asignar_cartera"],
  ];

  Object.assign(THDemo, {
    cuentas: cuentas.map(([id]) => id),
    rolesDemo: cuentas.map(([id, nombre, alias, rol]) => ({ id, nombre, rol, email: alias + "@turbine.example" })),
    permisos: (rol) => [...(roles.get(rol) || [])].sort(),
    menu,
    clavePublica: "TurbineDemo",
    dominioPublico: "turbine.example",
    campos,
    plantilla: {
      campos: campos.map(([campo, etiqueta, , fijo]) => ({ campo, etiqueta, fijo: Boolean(fijo), obligatorio: Boolean(fijo || obligatorios.includes(campo)) })),
    },
  });

  THDemo.sembrar((state) => {
    const hoy = THDemo.fechaLocal();
    const inicio = THDemo.sumarDias(hoy, -380).slice(0, 8) + "01";
    state.usuarios = Object.fromEntries(cuentas.map(([id, nombre, alias, rol, cartera]) => [id, {
      id, nombre, email: alias + "@" + THDemo.dominioPublico, rol, rol_base: rol, clientes: cartera.slice(),
      estado: "ACTIVA", fecha_registro: inicio + "T08:00:00Z", version: id === "lector" ? 2 : 1,
    }]));
    state.tarifas = Object.fromEntries(tarifas.map(([id, nombre, minimo, maximo, cuota]) => [id, {
      id, nombre, ingreso_anual_min: minimo, ingreso_anual_max: maximo, cuota_mensual_base: cuota, moneda: "EUR",
    }]));
    state.clientes = Object.fromEntries(clientes.map(([id, empresa, comercial, nif, direccion, sector, plan]) => {
      const email = "facturas@" + (id === "sierra-nevada" ? "rebote.invalid" : id + ".example");
      const condiciones = "Transferencia a 5 días";
      const contactos = [{
        id: "contacto-" + id, nombre: id === "mar-azul" ? "Elena Martín" : "Administración",
        email, telefono: null, tipo_contacto: "FACTURACION", idioma: "es", activo: true,
      }];
      if (id === "mar-azul") contactos.push({
        id: "contacto-juan", nombre: "Juan Ríos", email: "direccion@mar-azul.example", telefono: null,
        tipo_contacto: "PRINCIPAL", idioma: "es", activo: false,
      });
      const tarifa = state.tarifas[plan];
      const pausa = id === "sol" ? { motivo: "Cierre temporal por reformas.", fecha_inicio: hoy, fecha_reactivacion_prevista: THDemo.sumarDias(hoy, 30) } : null;
      const retenida = id === "costa-brava";
      return [id, {
        id, nombre_empresa: empresa, nombre_comercial: comercial, razon_social: empresa, nif_identificador_fiscal: nif, direccion, sector,
        ubicacion: direccion.split(", ").at(-1).replace(/^\d+\s+/, ""), pais: "España", moneda: "EUR", fecha_contratacion: inicio,
        datos_contacto_general: email, condiciones_pago_particulares: condiciones, estado_ficha: "ACTIVO", idioma_facturacion: "es",
        etiquetas: ["mar-azul", "sol"].includes(id) ? ["Costa del Sol"] : [], contactos, version: 1,
        suscripcion: {
          id: "suscripcion-" + id, tarifa: { id: plan, nombre: tarifa.nombre }, comercial: { id: "lector", nombre: "Carlos Díaz" },
          fecha_inicio: inicio, cuota_mensual_acordada: retenida ? "187.50" : tarifa.cuota_mensual_base,
          rango_anual_desde: tarifa.ingreso_anual_min, rango_anual_hasta: tarifa.ingreso_anual_max,
          moneda: "EUR", condiciones_pago: condiciones, estado_suscripcion: pausa || retenida ? "PAUSADA" : "ACTIVA",
          proxima_emision: pausa || retenida ? null : THDemo.siguienteMes(hoy), pausa, retenida, version: pausa ? 2 : 1,
        },
      }];
    }));
    state.notas = { fichas: {}, facturas: {} };
    state.revisiones = {};
  });
})();
