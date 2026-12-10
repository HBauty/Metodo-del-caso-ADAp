# Patrones de diseño de TurbineH

**Grupo Arquímedes · Sprint 5**

El documento cubre los 18 patrones de las sesiones 3.1, 3.2 y 3.3. El estado **Modelado** indica que la arquitectura ya recoge la idea y falta concretarla en clases. **Propuesto** indica que se incorpora al diseño de esta entrega. **Condicional** identifica una ampliación con un caso de uso concreto. La aplicación Java del repositorio es un esqueleto Maven.

## 1. Patrones creacionales

| Patrón | Estado | Aplicación en TurbineH |
| --- | --- | --- |
| Builder | Propuesto | `FacturaBuilder` reúne los datos de un borrador manual, recurrente o rectificativo y comprueba su coherencia al construirlo. `ClienteBuilder` puede reutilizar la construcción si el alta manual y la importación CSV comparten el mismo proceso. CU-06, CU-08, CU-10, CU-12 y FR28. |
| Factory Method | Condicional | Si los tipos de factura llegan a necesitar procesos de creación propios, un `CreadorFactura` puede delegar la construcción a subclases por tipo. La propuesta base usa una sola entidad `Factura` y Strategy para calcular importes. CU-08, CU-10 y CU-12. |
| Abstract Factory | Condicional | Si se definen regímenes fiscales con familias de productos compatibles, una `FabricaDocumentacionFiscal` puede entregar un validador fiscal y una plantilla PDF de la misma familia. CU-12 y FR13. |
| Singleton | Condicional | Una instancia de configuración por proceso puede tener sentido como caché compartida si aparece un problema de rendimiento medido. La configuración persistida sigue siendo la fuente de verdad para el backend y el trabajador. CU-05 y FR19. |
| Prototype | Condicional | Si se añade la duplicación de borradores, copiar una plantilla inmutable de conceptos y condiciones permite recalcular con datos vigentes. La copia recibe identidad nueva y empieza sin número fiscal, PDF, cobros ni estado de envío. CU-10, CU-11 y CU-12. |

## 2. Patrones estructurales

| Patrón | Estado | Aplicación en TurbineH |
| --- | --- | --- |
| Adapter | Modelado | `StripeAdapter` y `CorreoAdapter` concretan las integraciones `PasarelaPagos` y `ProveedorCorreo`. Traducen respuestas externas a movimientos y resultados de envío del sistema. CU-05, CU-09 y CU-17. |
| Facade | Modelado | Las API internas `IAcceso`, `IGestion`, `IFacturacion`, `IComunicaciones` e `IConsultaDeudas` delimitan la entrada de cada módulo. La web y el trabajador delegan en estas interfaces. CU-01, CU-04, CU-08 y CU-12. |
| Proxy | Propuesto | `ConsultaFacturaProtegida` verifica sesión, permiso y acceso al cliente antes de delegar la consulta o descarga a `ConsultaFactura`. Ambas implementan la misma interfaz. CU-16 y FR2. |
| Composite | Condicional | Si la exportación ZIP necesita construir un árbol en memoria, `CarpetaExportacion` agrupa entradas `ArchivoExportacion` con el mismo contrato. FR28. |
| Decorator | Condicional | Si se necesita instrumentar el envío en varios entornos, `CorreoConMetricas` envuelve la interfaz `ProveedorCorreo` y mide latencia y aceptación. NFR1. |
| Bridge | Condicional | Si se habilita un segundo canal y los tipos de aviso evolucionan de forma independiente, los avisos de factura o impago pueden delegar en una interfaz `CanalEnvio` con implementaciones por canal. CU-05 y FR27. |

## 3. Patrones de comportamiento

| Patrón | Estado | Aplicación en TurbineH |
| --- | --- | --- |
| Strategy | Propuesto | `EstrategiaCalculoFactura` separa cuota recurrente, prorrateo inicial, importe puntual y cálculo rectificativo. La facturación selecciona la estrategia al preparar o editar el borrador. CU-08, CU-10, CU-11 y CU-12. |
| State | Propuesto | `Factura` delega las reglas de edición y emisión en su estado de emisión. El cobro, la pausa de recordatorios y la entrega del correo tienen su propio ciclo. CU-05, CU-09, CU-11, CU-12 y CU-14. |
| Observer | Propuesto | Al conciliar un pago exacto se publica `PagoConfirmado`. Comunicaciones detiene los avisos de esa factura y registra la confirmación al cliente y al responsable. CU-09, FR17 a FR19. |
| Command | Modelado | La cola persistente ya prevé ejecución diferida. Los comandos `EmitirFacturaProgramada`, `EnviarNotificacion` y `ReintentarEntrega` concretan qué ejecuta el trabajador y con qué datos. CU-05, CU-08, CU-17 y NFR3. |
| Template Method | Condicional | Si la generación del PDF de factura y del comprobante repite varios pasos, una clase base puede fijar la secuencia de validación, generación, cálculo de hash y guardado. CU-12 y CU-15. |
| Mediator | Condicional | Si la coordinación entre aprobación, facturación y comunicaciones empieza a repetirse, `CoordinadorEmision` puede centralizar esa interacción detrás de `IFacturacion`. CU-12 y CU-14. |
| Iterator | Condicional | Una consulta paginada o un iterador permite recorrer las facturas de un periodo al generar el ZIP procesando un lote cada vez. FR28 y NFR6. |
