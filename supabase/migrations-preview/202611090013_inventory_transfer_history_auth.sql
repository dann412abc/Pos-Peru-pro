-- PREVIEW ONLY — Historial autenticado de transferencias entre sucursales.
-- Depende de 202611090008_inventory_transfers_auth.sql.
-- No ejecutar en producción; requiere validar el esquema en Staging.
BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.transferencia_inventario') IS NULL
     OR to_regclass('public.movimiento_inventario') IS NULL
     OR to_regclass('public.producto') IS NULL
     OR to_regclass('public.producto_variante') IS NULL
     OR to_regclass('public.sucursal') IS NULL
     OR to_regclass('public.usuario') IS NULL THEN
    RAISE EXCEPTION 'INVENTORY_TRANSFER_HISTORY_PREREQUISITES_MISSING';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='movimiento_inventario' AND column_name='transferencia_id'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='movimiento_inventario' AND column_name='variante_id'
  ) THEN
    RAISE EXCEPTION 'INVENTORY_TRANSFER_HISTORY_COLUMNS_MISSING';
  END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.pos_inventario_transferencias_listar_auth()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_usuario_id integer := public.mi_usuario_id();
  v_empresa_id integer := public.mi_empresa_id();
  v_result jsonb;
BEGIN
  IF v_uid IS NULL OR v_usuario_id IS NULL OR v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'INVENTORY_AUTH_REQUIRED';
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', t.id,
      'sucursalOrigenId', t.sucursal_origen_id,
      'sucursalOrigen', so.nombre,
      'sucursalDestinoId', t.sucursal_destino_id,
      'sucursalDestino', sd.nombre,
      'usuarioId', t.usuario_id,
      'responsable', u.nombre,
      'motivo', t.motivo,
      'fecha', t.created_at,
      'lineas', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'productoId', linea.producto_id,
          'varianteId', linea.variante_id,
          'codigo', p.codigo,
          'nombre', p.nombre,
          'varianteNombre', pv.nombre,
          'cantidad', linea.cantidad
        ) ORDER BY p.nombre, pv.nombre NULLS FIRST)
        FROM (
          SELECT mi.producto_id, mi.variante_id, SUM(mi.cantidad)::numeric(12,3) AS cantidad
          FROM public.movimiento_inventario mi
          WHERE mi.empresa_id=t.empresa_id
            AND mi.transferencia_id=t.id
            AND mi.sucursal_id=t.sucursal_origen_id
            AND mi.tipo='SALIDA'
          GROUP BY mi.producto_id, mi.variante_id
        ) linea
        JOIN public.producto p ON p.id=linea.producto_id AND p.empresa_id=t.empresa_id
        LEFT JOIN public.producto_variante pv ON pv.id=linea.variante_id
          AND pv.producto_id=linea.producto_id AND pv.empresa_id=t.empresa_id
      ), '[]'::jsonb)
    ) ORDER BY t.created_at DESC, t.id DESC
  ), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT transferencia.*
    FROM public.transferencia_inventario transferencia
    JOIN public.sucursal origen ON origen.id=transferencia.sucursal_origen_id
      AND origen.empresa_id=v_empresa_id
    JOIN public.sucursal destino ON destino.id=transferencia.sucursal_destino_id
      AND destino.empresa_id=v_empresa_id
    WHERE transferencia.empresa_id=v_empresa_id
      AND public.mi_puede_ver_sucursal(transferencia.sucursal_origen_id)
      AND public.mi_puede_ver_sucursal(transferencia.sucursal_destino_id)
    ORDER BY transferencia.created_at DESC, transferencia.id DESC
    LIMIT 100
  ) t
  JOIN public.sucursal so ON so.id=t.sucursal_origen_id AND so.empresa_id=t.empresa_id
  JOIN public.sucursal sd ON sd.id=t.sucursal_destino_id AND sd.empresa_id=t.empresa_id
  JOIN public.usuario u ON u.id=t.usuario_id AND u.empresa_id=t.empresa_id;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.pos_inventario_transferencias_listar_auth() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pos_inventario_transferencias_listar_auth() TO authenticated;
COMMIT;