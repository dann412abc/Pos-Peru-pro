-- Dashboard gerencial: lectura agregada y limitada a la identidad Supabase actual.
-- SECURITY INVOKER conserva las políticas RLS de las tablas consultadas.
CREATE OR REPLACE FUNCTION public.pos_dashboard_gerencial_auth(p_sucursal_id integer DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_empresa_id integer;
  v_hoy date;
  v_inicio_mes date;
  v_inicio_mes_anterior date;
  v_inicio_seis_meses date;
  v_sucursales integer[];
  v_ventas_hoy numeric := 0;
  v_operaciones_hoy integer := 0;
  v_ventas_mes numeric := 0;
  v_operaciones_mes integer := 0;
  v_ventas_mes_anterior numeric := 0;
  v_variacion numeric;
  v_productos integer := 0;
  v_existencias numeric := 0;
  v_alertas integer := 0;
  v_stock_bajo jsonb := '[]'::jsonb;
  v_sucursal_data jsonb := '[]'::jsonb;
  v_ventas_diarias jsonb := '[]'::jsonb;
  v_ventas_mensuales jsonb := '[]'::jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sesión no autenticada' USING ERRCODE = '28000';
  END IF;
  IF public.mi_rol()::text <> 'ADMIN' THEN
    RAISE EXCEPTION 'Dashboard disponible solo para ADMIN' USING ERRCODE = '42501';
  END IF;

  v_empresa_id := public.mi_empresa_id();
  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'La identidad no tiene empresa POS activa' USING ERRCODE = '42501';
  END IF;

  v_hoy := (now() AT TIME ZONE 'America/Lima')::date;
  v_inicio_mes := date_trunc('month', v_hoy::timestamp)::date;
  v_inicio_mes_anterior := (date_trunc('month', v_hoy::timestamp) - interval '1 month')::date;
  v_inicio_seis_meses := (date_trunc('month', v_hoy::timestamp) - interval '5 months')::date;

  IF p_sucursal_id IS NOT NULL
     AND public.mi_puede_ver_sucursal(p_sucursal_id) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'No tienes acceso a esta sucursal' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(array_agg(s.id ORDER BY s.id), ARRAY[]::integer[])
    INTO v_sucursales
  FROM public.sucursal s
  WHERE s.empresa_id = v_empresa_id
    AND public.mi_puede_ver_sucursal(s.id)
    AND (p_sucursal_id IS NULL OR s.id = p_sucursal_id);

  IF cardinality(v_sucursales) = 0 THEN
    RAISE EXCEPTION 'No hay sucursales autorizadas para este dashboard' USING ERRCODE = '42501';
  END IF;

  SELECT
    COALESCE(SUM(CASE WHEN c.tipo = '07' THEN -c.total ELSE c.total END)
      FILTER (WHERE c.fecha_emision >= (v_hoy::timestamp AT TIME ZONE 'America/Lima')
        AND c.fecha_emision < ((v_hoy + 1)::timestamp AT TIME ZONE 'America/Lima')), 0),
    COUNT(*) FILTER (WHERE c.fecha_emision >= (v_hoy::timestamp AT TIME ZONE 'America/Lima')
        AND c.fecha_emision < ((v_hoy + 1)::timestamp AT TIME ZONE 'America/Lima'))::integer,
    COALESCE(SUM(CASE WHEN c.tipo = '07' THEN -c.total ELSE c.total END)
      FILTER (WHERE c.fecha_emision >= (v_inicio_mes::timestamp AT TIME ZONE 'America/Lima')
        AND c.fecha_emision < ((v_inicio_mes + interval '1 month')::timestamp AT TIME ZONE 'America/Lima')), 0),
    COUNT(*) FILTER (WHERE c.fecha_emision >= (v_inicio_mes::timestamp AT TIME ZONE 'America/Lima')
        AND c.fecha_emision < ((v_inicio_mes + interval '1 month')::timestamp AT TIME ZONE 'America/Lima'))::integer,
    COALESCE(SUM(CASE WHEN c.tipo = '07' THEN -c.total ELSE c.total END)
      FILTER (WHERE c.fecha_emision >= (v_inicio_mes_anterior::timestamp AT TIME ZONE 'America/Lima')
        AND c.fecha_emision < (v_inicio_mes::timestamp AT TIME ZONE 'America/Lima')), 0)
  INTO v_ventas_hoy, v_operaciones_hoy, v_ventas_mes, v_operaciones_mes, v_ventas_mes_anterior
  FROM public.comprobante c
  WHERE c.empresa_id = v_empresa_id
    AND c.sucursal_id = ANY(v_sucursales)
    AND c.estado <> 'ANULADA'
    AND c.tipo IN ('01','03','07','08','NV')
    AND c.fecha_emision >= (v_inicio_mes_anterior::timestamp AT TIME ZONE 'America/Lima')
    AND c.fecha_emision < ((v_hoy + 1)::timestamp AT TIME ZONE 'America/Lima');

  v_variacion := CASE WHEN v_ventas_mes_anterior = 0 THEN NULL
    ELSE round(((v_ventas_mes - v_ventas_mes_anterior) / abs(v_ventas_mes_anterior)) * 100, 2) END;

  SELECT count(*)::integer INTO v_productos
  FROM public.producto p
  WHERE p.empresa_id = v_empresa_id AND p.activo = TRUE;

  SELECT COALESCE(SUM(stock), 0) INTO v_existencias
  FROM (
    SELECT ps.stock
    FROM public.producto_stock ps
    JOIN public.producto p ON p.id = ps.producto_id AND p.empresa_id = ps.empresa_id
    WHERE ps.empresa_id = v_empresa_id AND ps.sucursal_id = ANY(v_sucursales)
      AND p.activo = TRUE AND p.tiene_variantes IS DISTINCT FROM TRUE
    UNION ALL
    SELECT pvs.stock
    FROM public.producto_variante_stock pvs
    JOIN public.producto_variante pv
      ON pv.id = pvs.variante_id AND pv.producto_id = pvs.producto_id AND pv.empresa_id = pvs.empresa_id
    JOIN public.producto p ON p.id = pv.producto_id AND p.empresa_id = pvs.empresa_id
    WHERE pvs.empresa_id = v_empresa_id AND pvs.sucursal_id = ANY(v_sucursales)
      AND p.activo = TRUE AND pv.activo = TRUE
  ) existencias;

  WITH alertas AS (
    SELECT 'PRODUCTO'::text AS tipo, p.id::bigint AS producto_id, NULL::bigint AS variante_id,
      p.codigo::text AS codigo, p.nombre::text AS nombre, ps.sucursal_id,
      s.nombre::text AS sucursal_nombre, ps.stock::numeric AS stock, ps.stock_minimo::numeric AS stock_minimo
    FROM public.producto_stock ps
    JOIN public.producto p ON p.id = ps.producto_id AND p.empresa_id = ps.empresa_id
    JOIN public.sucursal s ON s.id = ps.sucursal_id AND s.empresa_id = ps.empresa_id
    WHERE ps.empresa_id = v_empresa_id AND ps.sucursal_id = ANY(v_sucursales)
      AND p.activo = TRUE AND p.tiene_variantes IS DISTINCT FROM TRUE
      AND ps.stock <= ps.stock_minimo
    UNION ALL
    SELECT 'VARIANTE'::text, p.id::bigint, pv.id::bigint, pv.codigo::text,
      (p.nombre || ' · ' || pv.nombre)::text, pvs.sucursal_id, s.nombre::text,
      pvs.stock::numeric, pv.stock_minimo::numeric
    FROM public.producto_variante_stock pvs
    JOIN public.producto_variante pv
      ON pv.id = pvs.variante_id AND pv.producto_id = pvs.producto_id AND pv.empresa_id = pvs.empresa_id
    JOIN public.producto p ON p.id = pv.producto_id AND p.empresa_id = pvs.empresa_id
    JOIN public.sucursal s ON s.id = pvs.sucursal_id AND s.empresa_id = pvs.empresa_id
    WHERE pvs.empresa_id = v_empresa_id AND pvs.sucursal_id = ANY(v_sucursales)
      AND p.activo = TRUE AND pv.activo = TRUE AND pvs.stock <= pv.stock_minimo
  )
  SELECT count(*)::integer,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'tipo', a.tipo, 'productoId', a.producto_id, 'varianteId', a.variante_id,
      'codigo', a.codigo, 'nombre', a.nombre, 'sucursalId', a.sucursal_id,
      'sucursalNombre', a.sucursal_nombre, 'stock', a.stock, 'stockMinimo', a.stock_minimo
    ) ORDER BY (a.stock - a.stock_minimo), a.nombre)
    FROM (SELECT * FROM alertas ORDER BY (stock - stock_minimo), nombre LIMIT 12) a), '[]'::jsonb)
  INTO v_alertas, v_stock_bajo
  FROM alertas;

  WITH permitidas AS (
    SELECT s.id, s.nombre FROM public.sucursal s
    WHERE s.empresa_id = v_empresa_id AND s.id = ANY(v_sucursales)
  ),
  ventas AS (
    SELECT c.sucursal_id,
      COALESCE(SUM(CASE WHEN c.tipo = '07' THEN -c.total ELSE c.total END),0) AS ventas_mes,
      count(*)::integer AS operaciones_mes
    FROM public.comprobante c
    WHERE c.empresa_id = v_empresa_id AND c.sucursal_id = ANY(v_sucursales)
      AND c.estado <> 'ANULADA' AND c.tipo IN ('01','03','07','08','NV')
      AND c.fecha_emision >= (v_inicio_mes::timestamp AT TIME ZONE 'America/Lima')
      AND c.fecha_emision < ((v_inicio_mes + interval '1 month')::timestamp AT TIME ZONE 'America/Lima')
    GROUP BY c.sucursal_id
  ),
  existencias AS (
    SELECT sucursal_id, SUM(stock) AS total FROM (
      SELECT ps.sucursal_id, ps.stock
      FROM public.producto_stock ps JOIN public.producto p ON p.id = ps.producto_id AND p.empresa_id = ps.empresa_id
      WHERE ps.empresa_id = v_empresa_id AND ps.sucursal_id = ANY(v_sucursales)
        AND p.activo = TRUE AND p.tiene_variantes IS DISTINCT FROM TRUE
      UNION ALL
      SELECT pvs.sucursal_id, pvs.stock
      FROM public.producto_variante_stock pvs
      JOIN public.producto_variante pv ON pv.id = pvs.variante_id AND pv.producto_id = pvs.producto_id AND pv.empresa_id = pvs.empresa_id
      JOIN public.producto p ON p.id = pv.producto_id AND p.empresa_id = pvs.empresa_id
      WHERE pvs.empresa_id = v_empresa_id AND pvs.sucursal_id = ANY(v_sucursales)
        AND p.activo = TRUE AND pv.activo = TRUE
    ) stock_sucursal GROUP BY sucursal_id
  ),
  alertas AS (
    SELECT ps.sucursal_id
    FROM public.producto_stock ps JOIN public.producto p ON p.id = ps.producto_id AND p.empresa_id = ps.empresa_id
    WHERE ps.empresa_id = v_empresa_id AND ps.sucursal_id = ANY(v_sucursales)
      AND p.activo = TRUE AND p.tiene_variantes IS DISTINCT FROM TRUE AND ps.stock <= ps.stock_minimo
    UNION ALL
    SELECT pvs.sucursal_id
    FROM public.producto_variante_stock pvs
    JOIN public.producto_variante pv ON pv.id = pvs.variante_id AND pv.producto_id = pvs.producto_id AND pv.empresa_id = pvs.empresa_id
    JOIN public.producto p ON p.id = pv.producto_id AND p.empresa_id = pvs.empresa_id
    WHERE pvs.empresa_id = v_empresa_id AND pvs.sucursal_id = ANY(v_sucursales)
      AND p.activo = TRUE AND pv.activo = TRUE AND pvs.stock <= pv.stock_minimo
  ),
  alertas_sucursal AS (SELECT sucursal_id,count(*)::integer AS total FROM alertas GROUP BY sucursal_id)
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', p.id, 'nombre', p.nombre,
    'ventasMes', COALESCE(v.ventas_mes,0),
    'operacionesMes', COALESCE(v.operaciones_mes,0),
    'existencias', COALESCE(e.total,0),
    'alertas', COALESCE(a.total,0)
  ) ORDER BY p.nombre), '[]'::jsonb)
  INTO v_sucursal_data
  FROM permitidas p
  LEFT JOIN ventas v ON v.sucursal_id = p.id
  LEFT JOIN existencias e ON e.sucursal_id = p.id
  LEFT JOIN alertas_sucursal a ON a.sucursal_id = p.id;

  WITH dias AS (
    SELECT generate_series(v_hoy - 6, v_hoy, interval '1 day')::date AS fecha
  ),
  totales AS (
    SELECT (c.fecha_emision AT TIME ZONE 'America/Lima')::date AS fecha,
      SUM(CASE WHEN c.tipo = '07' THEN -c.total ELSE c.total END) AS ventas
    FROM public.comprobante c
    WHERE c.empresa_id = v_empresa_id AND c.sucursal_id = ANY(v_sucursales)
      AND c.estado <> 'ANULADA' AND c.tipo IN ('01','03','07','08','NV')
      AND c.fecha_emision >= ((v_hoy - 6)::timestamp AT TIME ZONE 'America/Lima')
      AND c.fecha_emision < ((v_hoy + 1)::timestamp AT TIME ZONE 'America/Lima')
    GROUP BY 1
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('fecha',d.fecha,'ventas',COALESCE(t.ventas,0)) ORDER BY d.fecha),'[]'::jsonb)
  INTO v_ventas_diarias FROM dias d LEFT JOIN totales t USING (fecha);

  WITH meses AS (
    SELECT generate_series(v_inicio_seis_meses::timestamp, v_inicio_mes::timestamp, interval '1 month')::date AS periodo
  ),
  totales AS (
    SELECT date_trunc('month', c.fecha_emision AT TIME ZONE 'America/Lima')::date AS periodo,
      SUM(CASE WHEN c.tipo = '07' THEN -c.total ELSE c.total END) AS ventas
    FROM public.comprobante c
    WHERE c.empresa_id = v_empresa_id AND c.sucursal_id = ANY(v_sucursales)
      AND c.estado <> 'ANULADA' AND c.tipo IN ('01','03','07','08','NV')
      AND c.fecha_emision >= (v_inicio_seis_meses::timestamp AT TIME ZONE 'America/Lima')
      AND c.fecha_emision < ((v_inicio_mes + interval '1 month')::timestamp AT TIME ZONE 'America/Lima')
    GROUP BY 1
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('periodo',to_char(m.periodo,'YYYY-MM'),'ventas',COALESCE(t.ventas,0)) ORDER BY m.periodo),'[]'::jsonb)
  INTO v_ventas_mensuales FROM meses m LEFT JOIN totales t USING (periodo);

  RETURN jsonb_build_object(
    'periodo', jsonb_build_object('fecha', v_hoy, 'inicioMes', v_inicio_mes),
    'ventas', jsonb_build_object(
      'ventasHoy', round(v_ventas_hoy,2), 'operacionesHoy', v_operaciones_hoy,
      'ventasMes', round(v_ventas_mes,2), 'operacionesMes', v_operaciones_mes,
      'ventasMesAnterior', round(v_ventas_mes_anterior,2), 'variacionMensual', v_variacion
    ),
    'productos', jsonb_build_object('registrados', v_productos),
    'inventario', jsonb_build_object('existencias', round(v_existencias,3), 'alertas', v_alertas, 'stockBajo', v_stock_bajo),
    'sucursales', v_sucursal_data,
    'tendencias', jsonb_build_object('ventasDiarias', v_ventas_diarias, 'ventasMensuales', v_ventas_mensuales)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.pos_dashboard_gerencial_auth(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pos_dashboard_gerencial_auth(integer) TO authenticated;
