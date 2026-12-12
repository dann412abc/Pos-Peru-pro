-- PREVIEW ONLY: corrige orden y límite del historial de movimientos de caja.
-- 202612120001 reemplaza la RPC porque ORDER BY fuera de jsonb_agg hacía referencia
-- a columnas no agrupadas (SQLSTATE 42803). No aplicar en producción sin validación.
BEGIN;

CREATE OR REPLACE FUNCTION public.pos_caja_movimientos_listar_auth(p_caja_id integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,public,auth
AS $fn$
DECLARE
  v_auth uuid := auth.uid();
  v_usuario integer;
  v_empresa integer;
  v_result jsonb;
BEGIN
  IF v_auth IS NULL THEN
    RAISE EXCEPTION 'Sesión no autenticada' USING ERRCODE='28000';
  END IF;

  SELECT u.id,u.empresa_id INTO v_usuario,v_empresa
  FROM public.usuario u
  WHERE u.supabase_auth_user_id=v_auth AND u.activo=true;
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'Usuario POS no vinculado o inactivo' USING ERRCODE='42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.caja c
    JOIN public.sucursal s ON s.id=c.sucursal_id AND s.empresa_id=v_empresa
    JOIN public.usuario_sucursal us ON us.sucursal_id=c.sucursal_id AND us.usuario_id=v_usuario
    WHERE c.id=p_caja_id AND c.usuario_id=v_usuario
  ) THEN
    RAISE EXCEPTION 'Caja no encontrada o no autorizada' USING ERRCODE='42501';
  END IF;

  SELECT COALESCE(
    jsonb_agg(limited.item ORDER BY limited.fecha DESC,limited.orden DESC),
    '[]'::jsonb
  )
  INTO v_result
  FROM (
    SELECT movement.item,movement.fecha,movement.orden
    FROM (
      SELECT
        jsonb_build_object(
          'id',cm.id,'tipo',cm.tipo,'metodoPago',cm.metodo_pago,
          'monto',cm.monto,'motivo',cm.motivo,'createdAt',cm.created_at
        ) AS item,
        cm.created_at AS fecha,
        cm.id AS orden
      FROM public.caja_movimiento cm
      WHERE cm.caja_id=p_caja_id
        AND cm.usuario_id=v_usuario
        AND cm.devolucion_venta_id IS NULL

      UNION ALL

      SELECT
        jsonb_build_object(
          'id',-dp.id,'tipo','SALIDA','metodoPago',dp.metodo_pago,
          'monto',dp.monto,'motivo','Reembolso devolución #'||d.id,
          'createdAt',dp.created_at
        ) AS item,
        dp.created_at AS fecha,
        -dp.id AS orden
      FROM public.devolucion_venta_pago dp
      JOIN public.devolucion_venta d
        ON d.id=dp.devolucion_id AND d.empresa_id=dp.empresa_id
      WHERE d.caja_id=p_caja_id
        AND d.usuario_id=v_usuario
        AND d.estado='REGISTRADA'
    ) movement
    ORDER BY movement.fecha DESC,movement.orden DESC
    LIMIT 100
  ) limited;

  RETURN v_result;
END;
$fn$;

REVOKE ALL ON FUNCTION public.pos_caja_movimientos_listar_auth(integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pos_caja_movimientos_listar_auth(integer) TO authenticated;

COMMIT;
