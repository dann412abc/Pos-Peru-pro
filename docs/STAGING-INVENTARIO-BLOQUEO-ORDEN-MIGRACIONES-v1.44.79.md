# Preparación de Staging — inventario integrado v1.44.79

## Estado actual verificado al 4 de diciembre de 2026

El proyecto Supabase de Staging es `wcmlpsofikffcwijnuut` (Controla-Ventas-Staging). **No debe considerarse una base completamente vacía**, como indicaba una inspección inicial documentada antes de preparar el dashboard.

Se confirmó una base parcial con las tablas usadas por el dashboard (`comprobante`, `producto`, `producto_stock`, `producto_variante`, `producto_variante_stock` y `sucursal`), políticas RLS por empresa/sucursal y funciones auxiliares de identidad/permisos. También se verificó la RPC `public.pos_dashboard_gerencial_auth(integer)` como `SECURITY INVOKER`: ejecución concedida a `authenticated` y denegada a `anon`.

La migración `202612030001_dashboard_read_auth.sql` y la actualización `202612040001_dashboard_include_nota_venta.sql` fueron aplicadas únicamente a Staging. La segunda quedó verificada con los cuatro filtros que incluyen `NV` (Nota de venta). Esto **no** certifica que el esquema completo requerido por compras, ventas FEFO, caja, devoluciones y movimientos de lotes esté preparado.

La inspección inicial que reportaba cero tablas es histórica y no debe utilizarse como diagnóstico actual. Antes de aplicar las migraciones transaccionales se requiere una nueva comprobación de esquema, permisos, restricciones y dependencias.

Producción `tmbhvgwopbfbfnokwfve` queda fuera de este procedimiento y no debe modificarse.

## Dependencias históricas confirmadas en el repositorio

La migración TypeORM `backend/src/database/migrations/1700000000007-lotes-devoluciones-proveedor.ts` crea las tablas `inventario_lote` y `comprobante_lote_salida`, además de tablas de devolución a proveedor. La migración de compatibilidad Supabase `202611090002_inventory_lots_returns_compat.sql` altera esas tablas antes de sus declaraciones `CREATE TABLE IF NOT EXISTS`; por ello no puede ser el bootstrap inicial en una base vacía.

La misma migración 002 altera `public.cuenta_cobrar`. Su existencia debe verificarse en el esquema base antes de ejecutar el bloque FEFO. No ejecutar solo la migración TypeORM 0007 de manera aislada: debe revisarse y aplicarse la cadena histórica completa en el orden de TypeORM, si el plan de Staging determina que es necesario.

## Orden de preparación propuesto

1. Confirmar el estado actual del esquema Staging y obtener respaldo restaurable antes de cualquier DDL.
2. Comparar la cadena TypeORM completa con las tablas y columnas existentes; no aplicar una migración histórica si sus objetos ya existen sin verificar su procedencia y compatibilidad.
3. Confirmar tablas, restricciones y columnas que consumen las RPC preview, incluyendo `usuario.supabase_auth_user_id`, catálogo, sucursales, compras, caja, comprobantes, saldos de stock, `cuenta_cobrar`, `inventario_lote` y `comprobante_lote_salida`.
4. Aplicar las migraciones preview en su orden de dependencia documentado: compatibilidad de lotes 002 antes de ajustes 007; transferencias 008 y mermas 009 después de 002/007; conteo 010 después de 002/007; bloqueo de stock 011 después de 010.
5. Revisar aparte los wrappers de autorización/idempotencia con fecha `20261205`; no aplicarlos hasta verificar todos sus prerrequisitos, permisos y orden respecto de las RPC internas.
6. Ejecutar primero pruebas estáticas y luego pruebas transaccionales solo con fixtures exclusivos de Staging. Las pruebas que confirman transacciones requieren autorización separada y limpieza administrativa controlada.

## Migraciones recientes pendientes

Las siguientes migraciones existen en la rama Preview y el CI valida sus contratos estáticos; no hay constancia de que se hayan aplicado en Supabase Staging:

- `202612050001_sales_idempotency_branch_scope.sql`: valida autorización de sucursal antes de devolver una venta existente por idempotencia.
- `202612050002_inventory_transfer_admin_only.sql`: restringe la llamada a la RPC de transferencias al rol ADMIN.
- `202612050003_returns_replay_branch_scope.sql`: comprueba autorización de sucursal antes de devolver una devolución existente por idempotencia.

No inferir que el resto de migraciones de `migrations-preview` está aplicado por el hecho de que el dashboard funcione.

## Guardas y límites

La migración `202611090002_inventory_lots_returns_compat.sql` exige explícitamente objetos base como `inventario_lote`, `comprobante_lote_salida` y `cuenta_cobrar` antes de ejecutar ALTERs, y devuelve un error de prerrequisitos si el esquema no coincide.

Este documento no autoriza aplicar migraciones. No usar datos de producción, no ejecutar seeds ni crear usuarios/cajas/productos automáticamente. No abrir caja ni registrar operaciones de compra, venta, devolución o inventario. Antes de cualquier escritura se requiere autorización explícita y actual, respaldo y plan de restauración.
