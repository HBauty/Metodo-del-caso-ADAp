# Cambios propuestos en el diagrama de clases de TurbineH

**Grupo Arquímedes · Sprint 5**

La propuesta parte de la vista general de [clases](Diagrama_de_Clases.puml) y de las API del [diagrama de arquitectura](Diagrama_de_Arquitectura.puml). Los bloques PlantUML son vistas parciales para integrar en el UML. Las operaciones indican los contratos de las nuevas clases. El [catálogo de patrones](Patrones_de_Diseño.md) explica cuándo conviene incorporar cada ampliación.

## 1. Facturación y documentos

### Cambios en `Factura`

| Elemento actual | Cambio concreto |
| --- | --- |
| `TipoFactura {RECURRENTE, PUNTUAL, PROPORCIONAL}` | Usar `TipoFactura {RECURRENTE, PUNTUAL, RECTIFICATIVA}` y añadir `prorrateada: Boolean`. La primera cuota parcial es `RECURRENTE` con `prorrateada = true`. Añadir `concepto` y `periodoFacturado` para identificar qué se cobra y a qué periodo corresponde. |
| `estadoFactura` | Sustituir por `estadoEmision {BORRADOR, EMITIDA, ANULADA}` y `estadoCobro {PENDIENTE, PAGADA, VENCIDA, INCOBRABLE}`. `ANULADA` recoge el valor del E/R. El CU-12 opera mediante la creación de una rectificativa vinculada. |
| `pausarSeguimiento(...)`, `actualizarEstadoCobro()` | Mantener `pausarSeguimiento(motivo, hasta)` y añadir `reanudarSeguimiento()` y `marcarPagada()`. Modelar motivo y fecha de revisión aparte. La pausa por disputa exige ambos valores. Una suspensión manual del CU-05 puede continuar hasta la reanudación. La diferencia de importe se deduce de los movimientos en `DISCREPANCIA`. |
| `calcular()`, `generarPdfEstandar()`, `enviarPorEmail()`, `registrarIncidenciaEntrega()` | Trasladar el cálculo a `EstrategiaCalculoFactura`, el PDF a `ServicioDocumentos`, y el envío y sus incidencias a `ServicioComunicaciones`. `Factura` conserva las transiciones de emisión y cobro. |
| `numeroFactura`, `facturaOrigen`, `urlPdfAlmacenado`, `hashPdfSha256` | El número es opcional mientras hay borrador. Representar el origen como asociación reflexiva opcional, obligatoria para rectificativas. Sustituir URL y hash duplicados por la asociación a `Documento`, obligatoria desde la emisión. |

### Clases y contratos

- **`FacturaBuilder` (Builder).** `conCliente(cliente)`, `conConcepto(concepto)`, `conTipo(tipo)`, `conPeriodo(periodo)`, `conSuscripcion(suscripcion)`, `conOriginal(original)`, `conVencimiento(fecha)` y `conImportes(importes)` devuelven el builder. `construir(): Factura` valida los datos mínimos y devuelve un borrador con ID nuevo. La factura recurrente requiere una suscripción. La rectificativa requiere una factura emitida del mismo cliente. Las comprobaciones fiscales completas y la aprobación se realizan antes de emitir.
- **`EstrategiaCalculoFactura` (Strategy).** `calcular(datos: DatosCalculoFactura): ImportesFactura` devuelve subtotal, porcentaje de IVA, importe de IVA y total. Implementaciones `CalculoRecurrente` (cuota acordada vigente), `CalculoProrrateado` (días facturables del alta hasta fin de mes), `CalculoPuntual` (importe introducido) y `CalculoRectificativo` (ajuste validado respecto del original). `ServicioFacturacion` selecciona la estrategia al crear o editar un borrador. Usar precisión decimal y el mismo criterio de redondeo en los cuatro cálculos. Aplicar NFR9.
- **`EstadoEmisionFactura` (State).** `validarEdicion()` y `validarEmision()` representan las reglas ligadas al estado. `Factura.editar(datos)` y `Factura.emitir(datosEmision, pdf)` consultan `EstadoBorrador`, `EstadoEmitida` o `EstadoAnulada` según su `estadoEmision`. Solo `EstadoBorrador` permite ambas operaciones. Tras emitir se fijan número, datos fiscales, importes y PDF. La persistencia guarda el enum y al cargar se obtiene el objeto de estado correspondiente.
- **`SolicitudAprobacion`.** Añadir `id`, `motivo`, `justificacion`, `estado {PENDIENTE, APROBADA, RECHAZADA}`, fechas, solicitante y resolución por usuario. Vincular cada solicitud a una factura o a una suscripción, con exactamente un objeto de aprobación. `ServicioFacturacion` comprueba la aprobación de las condiciones vigentes antes de emitir. Si la edición cambia las condiciones aprobadas, se vuelve a evaluar la excepción. CU-14 registra la resolución una sola vez.
- **`IFacturacion` y `FacturacionFacade` (Facade).** Exponer `prepararBorrador(actor, datos): UUID`, `editarBorrador(actor, idFactura, cambios)`, `previsualizar(actor, idFactura): Binary` y `emitir(actor, idFactura): UUID`. `emitirProgramada(idSuscripcion, periodo): UUID` deriva al mismo servicio de emisión bajo el contexto del trabajador. `IConsultaDeudas.consultarPendientes(idCliente)` da a Gestión el contrato interno de CU-04/FR25 y exige una llamada autorizada.
- **`ServicioDocumentos` y `Documento`.** `generarPdfDefinitivo(datos): Documento` y `generarComprobante(cliente, operacion): Comprobante` generan y guardan sus respectivos documentos. Cada `Documento` pertenece a un cliente y tiene ID, tipo (`FACTURA_PDF`, `CONTRATO`, `COMPROBANTE`), URI, SHA-256 y fecha de creación. El hash se calcula sobre los bytes almacenados. `leerVerificado(idDocumento): Binary` sirve esos mismos bytes a la descarga y al envío. Una vista previa es temporal. El contrato de CU-07 se adjunta ya firmado. Añadir `Comprobante` con un PDF propio, actor y fecha. Debe referenciar exactamente una factura, un movimiento o una notificación del cliente. Solo acredita un cobro o entrega confirmados.

```plantuml
@startuml
package Facturacion {
  interface IFacturacion
  interface IConsultaDeudas
  class FacturacionFacade
  class ServicioFacturacion
  class FacturaBuilder
  class Factura
  class SolicitudAprobacion
  interface EstrategiaCalculoFactura
  class CalculoRecurrente
  class CalculoProrrateado
  class CalculoPuntual
  class CalculoRectificativo
  interface EstadoEmisionFactura
  class EstadoBorrador
  class EstadoEmitida
  class EstadoAnulada
}
class Cliente
class "Suscripción" as Suscripcion
class Documento
class ServicioDocumentos
interface IComunicaciones

FacturacionFacade ..|> IFacturacion
FacturacionFacade ..|> IConsultaDeudas
FacturacionFacade --> ServicioFacturacion
ServicioFacturacion ..> FacturaBuilder
ServicioFacturacion ..> EstrategiaCalculoFactura : selecciona
ServicioFacturacion ..> ServicioDocumentos
ServicioFacturacion ..> SolicitudAprobacion
ServicioFacturacion ..> IComunicaciones : prepara aviso durable
FacturaBuilder ..> Factura : construye
CalculoRecurrente ..|> EstrategiaCalculoFactura
CalculoProrrateado ..|> EstrategiaCalculoFactura
CalculoPuntual ..|> EstrategiaCalculoFactura
CalculoRectificativo ..|> EstrategiaCalculoFactura
Factura ..> EstadoEmisionFactura : delega reglas
EstadoBorrador ..|> EstadoEmisionFactura
EstadoEmitida ..|> EstadoEmisionFactura
EstadoAnulada ..|> EstadoEmisionFactura
Cliente "1" -- "0..*" Factura : recibe
Suscripcion "0..1" -- "0..*" Factura : origina
Factura "0..*" --> "0..1" Factura : original rectificada
Factura "0..1" --> "0..1" Documento : PDF definitivo
Cliente "1" -- "0..*" Documento : posee
Factura "0..1" -- "0..*" SolicitudAprobacion
Suscripcion "0..1" -- "0..*" SolicitudAprobacion
ServicioDocumentos ..> Documento
@enduml
```

### Clientes, suscripciones y revisión anual

- **`Cliente`.** Alinear `EstadoFicha` con el E/R (`ACTIVO`, `PENDIENTE_BAJA`, `BAJA`). `IGestion.tramitarBaja(actor, idCliente)` detiene la emisión futura y consulta las deudas mediante `IConsultaDeudas`. Con saldo pendiente marca `PENDIENTE_BAJA` y prepara el aviso. Una vez liquidado el saldo pasa a `BAJA` lógica y conserva el histórico.
- **`Suscripción`.** Usar `Cliente "1" -- "0..*" Suscripcion`, con una sola suscripción vigente por cliente y las canceladas como histórico. La pausa se representa en `EstadoSuscripcion {ACTIVA, PAUSADA, CANCELADA}` y registra motivo, inicio y fecha prevista opcional según FR6. `emitirProgramada` comprueba la elegibilidad aunque el trabajo se haya encolado antes de una pausa o una baja.
- **`RevisionAnual`.** Cambiar `aprobada: Boolean` por `decision {PENDIENTE, ACEPTADA, RECHAZADA, AJUSTADA}` y guardar actor, motivo, fecha de resolución y `efectivaDesde` cuando proceda. La cuota aprobada se usa para los periodos futuros desde la fecha efectiva. Las facturas emitidas conservan los importes originales.

## 2. Cobros, avisos y trabajo en segundo plano

| Elemento | Cambio concreto |
| --- | --- |
| `MovimientoPago` y `PasarelaPagos` (Adapter) | Quitar `conectarPasarela()` y mover la comparación de importes a `ServicioConciliacion`. Representar ID externo, pasarela, fecha, moneda, importe y `estadoConciliacion {PENDIENTE, CONCILIADO, DISCREPANCIA}`. `PasarelaPagos.consultarMovimientos(desde, hasta)` devuelve movimientos normalizados. `StripeAdapter` realiza la consulta y traduce sus datos. Un movimiento se vincula como máximo a una factura. |
| `Notificación`, `IntentoEnvio` y `Incidencia` | Tipar `Notificación.tipo` y añadir `estadoEntrega {PENDIENTE, ENVIADA, ENTREGADA, FALLIDA}`, destinatario e identificador. Cada intento registra fecha, respuesta e ID externo. Una incidencia de entrega referencia la notificación. Una incidencia de pago puede referenciar el movimiento. La asociación con facturas permite varias en avisos de deuda y ninguna en avisos internos sin factura. |
| `IComunicaciones` y `ProveedorCorreo` (Facade y Adapter) | `ComunicacionesFacade` implementa `IComunicaciones` y delega `prepararAvisoFactura(idFactura)`, `enviarPendiente(idNotificacion)` y `reintentarEntrega(idIncidencia)` en `ServicioComunicaciones`. El servicio prepara avisos, registra intentos y gestiona incidencias. `ProveedorCorreo.enviar(mensaje, claveIdempotencia): ResultadoEnvio` y `consultarEstado(idExterno): EstadoProveedor` encapsulan el proveedor. `CorreoAdapter` traduce aceptación, fallo y confirmación de entrega. |
| `PagoConfirmado` (Observer) | `ServicioConciliacion` asocia el movimiento a la factura y registra `PagoConfirmado(idEvento, idFactura, idMovimiento, ocurridoEn)` en la transacción que confirma el pago. `PublicadorEventos` entrega los eventos persistidos a `ObservadorPago.alConfirmar(evento)` y registra el procesamiento por suscriptor. `DetenerRecordatorios` cancela los avisos pendientes de esa factura. `NotificarPago` registra la confirmación al cliente y el aviso al responsable, con deduplicación por evento y destinatario. |
| `ComandoTrabajo` y `ColaPersistente` (Command) | `ComandoTrabajo.ejecutar()` encapsula la acción. `EmitirFacturaProgramada(idSuscripcion, periodo)` llama a `IFacturacion`. `EnviarNotificacion(idNotificacion)` y `ReintentarEntrega(idIncidencia)` llaman a `IComunicaciones`. `PlanificadorTareas` encola los trabajos programados. `Trabajador` reserva, ejecuta, confirma o reprograma cada trabajo. La cola persiste tipo, parámetros serializables, clave de idempotencia, fecha programada, estado e intentos. El trabajador reconstruye el comando con la fachada correspondiente. |

```plantuml
@startuml
interface PasarelaPagos
class StripeAdapter
class ServicioConciliacion
class MovimientoPago
class Factura
class PagoConfirmado
class PublicadorEventos
interface ObservadorPago
class DetenerRecordatorios
class NotificarPago
interface IComunicaciones
class ComunicacionesFacade
class ServicioComunicaciones
interface ProveedorCorreo
class CorreoAdapter
class "Notificación" as Notificacion
class IntentoEnvio
class Incidencia
interface IFacturacion
interface ComandoTrabajo
class EmitirFacturaProgramada
class EnviarNotificacion
class ReintentarEntrega
class PlanificadorTareas
class Trabajador
class ColaPersistente

StripeAdapter ..|> PasarelaPagos
ServicioConciliacion --> PasarelaPagos
ServicioConciliacion ..> PagoConfirmado : registra
Factura "0..1" <-- "0..*" MovimientoPago : concilia
PublicadorEventos ..> PagoConfirmado
PublicadorEventos --> "0..*" ObservadorPago
DetenerRecordatorios ..|> ObservadorPago
NotificarPago ..|> ObservadorPago
DetenerRecordatorios ..> IComunicaciones
NotificarPago ..> IComunicaciones
ComunicacionesFacade ..|> IComunicaciones
ComunicacionesFacade --> ServicioComunicaciones
ServicioComunicaciones --> ProveedorCorreo
CorreoAdapter ..|> ProveedorCorreo
Notificacion "0..*" -- "0..*" Factura : comunica
Notificacion "1" -- "0..*" IntentoEnvio
Notificacion "0..1" -- "0..*" Incidencia : fallo de entrega
MovimientoPago "0..1" -- "0..*" Incidencia : incidencia de pago
EmitirFacturaProgramada ..|> ComandoTrabajo
EnviarNotificacion ..|> ComandoTrabajo
ReintentarEntrega ..|> ComandoTrabajo
EmitirFacturaProgramada ..> IFacturacion
EnviarNotificacion ..> IComunicaciones
ReintentarEntrega ..> IComunicaciones
PlanificadorTareas --> ColaPersistente
Trabajador --> ColaPersistente
Trabajador ..> ComandoTrabajo : ejecuta
@enduml
```

### Reglas al conectar los módulos

1. **Emisión y envío.** Guardar número, factura, PDF, auditoría de emisión y trabajo de envío en la misma transacción de base de datos. El trabajador contacta al proveedor después de confirmar esa transacción. Esta es la interpretación propuesta para la nota de arquitectura sobre emisión y envío. Si falla el correo, se conserva la factura y se gestiona CU-17 con la notificación y el PDF existentes.
2. **Reanudación de trabajos.** Imponer unicidad para la emisión recurrente por suscripción y periodo, incluida la cuota inicial. Usar una clave por notificación para cada intento lógico de envío. Si se desconoce el resultado de un intento, consultar su estado o reutilizar la clave del proveedor antes de repetirlo. Un reenvío tras fallo confirmado crea un intento nuevo. Usar el ID del evento y el destinatario para deduplicar las confirmaciones de pago.
3. **Conciliación y recordatorios.** Identificar movimientos por pasarela e ID externo. Confirmar el pago solo si el movimiento se asocia a la factura correcta y coincide en moneda e importe al céntimo. Registrar una discrepancia conservando la deuda si el importe difiere. El trabajador vuelve a comprobar cobro y suspensión justo antes del envío de cada recordatorio. La pausa de suscripción afecta a la emisión recurrente y conserva el seguimiento de deudas previas.
4. **Entrega de correo.** La aceptación del proveedor registra `ENVIADA` y cuenta para medir NFR1. La confirmación de entrega registra `ENTREGADA` y permite cerrar la incidencia. Un fallo confirmado registra `FALLIDA` y activa CU-17. La espera de confirmación por sí sola mantiene el estado `ENVIADA`.

## 3. Acceso y consulta de PDF

- **Roles por asociación.** Sustituir las tres flechas «hereda de» por `Usuario "0..*" --> "0..1" Rol`, `Rol "0..*" --> "0..1" Rol : rol padre` y una asociación de muchos a muchos entre `Rol` y `Permiso`. Los roles Lector, Administrador y Superadministrador pasan a ser registros de `Rol`. La jerarquía se expresa con el rol padre. El rol opcional permite representar una cuenta pendiente de asignación (CU-00).
- **Usuarios y cartera.** Sustituir `contraseña` y `activo` en `Usuario` por `contrasenaHash` y `estadoCuenta {PENDIENTE, ACTIVA, SUSPENDIDA, BAJA}`. `IAcceso` concentra autenticación, permisos y gestión de usuarios. Añadir `AsignacionCliente` para representar permisos de cartera y distinguirlos del lector responsable de avisos (`Cliente.lectorAsignadoId`). `GestionFacade` implementa `IGestion` y delega el alta, edición y baja lógica de clientes en el servicio de gestión. Mover `crearFacturaManual` a `IFacturacion` y `aprobarFactura` al servicio que resuelve `SolicitudAprobacion`. `IGestion.actualizarConfiguracion(actor, cambios)` exige autorización de Superadministrador y registra el cambio.
- **Proxy de consulta.** Añadir `IConsultaFactura` con `consultar(actor, idFactura): DetalleFactura` y `descargarPdf(actor, idFactura): Binary`. Registrar `ConsultaFacturaProtegida` como entrada de consulta para la web. El proxy llama a `IAcceso` para validar sesión, permiso y visibilidad del cliente de la factura. `ConsultaFactura` ejecuta la lectura y delega la descarga en `ServicioDocumentos.leerVerificado`. Los módulos internos conservan sus propios contratos autorizados.

```plantuml
@startuml
class Usuario
class Rol
class Permiso
class AsignacionCliente
class Cliente
interface IAcceso
class AccesoFacade
interface IConsultaFactura
class ConsultaFacturaProtegida
class ConsultaFactura
class ServicioDocumentos

Usuario "0..*" --> "0..1" Rol : rol asignado
Rol "0..*" --> "0..1" Rol : rol padre
Rol "0..*" -- "0..*" Permiso : concede
Usuario "1" -- "0..*" AsignacionCliente : usuario asignado
Cliente "1" -- "0..*" AsignacionCliente : cartera
Cliente "0..*" --> "0..1" Usuario : responsable
AccesoFacade ..|> IAcceso
ConsultaFacturaProtegida ..|> IConsultaFactura
ConsultaFactura ..|> IConsultaFactura
ConsultaFacturaProtegida --> IConsultaFactura : delega en ConsultaFactura
ConsultaFacturaProtegida ..> IAcceso : comprueba acceso
ConsultaFactura ..> ServicioDocumentos : lee PDF original
@enduml
```

## 4. Ampliaciones del diagrama por necesidad

| Patrón | Cambio en el UML si se incorpora |
| --- | --- |
| Builder para clientes | Añadir `ClienteBuilder.construir(): Cliente` y dependencias desde el alta manual y el importador CSV. Suscripción y contrato tienen su propio flujo CU-07. |
| Factory Method | Añadir `CreadorFactura` abstracta con `crearBorrador(datos): Factura` y creadores concretos únicamente para los flujos cuya creación realmente difiera. Cada creador puede usar `FacturaBuilder`. |
| Abstract Factory | Introducir `FabricaDocumentacionFiscal` con `crearValidador()` y `crearPlantillaPdf()`. Cada fábrica concreta crea ambos productos de un régimen fiscal confirmado. |
| Singleton | Añadir `ConfiguracionSistema` con acceso a valores persistidos. Si se justifica una caché única por proceso, modelar constructor privado, instancia estática y `getInstance()`, con invalidación tras cambios. |
| Prototype | Añadir `PlantillaBorrador.copiar(): PlantillaBorrador` para duplicar datos reutilizables. La copia alimenta `FacturaBuilder` y el servicio vuelve a validar los datos vigentes. |
| Composite | Añadir `EntradaExportacion.escribir(zip)`, `ArchivoExportacion` y `CarpetaExportacion`, con composición de cero o más entradas en cada carpeta. |
| Decorator | Añadir `CorreoConMetricas`, que implementa `ProveedorCorreo` y envuelve otra instancia de la misma interfaz. Mantener el historial e intentos en Comunicaciones. |
| Bridge | Añadir `Aviso` abstracta con `CanalEnvio` como dependencia. Dibujar especializaciones `AvisoFactura` y `AvisoImpago`, y adaptaciones de `CanalEnvio` para cada canal admitido. |
| Template Method | Añadir `GeneradorPdf` abstracta con `generar(datos): Documento` como secuencia fija y pasos protegidos de validación y renderizado. Especializar en `GeneradorPdfFactura` y `GeneradorPdfComprobante`. |
| Mediator | Extraer `CoordinadorEmision` tras `IFacturacion` si se repite el flujo. Aprobaciones, Facturación y Comunicaciones colaboran a través del coordinador para ese flujo. |
| Iterator | Añadir `ConsultaFacturasPeriodo.iterar(periodo): Iterator<Factura>` y usarlo desde el exportador ZIP. Definir orden estable para el recorrido por lotes. |

## 5. Orden de implementación y comprobaciones

| Orden | Cambio | Comprobación |
| --- | --- | --- |
| 1 | Alinear entidades, enums y multiplicidades con el E/R. Incorporar Builder y Strategy. | Distinguir cuota inicial prorrateada, mensual ordinaria, factura puntual y rectificativa vinculada. |
| 2 | Incorporar State, aprobación y servicio documental detrás de `IFacturacion`. Exponer la consulta protegida y vincularla a `IAcceso`. | Bloquear la emisión sin datos fiscales o aprobación y la edición de una factura emitida. Verificar acceso por cartera y la igualdad del hash de los PDF almacenado, enviado y descargado. |
| 3 | Conectar adaptadores y comandos a la cola. | Reiniciar durante una emisión y comprobar que se conserva una sola factura y un solo número. Simular aceptación del correo, fallo confirmado y reenvío sobre la misma factura. |
| 4 | Incorporar conciliación y suscriptores de `PagoConfirmado`. | Reprocesar un movimiento exacto sin duplicar la confirmación. Verificar que se detienen los avisos de esa factura y que una diferencia conserva la deuda. |


