# Preview 1.44.79 — Cloudflare Pages + Supabase Staging

## Propósito y alcance actual

Esta rama ya no debe describirse como una beta puramente visual/desconectada. El código del Preview usa Supabase Auth y fija las rutas Edge al proyecto aislado **Controla-Ventas-Staging**.

- Rama: `work/returns-register-1.44.79`
- Versión: `1.44.79`
- Plataforma: Cloudflare Pages Functions; no requiere VPS.
- Proyecto Supabase de Preview: `wcmlpsofikffcwijnuut` (Controla-Ventas-Staging).
- El código del cliente fuerza Supabase Auth para esta rama de Cloudflare Pages Preview.
- Las funciones Edge del hostname Preview sustituyen cualquier configuración heredada por el URL y la clave pública de Staging. Nunca deben usar el proyecto de producción.

## Funcionalidad confirmada y límites

Confirmado en el estado de trabajo anterior:

1. Inicio de sesión, perfil POS y recuperación de contraseña mediante Supabase Auth en Staging.
2. Dashboard de lectura mediante `pos_dashboard_gerencial_auth`, con RLS y permiso `authenticated`; el rol `anon` no tiene ejecución.
3. Inclusión del tipo `NV` (Nota de venta) en los cuatro filtros de comprobantes del dashboard mediante el cambio de Staging del 4 de diciembre de 2026.
4. La bandera `VITE_SUPABASE_SALES_ENABLED` permanece desactivada. La ruta de ventas no queda habilitada por el solo hecho de que Auth funcione.

No asumir que los demás módulos están integrados de extremo a extremo. No registrar ventas, compras, cobros, devoluciones, anulaciones, movimientos de caja, ajustes de inventario, mermas, conteos ni transferencias. La caja debe permanecer cerrada en las pruebas de interfaz. Para habilitar cada operación se requiere autorización explícita, migraciones aplicadas a Staging con revisión previa y pruebas transaccionales aisladas.

## Comprobación del entorno

En la URL Preview de la rama, consulta:

- `GET /api/edge/health`: debe devolver `ok: true`, `previewStagingOnly: true`, `previewProjectReady: true` y `requiredPreviewProject: "Controla-Ventas-Staging"`.
- `GET /api/health`: informa del despliegue Cloudflare y la versión `1.44.79`. Su campo `supabaseConfigured` refleja variables de entorno de Pages; para comprobar el destino efectivo del Preview usa `/api/edge/health`, que aplica el pin de Staging desde el código.
- Tras iniciar sesión, abre el Dashboard. Es posible que los indicadores no tengan actividad comercial; no generar transacciones para hacerlos aparecer.

El éxito del CI no demuestra que Cloudflare haya publicado el último commit. Verifica en Cloudflare Pages el SHA asociado al último deployment antes de evaluar el sitio.

## Configuración y seguridad

- Mantener `VITE_SUPABASE_SALES_ENABLED=false`.
- No configurar `API_ORIGIN` ni `POS_API_ORIGIN` para ocultar avisos o reenviar tráfico a un VPS.
- No copiar secretos ni variables de producción al Preview.
- La clave incluida en el Edge es una clave pública de privilegio bajo; no es una `service_role` ni una clave secreta.
- No cambiar variables de Production ni promover esta rama a producción.
- El flujo de recuperación redirige al hostname estable de Preview configurado en el código. No sustituirlo sin actualizar y probar la ruta de recuperación.

## Migraciones y pruebas pendientes

Las migraciones `202612050001_sales_idempotency_branch_scope.sql`, `202612050002_inventory_transfer_admin_only.sql` y `202612050003_returns_replay_branch_scope.sql` son cambios de Preview sujetos a revisión y **no se consideran aplicadas a Staging**. El CI comprueba contratos estáticos; no ejecuta esas migraciones ni confirma transacciones en la base de datos.

Antes de habilitar el circuito completo, todavía hay que verificar en Staging y con autorización separada:

1. Compra → lote → venta FEFO.
2. Caja y conciliación de pagos/reembolsos.
3. Devolución parcial → restitución al lote original → inventario.
4. Reintentos idempotentes y acceso por sucursal con usuarios de roles distintos.
5. Rollback y ausencia de fixtures residuales.

La emisión electrónica, nota de crédito electrónica y conexión SUNAT/OSE también requieren completar su proveedor y validación.

## Regla operativa

Este Preview sirve para validar Auth, dashboard de lectura e interfaz bajo aislamiento de Staging. No es producción y no está autorizado para operaciones comerciales reales. Producción Supabase `tmbhvgwopbfbfnokwfve` y la rama `main` permanecen fuera de este procedimiento.
