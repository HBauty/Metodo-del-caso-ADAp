# Patrones de diseño adicionales de TurbineH

**Grupo Arquímedes · Sprint 5**

Este documento amplía el [catálogo de patrones](Patrones_de_Diseño.md) con patrones que no se tratan en las sesiones 3.1, 3.2 y 3.3. Esas sesiones cubren Singleton, Factory Method, Abstract Factory, Builder, Prototype, Adapter, Bridge, Composite, Decorator, Facade, Proxy, Strategy, State, Observer, Command, Iterator, Mediator y Template Method. Ninguno de ellos se repite aquí.

Todas las propuestas se limitan al diagrama de clases. No añaden ni modifican casos de uso, requisitos, actores ni componentes de arquitectura. Cada patrón da una estructura de clases a algo que los [casos de uso formalizados](Formalizacion_casos_de_uso.md) y los [requisitos vigentes](Requisitos.md) ya exigen. También encaja con los contratos de [Cambios en el diagrama de clases](Cambios_Diagrama_de_Clases.md).

**Propuesto** indica que se plantea incorporarlo al diagrama de clases. **Formaliza** indica que el comportamiento ya está descrito en texto en los cambios del diagrama, pero no tiene clases que lo representen. **Condicional** identifica una ampliación sujeta a una necesidad futura.

## 1. Patrones de modelo de dominio

| Patrón                     | Origen                           | Estado    | Aplicación en TurbineH                                                                                                                                                                                                                                                                                                                                                                                                           | Casos de uso y requisitos                                                                                                                                                                                                                   |
| -------------------------- | -------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Value Object (Money)       | Fowler, *PoEAA*; Evans, *DDD*    | Propuesto | `Importe` reúne cantidad `Decimal` y `CodigoMoneda` en un objeto inmutable. Solo suma, resta o compara importes de la misma moneda y aplica un único criterio de redondeo. Sustituye los `Decimal` sueltos de `Factura`, `Suscripción`, `RevisionAnual` y `MovimientoPago`. `Periodo`, `NumeroFactura` e `IdentificadorFiscal` siguen el mismo criterio.                                                                         | CU-08, CU-09, CU-10 y CU-13. Garantiza importes exactos y deterministas, la comparación al céntimo y la detección de duplicados por NIF normalizado (NFR9, FR8, FR14 y FR17). Corrige el *code smell* Primitive Obsession de la sesión 4.1. |
| Specification              | Evans y Fowler, *Specifications* | Propuesto | `Especificacion<T>` expone `esSatisfechaPor(candidato)` y se combina con `y()`, `o()` y `no()`. `FacturaRecordable` decide si procede un recordatorio. `SuscripcionFacturable` decide si procede la emisión programada. `ImporteAnomalo` detecta desviaciones del histórico. Los filtros de búsqueda de clientes se expresan con especificaciones que el repositorio traduce a SQL.                                              | CU-03, CU-04, CU-05, CU-06 y CU-08. Reúne en un solo sitio las condiciones de pausa, baja, disputa, suspensión manual y cobro (FR5, FR6, FR10, FR14, FR19 y FR21).                                                                          |
| Special Case (Null Object) | Fowler, *PoEAA*; Woolf, *PLoP 3* | Propuesto | `SesionAnonima` sustituye la ausencia de sesión y `RolSinAsignar` sustituye la ausencia de rol. Ambos tienen la misma interfaz que el objeto real y devuelven un conjunto vacío de permisos. `IAcceso` deja de comprobar valores nulos y deniega por defecto.                                                                                                                                                                    | CU-00 y CU-01. El alta queda pendiente de asignación de rol sin acceso a funciones. Una cookie ausente, vencida o invalidada exige autenticación (FR1, FR3, FR4 y NFR10).                                                                   |
| Memento                    | GoF (no visto en clase)          | Propuesto | Al solicitar una aprobación, `Factura` o `Suscripción` crea una `InstantaneaCondiciones` opaca con importes, descuentos, vencimiento y precio. `SolicitudAprobacion` la conserva. Antes de emitir, el originador compara sus condiciones vigentes con la instantánea aprobada. Si difieren, la excepción se vuelve a evaluar.                                                                                                    | CU-10, CU-11, CU-12 y CU-14. Implementa la regla de los cambios del diagrama: si la edición cambia las condiciones aprobadas, se vuelve a evaluar la excepción (FR23).                                                                      |
| Chain of Responsibility    | GoF (no visto en clase)          | Propuesto | `ValidadorEmision` define una cadena de manejadores. `ValidarEstadoBorrador` consulta el estado de emisión. `ValidarDatosFiscales` bloquea si falta un dato crítico. `ValidarAprobacion` bloquea si hay una excepción sin aprobar. `DetectarAnomalia` añade un aviso sin bloquear. Cada eslabón registra su resultado en `ResultadoValidacion` y decide si pasa al siguiente. La vista previa y la emisión usan la misma cadena. | CU-10, CU-11, CU-12 y CU-14. Mantiene el bloqueo por datos fiscales, la retención en borrador y la alerta de importe anómalo (FR13, FR14 y FR23).                                                                                           |

## 2. Patrones de persistencia y consistencia

| Patrón | Origen | Estado | Aplicación en TurbineH | Casos de uso y requisitos |
| --- | --- | --- | --- | --- |
| Repository | Fowler, *PoEAA*; Evans, *DDD* | Formaliza | `RepositorioFacturas`, `RepositorioClientes`, `RepositorioSuscripciones` y `RepositorioMovimientos` ofrecen una interfaz tipo colección. Los servicios dependen de esas interfaces y no de `IPersistencia`. Los métodos `iterar(filtro, alcance)` del Iterator reciben una `Especificacion<T>` como filtro. | CU-06, CU-09 y CU-16. Separa el dominio del SQL y permite probar los servicios con repositorios en memoria (FR10, FR28, NFR6 y NFR11). |
| Unit of Work | Fowler, *PoEAA* | Propuesto | `UnidadDeTrabajo` registra objetos nuevos, modificados y entradas de auditoría, y los confirma con `confirmar()` en una sola transacción. La emisión confirma juntos número, factura, documento, auditoría y trabajo de envío. La conciliación confirma juntos movimiento, cobro y `PagoConfirmado`. Si falla algún paso, `revertir()` deshace todos los cambios. | CU-08 (3a), CU-09 y CU-12. Implementa la nota de arquitectura «Emisión y envío en una misma transacción» y evita facturas o números duplicados (NFR3 y NFR12). |
| Optimistic Offline Lock | Fowler, *PoEAA* | Propuesto | `Factura`, `Cliente`, `Suscripción` y `SolicitudAprobacion` añaden `version: Integer`. Cada edición envía la versión leída. El repositorio actualiza solo si la versión coincide y la incrementa. Si no coincide, lanza `ConflictoConcurrencia` y el segundo guardado se rechaza. | CU-06, CU-11 y CU-14 (3c). Evita perder cambios al editar la misma ficha o factura. Una solicitud solo se resuelve una vez aunque dos administradores la aprueben a la vez (NFR8). |
| Transactional Outbox e Idempotent Receiver | Richardson, *microservices.io* | Formaliza | `ColaPersistente` actúa como bandeja de salida. `UnidadDeTrabajo` inserta en ella los trabajos y eventos en la misma transacción que los datos. `Trabajador` y `PublicadorEventos` los leen después de confirmar (*polling publisher*). `RegistroMensajesProcesados` guarda el par mensaje-consumidor con clave única. Un mensaje repetido se descarta sin volver a ejecutarse. | CU-05, CU-08, CU-09 y CU-17. Formaliza las reglas 1 y 2 de los cambios del diagrama: cero emisiones o avisos duplicados incluso ante reintentos (NFR3 y NFR12). |
| Audit Log | Fowler, *Temporal Patterns* | Propuesto | `RegistroAuditoria` solo ofrece `registrar(entrada)` y `consultar(filtro)`, sin operaciones de edición ni borrado. `EntradaAuditoria` es inmutable y registra actor, acción, entidad, identificador, fecha y datos relevantes. Cada entrada guarda el hash de la anterior para detectar alteraciones. Las entradas se registran dentro de la `UnidadDeTrabajo` de la operación auditada. | CU-00, CU-01, CU-02, CU-11 y CU-14. Conserva el rastro tras desactivar una cuenta y el registro de intentos fallidos, ediciones y aprobaciones (FR4, FR8 y NFR13). |

## 3. Patrones de resiliencia e integración

| Patrón | Origen | Estado | Aplicación en TurbineH | Casos de uso y requisitos |
| --- | --- | --- | --- | --- |
| Retry con espera exponencial | Microsoft, *Azure Architecture Center* | Propuesto | `PoliticaReintento.siguienteIntento(numIntento, ahora): DateTime [0..1]` calcula la próxima ejecución con espera creciente, variación aleatoria y un máximo de intentos. `Trabajador` la aplica al reprogramar un trabajo fallido. `Incidencia.proximoReintento` se calcula con la misma política. `ClasificadorFallo` separa fallos transitorios de fallos definitivos. Solo los transitorios se reintentan. | CU-08, CU-09 y CU-17 (4a). Los errores individuales quedan aislados y se reintentan sin detener el lote del día 1 (NFR3). No sustituye el calendario de recordatorios de FR19, que es una regla de negocio. |
| Circuit Breaker | Nygard, *Release It!*; Fowler | Propuesto | `Cortacircuitos` protege las llamadas de `StripeAdapter` y `CorreoAdapter` con los estados `CERRADO`, `ABIERTO` y `SEMIABIERTO`. Tras varios fallos seguidos se abre y rechaza las llamadas durante un tiempo de espera. Después deja pasar una llamada de prueba. Con el circuito abierto, el trabajador aplaza los trabajos sin gastar intentos ni abrir incidencias. | CU-05, CU-08, CU-09 y CU-17. Evita tormentas de reintentos contra el proveedor durante el lote masivo (NFR3). Una incidencia solo se abre ante un fallo de entrega confirmado (FR20). |
| Pipes and Filters | Buschmann et al., *POSA 1*; Microsoft | Propuesto | `ImportacionClientes` encadena filtros independientes con la interfaz `FiltroImportacion.procesar(lote): LoteImportacion`: `LeerCSV`, `MapearColumnas`, `NormalizarDatos`, `ValidarPlantilla`, `DetectarDuplicadoNif` y `PersistirClientes`. La previsualización ejecuta la tubería sin el último filtro. Cada fila rechazada conserva el motivo. | FR28, FR8 y FR9. Mantiene la previsualización con mapeo de columnas, el filtrado de archivos corruptos y la alerta por NIF duplicado. Puede alimentar el `ClienteBuilder` condicional del catálogo. |

## 4. Patrones de consulta

| Patrón | Origen | Estado | Aplicación en TurbineH | Casos de uso y requisitos |
| --- | --- | --- | --- | --- |
| CQRS con modelo de lectura | Young; Fowler; Microsoft | Condicional | Si las consultas directas no cumplen NFR2 con el volumen de NFR6, `ProyeccionResumenFinanciero` mantiene totales de facturado, cobrado y pendiente por periodo. `ProyeccionCalendario` mantiene las próximas emisiones. Ambas se actualizan como observadores de `PagoConfirmado` y de un nuevo evento `FacturaEmitida`. Las pantallas de informes, calendario y bandeja leen de la proyección. Las operaciones de escritura siguen usando el modelo de dominio. | RU8, RU10, FR22, FR24 y FR26. Cumple los tiempos de pantalla con miles de clientes sin cambiar lo que se muestra (NFR2 y NFR6). |

## 5. Cambios en el diagrama de clases

### Dominio

- **`Importe` (Value Object).** Atributos `cantidad: Decimal` y `moneda: CodigoMoneda`. Operaciones `sumar(otro)`, `restar(otro)`, `multiplicar(factor, redondeo)` y `esIgual(otro)`. Todas devuelven un objeto nuevo. Si las monedas difieren, se lanza `MonedasIncompatibles`. `ImportesFactura` de la Strategy pasa a tener `subtotal`, `importeIVA` y `total` de tipo `Importe`. `NormalizadorImporte.normalizar()` de la Abstract Factory devuelve un `Importe`. `Periodo(desde, hasta)` calcula los días facturables del prorrateo. `IdentificadorFiscal` normaliza el NIF antes de comparar duplicados.
- **`Especificacion<T>` (Specification).** Interfaz con `esSatisfechaPor(candidato: T): Boolean`, `y(otra)`, `o(otra)` y `no()`. `EspecificacionY`, `EspecificacionO` y `EspecificacionNo` combinan reglas. Reglas hoja: `FacturaImpagada`, `SeguimientoActivo` (sin disputa ni suspensión manual vigentes), `SuscripcionActiva`, `ClienteNoDadoDeBaja`, `PeriodoNoEmitido` e `ImporteAnomalo`. `FacturaRecordable` combina `FacturaImpagada` y `SeguimientoActivo`. `SuscripcionFacturable` combina `SuscripcionActiva`, `ClienteNoDadoDeBaja` y `PeriodoNoEmitido`. El trabajador evalúa la especificación justo antes de ejecutar el trabajo.
- **`SesionAnonima` y `RolSinAsignar` (Special Case).** `GestorSesion.resolverSesion(tokenCookie)` devuelve siempre una `Sesion`, que es una `SesionAnonima` cuando no hay sesión válida. `RolSinAsignar` implementa `ComponentePermisos` y devuelve un conjunto vacío. La asociación `Usuario --> Rol` pasa a ser obligatoria. En la base de datos un rol nulo se carga como `RolSinAsignar`, así que el E/R no cambia.
- **`InstantaneaCondiciones` (Memento).** `Factura.crearInstantanea(): InstantaneaCondiciones` y `Factura.coincideCon(instantanea): Boolean`. `Suscripción` ofrece las mismas dos operaciones. La instantánea es inmutable y solo expone su fecha de creación. `SolicitudAprobacion` la guarda (`1 -- 1`). `ServicioFacturacion` llama a `coincideCon` antes de emitir.
- **`ValidadorEmision` (Chain of Responsibility).** Clase abstracta con `enlazar(siguiente): ValidadorEmision` y `validar(factura, resultado)`. `ResultadoValidacion` acumula `bloqueos` y `avisos`. `ServicioFacturacion.previsualizar` y `emitir` construyen la misma cadena. Solo `emitir` exige que no haya bloqueos.

```plantuml
@startuml
class Importe <<inmutable>> {
  - cantidad: Decimal
  - moneda: CodigoMoneda
  + sumar(otro: Importe): Importe
  + restar(otro: Importe): Importe
  + multiplicar(factor: Decimal, redondeo): Importe
  + esIgual(otro: Importe): Boolean
}
class Periodo <<inmutable>>
class IdentificadorFiscal <<inmutable>>
class ImportesFactura
class Factura {
  - version: Integer
  + crearInstantanea(): InstantaneaCondiciones
  + coincideCon(i: InstantaneaCondiciones): Boolean
}
class InstantaneaCondiciones <<inmutable>>
class SolicitudAprobacion {
  - version: Integer
}
interface "Especificacion<T>" as Especificacion {
  + esSatisfechaPor(candidato: T): Boolean
  + y(otra): Especificacion
  + o(otra): Especificacion
  + no(): Especificacion
}
class EspecificacionY
class EspecificacionO
class EspecificacionNo
class FacturaRecordable
class SuscripcionFacturable
class ImporteAnomalo
abstract class ValidadorEmision {
  + enlazar(siguiente: ValidadorEmision): ValidadorEmision
  + validar(f: Factura, r: ResultadoValidacion)
}
class ValidarEstadoBorrador
class ValidarDatosFiscales
class ValidarAprobacion
class DetectarAnomalia
class ResultadoValidacion
class ServicioFacturacion
interface ComponentePermisos
class Rol
class RolSinAsignar
class Sesion
class SesionAnonima
class GestorSesion

ImportesFactura --> "3" Importe
Factura --> ImportesFactura
Factura --> Periodo : periodo facturado
Factura ..> InstantaneaCondiciones : crea
SolicitudAprobacion "1" --> "1" InstantaneaCondiciones : condiciones aprobadas
EspecificacionY ..|> Especificacion
EspecificacionO ..|> Especificacion
EspecificacionNo ..|> Especificacion
FacturaRecordable ..|> Especificacion
SuscripcionFacturable ..|> Especificacion
ImporteAnomalo ..|> Especificacion
ValidadorEmision --> "0..1" ValidadorEmision : siguiente
ValidarEstadoBorrador --|> ValidadorEmision
ValidarDatosFiscales --|> ValidadorEmision
ValidarAprobacion --|> ValidadorEmision
DetectarAnomalia --|> ValidadorEmision
ValidadorEmision ..> ResultadoValidacion
DetectarAnomalia ..> ImporteAnomalo
ServicioFacturacion ..> ValidadorEmision : construye la cadena
RolSinAsignar ..|> ComponentePermisos
Rol ..|> ComponentePermisos
SesionAnonima --|> Sesion
GestorSesion ..> Sesion : resuelve siempre
@enduml
```

### Persistencia, auditoría e integración

- **Repositorios (Repository).** Interfaces `RepositorioFacturas`, `RepositorioClientes`, `RepositorioSuscripciones` y `RepositorioMovimientos` con `obtener(id)`, `agregar(entidad)` e `iterar(filtro: Especificacion<T>, alcance)`. `RepositorioMovimientos.obtenerPorExterno(pasarela, idExterno)` identifica cada movimiento sin duplicados. Las implementaciones SQL dependen de `IPersistencia`.
- **`UnidadDeTrabajo` (Unit of Work).** Operaciones `registrarNuevo(entidad)`, `registrarModificado(entidad)`, `encolar(mensaje)`, `confirmar()` y `revertir()`. `confirmar()` comprueba la versión de cada entidad modificada. `ServicioFacturacion`, `ServicioConciliacion`, `ServicioComunicaciones` y el servicio de gestión abren una unidad por operación.
- **`version` (Optimistic Offline Lock).** `Factura`, `Cliente`, `Suscripción` y `SolicitudAprobacion` añaden `version: Integer`. `IFacturacion.editarBorrador`, `IGestion` en la edición de clientes y la resolución de `SolicitudAprobacion` reciben la versión leída. `ConflictoConcurrencia` informa del conflicto a la interfaz web.
- **Bandeja de salida (Transactional Outbox e Idempotent Receiver).** `ColaPersistente` implementa `BandejaSalida.encolar(mensaje)`, que solo se invoca desde la `UnidadDeTrabajo`. `RegistroMensajesProcesados.marcarSiNuevo(idMensaje, consumidor): Boolean` devuelve `false` si el mensaje ya se procesó. `Trabajador` y los `ObservadorPago` lo consultan antes de ejecutar.
- **`RegistroAuditoria` (Audit Log).** Interfaz con `registrar(entrada: EntradaAuditoria)` y `consultar(filtro): Iterator<EntradaAuditoria>`. `EntradaAuditoria` es inmutable: `id`, `actor`, `accion`, `entidad`, `idEntidad`, `ocurridoEn`, `detalle`, `hashAnterior` y `hash`. La base de datos concede solo permiso de inserción a la aplicación.
- **`PoliticaReintento` y `Cortacircuitos` (Retry y Circuit Breaker).** `PoliticaReintento` tiene `esperaInicial`, `factor`, `esperaMaxima` y `maxIntentos`. `Cortacircuitos` tiene `estado {CERRADO, ABIERTO, SEMIABIERTO}`, `umbralFallos`, `tiempoEspera` y `ejecutar(operacion)`. Con el circuito abierto, `ejecutar` lanza `IntegracionNoDisponible` sin llamar al proveedor. Hay una instancia por integración externa.
- **`ImportacionClientes` (Pipes and Filters).** `ImportacionClientes.previsualizar(archivo, mapeo): LoteImportacion` y `confirmar(lote, actor)`. `LoteImportacion` contiene `filasValidas`, `filasRechazadas` con su motivo y `posiblesDuplicados`.

```plantuml
@startuml
interface "RepositorioFacturas" as RF {
  + obtener(id): Factura
  + agregar(f: Factura)
  + iterar(filtro: Especificacion<Factura>, alcance): Iterator<Factura>
}
interface RepositorioClientes
interface RepositorioSuscripciones
interface RepositorioMovimientos
interface IPersistencia
class UnidadDeTrabajo {
  + registrarNuevo(e)
  + registrarModificado(e)
  + encolar(m: Mensaje)
  + confirmar()
  + revertir()
}
interface BandejaSalida {
  + encolar(m: Mensaje)
}
class ColaPersistente
class RegistroMensajesProcesados {
  + marcarSiNuevo(idMensaje, consumidor): Boolean
}
class Trabajador
class PublicadorEventos
interface RegistroAuditoria {
  + registrar(e: EntradaAuditoria)
  + consultar(filtro): Iterator<EntradaAuditoria>
}
class EntradaAuditoria <<inmutable>>
class ConflictoConcurrencia <<excepción>>
class PoliticaReintento {
  + siguienteIntento(n: Integer, ahora): DateTime [0..1]
}
class ClasificadorFallo
class Cortacircuitos {
  - estado: EstadoCircuito
  + ejecutar(operacion)
}
class StripeAdapter
class CorreoAdapter
class ImportacionClientes
interface FiltroImportacion {
  + procesar(l: LoteImportacion): LoteImportacion
}
class LeerCSV
class MapearColumnas
class NormalizarDatos
class ValidarPlantilla
class DetectarDuplicadoNif
class PersistirClientes
class LoteImportacion

RF ..> IPersistencia
RepositorioClientes ..> IPersistencia
RepositorioSuscripciones ..> IPersistencia
RepositorioMovimientos ..> IPersistencia
UnidadDeTrabajo --> BandejaSalida
UnidadDeTrabajo --> RegistroAuditoria
UnidadDeTrabajo ..> ConflictoConcurrencia : lanza
ColaPersistente ..|> BandejaSalida
Trabajador --> ColaPersistente
PublicadorEventos --> ColaPersistente
Trabajador ..> RegistroMensajesProcesados
PublicadorEventos ..> RegistroMensajesProcesados
RegistroAuditoria ..> EntradaAuditoria
Trabajador --> PoliticaReintento
Trabajador ..> ClasificadorFallo
StripeAdapter --> Cortacircuitos
CorreoAdapter --> Cortacircuitos
ImportacionClientes --> "1..*" FiltroImportacion : tubería ordenada
LeerCSV ..|> FiltroImportacion
MapearColumnas ..|> FiltroImportacion
NormalizarDatos ..|> FiltroImportacion
ValidarPlantilla ..|> FiltroImportacion
DetectarDuplicadoNif ..|> FiltroImportacion
PersistirClientes ..|> FiltroImportacion
FiltroImportacion ..> LoteImportacion
PersistirClientes ..> RepositorioClientes
@enduml
```

## 6. Relación con los patrones del catálogo

| Patrón adicional | Se apoya en | Relación |
| --- | --- | --- |
| Value Object | Strategy, Abstract Factory | Las estrategias de cálculo y los normalizadores por moneda devuelven `Importe` en lugar de `Decimal`. |
| Specification | Iterator, Composite | El iterador paginado recibe una especificación como filtro. Las especificaciones compuestas se organizan como un Composite, pero expresan reglas de negocio, no estructura. |
| Special Case | Singleton, Composite | `GestorSesion` devuelve `SesionAnonima`. `RolSinAsignar` es otro componente de la jerarquía de permisos. |
| Memento | Builder, State | La instantánea se crea a partir del borrador construido. `EstadoBorrador` es el único estado que permite editar y, por tanto, invalidar la instantánea. |
| Chain of Responsibility | State, Facade | El primer eslabón consulta el estado de emisión. La cadena se ejecuta detrás de `IFacturacion`. |
| Unit of Work y Outbox | Command, Observer | Los comandos de la cola y los eventos `PagoConfirmado` se encolan dentro de la transacción y se ejecutan después. |
| Retry y Circuit Breaker | Adapter, Command | Los adaptadores ejecutan sus llamadas a través del cortacircuitos. El trabajador reprograma el comando según la política. |
| CQRS | Observer | Las proyecciones son nuevos observadores de los eventos de dominio. |

## 7. Orden de incorporación propuesto

| Orden | Patrones | Comprobación |
| --- | --- | --- |
| 1 | Value Object, Repository y Optimistic Offline Lock | Sumar líneas con varios decimales y comprobar desviación 0,00. Rechazar operaciones entre monedas distintas. Guardar dos ediciones simultáneas de la misma factura y comprobar que la segunda recibe `ConflictoConcurrencia`. |
| 2 | Unit of Work, Outbox, Idempotent Receiver y Audit Log | Interrumpir una emisión antes de confirmar y comprobar que no quedan número, PDF ni trabajo. Entregar dos veces el mismo mensaje y comprobar una sola ejecución. Intentar modificar una entrada de auditoría y comprobar el rechazo. |
| 3 | Specification, Chain of Responsibility, Memento y Special Case | Comprobar que una factura en disputa o suspendida no recibe recordatorios. Bloquear la emisión sin datos fiscales. Editar un borrador aprobado y comprobar que se vuelve a pedir aprobación. Acceder sin sesión y con rol sin asignar y comprobar la denegación. |
| 4 | Retry, Circuit Breaker y Pipes and Filters | Simular la caída del proveedor de correo durante el lote del día 1 y comprobar que no se abren incidencias ni se pierden trabajos. Importar un CSV con filas corruptas y un NIF duplicado y revisar los rechazos en la previsualización. |
| 5 | CQRS (si procede) | Medir el percentil 95 de informes y calendario con el volumen de NFR6 antes y después de la proyección. |

## 8. Fuentes consultadas

- Eric Evans y Martin Fowler, [*Specifications*](https://martinfowler.com/apsupp/spec.pdf).
- Martin Fowler, [*Currency As Value*](https://martinfowler.com/bliki/CurrencyAsValue.html) y [*Quantity*](https://www.martinfowler.com/eaaDev/Quantity.html).
- Martin Fowler, [catálogo de *Patterns of Enterprise Application Architecture*](https://martinfowler.com/eaaCatalog/): [Optimistic Offline Lock](https://www.martinfowler.com/eaaCatalog/optimisticOfflineLock.html), [Special Case](https://martinfowler.com/eaaCatalog/specialCase.html), Repository y Unit of Work.
- Martin Fowler, [*Audit Log*](https://www.martinfowler.com/eaaDev/AuditLog.html).
- Chris Richardson, [*Pattern: Transactional outbox*](https://microservices.io/patterns/data/transactional-outbox) y [*Pattern: Audit logging*](https://microservices.io/patterns/observability/audit-logging).
- Microsoft Azure Architecture Center: [Circuit Breaker](https://learn.microsoft.com/azure/architecture/patterns/circuit-breaker), [Retry](https://learn.microsoft.com/azure/architecture/patterns/retry), [Retry Storm](https://learn.microsoft.com/en-us/azure/architecture/antipatterns/retry-storm), [Pipes and Filters](https://learn.microsoft.com/azure/architecture/patterns/pipes-and-filters) y [CQRS](https://learn.microsoft.com/azure/architecture/patterns/cqrs).
- Refactoring.Guru: [Chain of Responsibility](https://refactoring.guru/design-patterns/chain-of-responsibility) y [Memento](https://refactoring.guru/design-patterns/memento).
- [Specification pattern](https://en.wikipedia.org/wiki/Specification_pattern) y [Null object pattern](https://en.wikipedia.org/wiki/Null_object_pattern) en Wikipedia.
