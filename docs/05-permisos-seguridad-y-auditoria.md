# 05 · Permisos, seguridad y auditoría

## 1. Roles y módulos

| Módulo | Cajero | QF | DT | Administrador | Dueño |
|---|:-:|:-:|:-:|:-:|:-:|
| Inicio, punto de venta, comprobantes, encargos, clientes, caja | ✓ | ✓ | ✓ | ✓ | ✓ |
| Inventario y lotes (ver) | | ✓ | ✓ | ✓ | ✓ |
| Controlados (libro) | | ✓ | ✓ | | ✓ (enmascarado) |
| Bitácora de temperatura | | ✓ | ✓ | ✓ | ✓ |
| Proveedores, compras, cuentas por pagar, Observatorio, genéricos | | | ✓ | ✓ | ✓ |
| CRM y campañas | | | ✓ | ✓ | ✓ |
| Expediente de inspección | | | ✓ | | ✓ |
| Panel del dueño, reportes | | | | ✓ | ✓ |
| Usuarios y permisos | | | ✓ | | ✓ |
| Configuración | | | ✓ | ✓ | ✓ |
| Mi suscripción | | | ✓ | | ✓ |

Además, el **plan** de la cuenta cierra módulos (ver `consola.plan.modulos`). Un módulo fuera del plan no aparece ni responde en la API.

## 2. Permisos finos

| Permiso | Cajero | QF | DT | Administrador | Dueño | Soporte |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| `costos` (costos, márgenes, valorizados, crédito de clientes) | | | ✓ | ✓ | ✓ | según rol de origen |
| `dispensar` (antibióticos y controlados) | | ✓ | ✓ | | | **nunca** |
| `paciente` (recetas, tratamientos, dispensaciones sin máscara) | | ✓ | ✓ | | | **nunca** |
| `editar_inventario` (ingreso, canje, traslado, precios) | | | ✓ | ✓ | ✓ | **nunca** |
| `contar` (conteo cíclico, RN-INV-08) | | | ✓ | ✓ | | **nunca** |
| `ver_inventario` (lotes y vencimientos) | | ✓ | ✓ | ✓ | ✓ | |
| `controlados` (libro y balance; el dueño, enmascarado) | | ✓ | ✓ | | ✓ | |
| `temperatura` (ver y registrar) | | ✓ | ✓ | ✓ | ✓ | |
| `cumplimiento` (genéricos y Observatorio) | | | ✓ | ✓ | ✓ | |
| `expediente` (expediente de inspección) | | | ✓ | | ✓ | |
| `configurar` (ambientes y ajustes de la sede) | | | ✓ | ✓ | ✓ | **nunca** |
| `anular` (nota de crédito) | ✓ con detalle | ✓ | ✓ | ✓ | ✓ | |
| `lectura_consolidada` (varias sedes) | | | | | ✓ | |
| `crm` (a quién escribirle; quién sigue un tratamiento, solo con `paciente`) | | | ✓ | ✓ | ✓ | |
| `panel` (panel del dueño, reportes y diferencias de caja por persona) | | | | ✓ | ✓ | |

**Cómo se aplica:**
- Un guard por endpoint exige el permiso (`@Exige('costos')`); sin él, 403 con el código del permiso (`PERMISO_COSTOS`). La tabla de arriba vive en `apps/api/src/plataforma/permisos.ts`.
- Los serializadores de respuesta reciben el rol y **omiten** los campos de costo si no hay `costos`, y **enmascaran** los de paciente si no hay `paciente`. Pruebas CA-12 y CA-13 verifican el JSON, no la pantalla.
- El filtro es automático en toda respuesta JSON y decide por el **nombre del campo** (`apps/api/src/plataforma/serializar.ts`). Por eso los nombres importan: los costos llevan `costo`, `margen`, `valorizado`, `utilidad`, `ganancia`, `rentabilidad` o `credito`; los datos de paciente, `paciente`, `diagnostico`, `adquiriente` o `tratamiento`; y una ficha de cliente siempre incluye `numero_documento`, que es lo que hace enmascarar también `nombre` y `telefono`.
- El nombre del cliente impreso en un comprobante (`cliente_nombre`) no se enmascara: no es una ficha y el cajero entrega la boleta.
- La sesión de soporte calcula los permisos como `rol_origen ∧ ¬{dispensar, paciente, editar_inventario}`.

## 3. Datos personales y de salud (Ley 29733)

- Frente a cada botica, BoticaPro es **encargado de tratamiento**; la botica es titular del banco de datos.
- Datos de salud: recetas, dispensaciones, tratamientos. Solo QF y DT; cada lectura escribe `bitacora(accion='ver_paciente')`.
- Consentimiento para mensajes promocionales como hecho registrado (tabla `consentimiento`).
- Mensajes de WhatsApp sin nombre de medicamento ni condición.
- Exportación de datos de la cuenta a pedido del titular (desde «Mi suscripción»).
- Un gremio o socio comercial que refiere boticas **no** accede a sus datos.

## 4. Autenticación y sesiones

- Usuario personal por persona; nunca compartido. Desactivación el mismo día que la persona se va.
- Contraseñas con argon2id; bloqueo progresivo por intentos fallidos: desde el quinto fallo seguido, 1, 2, 4… minutos, hasta 60. Los fallos se olvidan a las 24 horas.
- Se entra con correo y clave. Si la misma persona trabaja en dos empresas con el mismo correo y clave, elige con cuál entrar (RUC).
- La sesión dura 12 horas y se comprueba en cada petición: desactivar a alguien o quitarle una sede tiene efecto inmediato.
- La app y la API se sirven desde el mismo origen: la API rechaza cambios que lleguen desde otro (CSRF).
- La consola del proveedor vive en otro dominio, con sus propios operadores, segundo factor opcional (`SEGUNDO_FACTOR=si`, doc 12) y su propio rol de base de datos. Ningún token cruza.

## 5. Acceso de soporte

1. El operador elige la cuenta, el motivo, escribe el detalle y marca que la botica autorizó (con registro de la solicitud).
2. Se crea `consola.acceso_soporte` y un asiento en `app.bitacora` de la botica (`acceso_soporte_inicio`).
3. La API de la botica emite una sesión de soporte con duración limitada, banda visible «Sesión de soporte en …» y permisos reducidos (§2).
4. Al salir o vencer: `fin` y asiento `acceso_soporte_fin`.

## 6. Pagos de la suscripción

La pasarela tokeniza la tarjeta en el navegador. El servidor guarda token, marca, últimos 4 y vencimiento. Nunca el número.

## 7. Bitácora: qué se registra

Acceso a datos de paciente · nota de crédito · ajuste de inventario · canje y baja · cambio de precio · alta, cambio de rol y desactivación de usuarios · cierre de turno con diferencia · acceso de soporte (inicio y fin) · cambio de plan · exportación de datos.

**Cómo se escribe:** con el servicio `Bitacora` (`apps/api/src/plataforma/bitacora.ts`), dentro de la transacción de la petición. Si el asiento no se guarda, la operación falla y los datos no salen. Empresa, sede y usuario se toman de la sesión. El rol de la API no puede editar ni borrar asientos.
