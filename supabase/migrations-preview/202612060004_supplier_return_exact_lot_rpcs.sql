-- PREVIEW ONLY: proveedor returns exact-lot transactional RPCs.
-- Requires 202612060003_supplier_return_schema.sql to be applied first in STAGING.
-- Does not alter purchase reception, lot uniqueness, cash movements, or production.
BEGIN;

CREATE OR REPLACE FUNCTION public.pos_compra_devolucion_prevalidar_auth(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $fn$
DECLARE
  v_auth uuid := auth.uid();
  v_empresa integer;
  v_usuario integer;
  v_compra bigint;
  v_sucursal integer;
  v_saldo numeric(12,2);
  v_estado text;
  v_line jsonb;
  v_linea bigint;
  v_lote bigint;
  v_cantidad numeric(12,3);
  v_comprado numeric(12,3);
  v_costo numeric(12,4);
  v_disponible numeric(12,3);
  v_devuelto numeric(12,3);
  v_total numeric(12,2) := 0;
BEGIN
  IF v_auth IS NULL THEN
    RAISE EXCEPTION 'Sesión requerida' USING ERRCODE = '28000';
  END IF;
  SELECT u.id, u.empresa_id INTO v_usuario, v_empresa
  FROM public.usuario u
  WHERE u.supabase_auth_user_id = v_auth AND u.activo = true;
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'Usuario no autorizado' USING ERRCODE = '42501';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object'
     OR jsonb_typeof(p_payload->'lineas') <> 'array'
     OR jsonb_array_length(p_payload->'lineas') NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Formato de devolución inválido' USING ERRCODE = '22023';
  END IF;
  v_compra := NULLIF(p_payload->>'compraId','')::bigint;
  IF v_compra IS NULL THEN
    RAISE EXCEPTION 'Compra inválida' USING ERRCODE = '22023';
  END IF;
  SELECT c.sucursal_id, c.saldo_pendiente, c.estado
  INTO v_sucursal, v_saldo, v_estado
  FROM public.compra c
  WHERE c.id = v_compra AND c.empresa_id = v_empresa;
  IF v_sucursal IS NULL OR v_estado <> 'RECIBIDA' THEN
    RAISE EXCEPTION 'Compra no válida para devolución' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.usuario_sucursal us
    WHERE us.usuario_id = v_usuario AND us.sucursal_id = v_sucursal
  ) THEN
    RAISE EXCEPTION 'Sucursal no autorizada' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_payload->'lineas') x
    GROUP BY x->>'compraLineaId' HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'No repita líneas de compra' USING ERRCODE = '22023';
  END IF;

  FOR v_line IN SELECT value FROM jsonb_array_elements(p_payload->'lineas')
  LOOP
    v_linea := NULLIF(v_line->>'compraLineaId','')::bigint;
    v_lote := NULLIF(v_line->>'loteId','')::bigint;
    v_cantidad := NULLIF(v_line->>'cantidad','')::numeric;
    IF v_linea IS NULL OR v_lote IS NULL OR v_cantidad IS NULL
       OR v_cantidad <= 0 OR round(v_cantidad,3) <> v_cantidad THEN
      RAISE EXCEPTION 'Línea, lote o cantidad inválidos' USING ERRCODE = '22023';
    END IF;

    SELECT cl.cantidad, cl.costo_unitario, il.cantidad_disponible
    INTO v_comprado, v_costo, v_disponible
    FROM public.compra_linea cl
    JOIN public.inventario_lote il
      ON il.compra_linea_id = cl.id
     AND il.compra_id = cl.compra_id
     AND il.producto_id = cl.producto_id
     AND il.variante_id IS NOT DISTINCT FROM cl.variante_id
    WHERE cl.id = v_linea AND cl.compra_id = v_compra
      AND cl.empresa_id = v_empresa
      AND il.id = v_lote AND il.empresa_id = v_empresa
      AND il.sucursal_id = v_sucursal;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'El lote indicado no corresponde exactamente a la línea de compra' USING ERRCODE = '22023';
    END IF;

    SELECT COALESCE(sum(dl.cantidad),0)
    INTO v_devuelto
    FROM public.devolucion_proveedor_linea dl
    JOIN public.devolucion_proveedor d
      ON d.id = dl.devolucion_id AND d.empresa_id = dl.empresa_id
    WHERE dl.compra_linea_id = v_linea AND dl.lote_id = v_lote
      AND dl.empresa_id = v_empresa;
    IF v_cantidad > v_disponible OR v_cantidad > v_comprado - v_devuelto THEN
      RAISE EXCEPTION 'Cantidad superior a lo disponible o adquirido' USING ERRCODE = '22023';
    END IF;
    v_total := v_total + round(v_cantidad * v_costo,2);
  END LOOP;

  v_total := round(v_total,2);
  RETURN jsonb_build_object(
    'valida', true,
    'totalEstimado', v_total,
    'saldoAplicable', least(v_total,greatest(v_saldo,0)),
    'saldoFavorEstimado', greatest(v_total-greatest(v_saldo,0),0),
    'advertencia', 'Prevalidación de solo lectura; el registro definitivo vuelve a validar con bloqueos.'
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.pos_compra_devolucion_registrar_auth(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $fn$
DECLARE
  v_auth uuid := auth.uid();
  v_empresa integer;
  v_usuario integer;
  v_compra_id bigint;
  v_compra public.compra%ROWTYPE;
  v_motivo text;
  v_key text;
  v_hash text;
  v_canon jsonb;
  v_line jsonb;
  v_linea bigint;
  v_lote bigint;
  v_cantidad numeric(12,3);
  v_costo numeric(12,4);
  v_producto integer;
  v_variante bigint;
  v_total numeric(12,2) := 0;
  v_aplicado numeric(12,2);
  v_favor numeric(12,2);
  v_dev_id bigint;
  v_prev record;
  v_lote_disponible numeric(12,3);
  v_comprado numeric(12,3);
  v_subtotal numeric(12,2);
  v_group record;
  v_stock numeric(12,3);
  v_costo_promedio numeric(12,4);
  v_stock_nuevo numeric(12,3);
  v_costo_nuevo numeric(12,4);
  v_valor numeric(16,4);
BEGIN
  IF v_auth IS NULL THEN
    RAISE EXCEPTION 'Sesión no autenticada' USING ERRCODE = '28000';
  END IF;
  SELECT u.id, u.empresa_id INTO v_usuario, v_empresa
  FROM public.usuario u
  WHERE u.supabase_auth_user_id = v_auth AND u.activo = true;
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'Usuario POS no vinculado o inactivo' USING ERRCODE = '42501';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object'
     OR jsonb_typeof(p_payload->'lineas') <> 'array'
     OR jsonb_array_length(p_payload->'lineas') NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Datos de devolución inválidos' USING ERRCODE = '22023';
  END IF;
  v_compra_id := NULLIF(p_payload->>'compraId','')::bigint;
  v_motivo := left(btrim(COALESCE(p_payload->>'motivo','')),500);
  v_key := NULLIF(p_payload->>'idempotencyKey','');
  IF v_compra_id IS NULL OR length(v_motivo) < 5 OR v_key IS NULL
     OR v_key !~ '^[A-Za-z0-9._:-]{12,100}$' THEN
    RAISE EXCEPTION 'Compra, motivo o clave de idempotencia inválidos' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_payload->'lineas') x
    GROUP BY x->>'compraLineaId' HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'No repita líneas de compra' USING ERRCODE = '22023';
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
    'compraLineaId', (x->>'compraLineaId')::bigint,
    'loteId', (x->>'loteId')::bigint,
    'cantidad', (x->>'cantidad')::numeric
  ) ORDER BY (x->>'compraLineaId')::bigint)
  INTO v_canon
  FROM jsonb_array_elements(p_payload->'lineas') x;
  v_hash := encode(extensions.digest(
    convert_to(jsonb_build_object(
      'compraId',v_compra_id,'motivo',v_motivo,'lineas',v_canon
    )::text,'UTF8'),'sha256'
  ),'hex');

  PERFORM pg_advisory_xact_lock(
    hashtextextended('supplier-return:'||v_empresa||':'||v_usuario||':'||v_key,0)
  );
  SELECT d.id,d.request_hash,d.total,d.aplicado_cuenta,d.saldo_a_favor
  INTO v_prev
  FROM public.devolucion_proveedor d
  WHERE d.empresa_id = v_empresa AND d.usuario_id = v_usuario
    AND d.idempotency_key = v_key;
  IF FOUND THEN
    IF v_prev.request_hash <> v_hash THEN
      RAISE EXCEPTION 'Clave de idempotencia reutilizada con otros datos' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object(
      'ok',true,'duplicado',true,'devolucionId',v_prev.id,
      'compraId',v_compra_id,'total',v_prev.total,
      'aplicadoCuenta',v_prev.aplicado_cuenta,'saldoAFavor',v_prev.saldo_a_favor
    );
  END IF;

  SELECT * INTO v_compra
  FROM public.compra c
  WHERE c.id = v_compra_id AND c.empresa_id = v_empresa
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Compra no encontrada' USING ERRCODE = 'P0002';
  END IF;
  IF v_compra.estado <> 'RECIBIDA' THEN
    RAISE EXCEPTION 'La compra no está recibida' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.usuario_sucursal us
    WHERE us.usuario_id = v_usuario AND us.sucursal_id = v_compra.sucursal_id
  ) THEN
    RAISE EXCEPTION 'Sucursal no autorizada' USING ERRCODE = '42501';
  END IF;

  -- Primera pasada: valida y bloquea cada línea y el lote exacto indicado.
  FOR v_line IN SELECT value FROM jsonb_array_elements(p_payload->'lineas')
  LOOP
    v_linea := NULLIF(v_line->>'compraLineaId','')::bigint;
    v_lote := NULLIF(v_line->>'loteId','')::bigint;
    v_cantidad := NULLIF(v_line->>'cantidad','')::numeric;
    IF v_linea IS NULL OR v_lote IS NULL OR v_cantidad IS NULL
       OR v_cantidad <= 0 OR round(v_cantidad,3) <> v_cantidad THEN
      RAISE EXCEPTION 'Línea, lote o cantidad inválidos' USING ERRCODE = '22023';
    END IF;
    PERFORM 1 FROM public.compra_linea cl
    WHERE cl.id = v_linea AND cl.compra_id = v_compra_id
      AND cl.empresa_id = v_empresa
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'La línea no pertenece a la compra' USING ERRCODE = '22023';
    END IF;
    SELECT cl.cantidad,cl.costo_unitario,il.cantidad_disponible
    INTO v_comprado,v_costo,v_lote_disponible
    FROM public.compra_linea cl
    JOIN public.inventario_lote il
      ON il.compra_linea_id = cl.id
     AND il.compra_id = cl.compra_id
     AND il.producto_id = cl.producto_id
     AND il.variante_id IS NOT DISTINCT FROM cl.variante_id
    WHERE cl.id = v_linea AND cl.compra_id = v_compra_id
      AND cl.empresa_id = v_empresa AND il.id = v_lote
      AND il.empresa_id = v_empresa AND il.sucursal_id = v_compra.sucursal_id
    FOR UPDATE OF il;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'El lote no corresponde exactamente a la línea de compra' USING ERRCODE = '22023';
    END IF;
    SELECT cl.cantidad,cl.costo_unitario,cl.producto_id,cl.variante_id
    INTO v_group
    FROM public.compra_linea cl
    WHERE cl.id = v_linea AND cl.compra_id = v_compra_id AND cl.empresa_id = v_empresa;
    SELECT COALESCE(sum(dl.cantidad),0) INTO v_stock
    FROM public.devolucion_proveedor_linea dl
    JOIN public.devolucion_proveedor d
      ON d.id = dl.devolucion_id AND d.empresa_id = dl.empresa_id
    WHERE dl.compra_linea_id = v_linea AND dl.lote_id = v_lote
      AND dl.empresa_id = v_empresa;
    IF v_cantidad > v_lote_disponible OR v_cantidad > v_group.cantidad - v_stock THEN
      RAISE EXCEPTION 'Cantidad supera lo disponible o lo adquirido' USING ERRCODE = '22023';
    END IF;
    v_total := v_total + round(v_cantidad * v_group.costo_unitario,2);
  END LOOP;
  v_total := round(v_total,2);
  IF v_total <= 0 THEN
    RAISE EXCEPTION 'El total debe ser mayor a cero' USING ERRCODE = '22023';
  END IF;
  v_aplicado := least(v_total,greatest(v_compra.saldo_pendiente,0));
  v_favor := greatest(v_total-v_aplicado,0);

  INSERT INTO public.devolucion_proveedor(
    empresa_id,sucursal_id,compra_id,proveedor_id,usuario_id,motivo,
    total,aplicado_cuenta,saldo_a_favor,idempotency_key,request_hash
  ) VALUES (
    v_empresa,v_compra.sucursal_id,v_compra_id,v_compra.proveedor_id,v_usuario,
    v_motivo,v_total,v_aplicado,v_favor,v_key,v_hash
  ) RETURNING id INTO v_dev_id;

  -- Segunda pasada: consume exclusivamente el lote solicitado y registra detalle.
  FOR v_line IN SELECT value FROM jsonb_array_elements(p_payload->'lineas')
  LOOP
    v_linea := (v_line->>'compraLineaId')::bigint;
    v_lote := (v_line->>'loteId')::bigint;
    v_cantidad := (v_line->>'cantidad')::numeric;
    SELECT cl.costo_unitario,cl.producto_id,cl.variante_id
    INTO v_costo,v_producto,v_variante
    FROM public.compra_linea cl
    WHERE cl.id = v_linea AND cl.compra_id = v_compra_id AND cl.empresa_id = v_empresa;
    UPDATE public.inventario_lote il
    SET cantidad_disponible = il.cantidad_disponible-v_cantidad
    WHERE il.id = v_lote AND il.compra_linea_id = v_linea
      AND il.compra_id = v_compra_id AND il.empresa_id = v_empresa
      AND il.sucursal_id = v_compra.sucursal_id
      AND il.cantidad_disponible >= v_cantidad;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'El lote cambió o no tiene cantidad suficiente; reintente' USING ERRCODE = '40001';
    END IF;
    v_subtotal := round(v_cantidad*v_costo,2);
    INSERT INTO public.devolucion_proveedor_linea(
      devolucion_id,empresa_id,sucursal_id,compra_linea_id,lote_id,
      producto_id,variante_id,cantidad,costo_unitario,subtotal
    ) VALUES (
      v_dev_id,v_empresa,v_compra.sucursal_id,v_linea,v_lote,
      v_producto,v_variante,v_cantidad,v_costo,v_subtotal
    );
  END LOOP;

  -- Un solo ajuste por producto/variante: evita cálculos con saldos obsoletos.
  FOR v_group IN
    SELECT cl.producto_id,cl.variante_id,
      sum((x->>'cantidad')::numeric)::numeric(12,3) cantidad,
      sum((x->>'cantidad')::numeric*cl.costo_unitario)::numeric(16,4) valor_revertido
    FROM jsonb_array_elements(p_payload->'lineas') x
    JOIN public.compra_linea cl
      ON cl.id = (x->>'compraLineaId')::bigint
     AND cl.compra_id = v_compra_id AND cl.empresa_id = v_empresa
    GROUP BY cl.producto_id,cl.variante_id
    ORDER BY cl.producto_id,cl.variante_id
  LOOP
    IF v_group.variante_id IS NULL THEN
      SELECT ps.stock,ps.costo_promedio INTO v_stock,v_costo_promedio
      FROM public.producto_stock ps
      WHERE ps.empresa_id = v_empresa AND ps.sucursal_id = v_compra.sucursal_id
        AND ps.producto_id = v_group.producto_id
      FOR UPDATE;
    ELSE
      SELECT vs.stock,vs.costo_promedio INTO v_stock,v_costo_promedio
      FROM public.producto_variante_stock vs
      WHERE vs.empresa_id = v_empresa AND vs.sucursal_id = v_compra.sucursal_id
        AND vs.producto_id = v_group.producto_id AND vs.variante_id = v_group.variante_id
      FOR UPDATE;
    END IF;
    IF NOT FOUND OR v_stock < v_group.cantidad THEN
      RAISE EXCEPTION 'Stock insuficiente para completar la devolución' USING ERRCODE = '22023';
    END IF;
    v_stock_nuevo := round(v_stock-v_group.cantidad,3);
    v_valor := v_stock*v_costo_promedio-v_group.valor_revertido;
    IF v_valor < -0.01 THEN
      RAISE EXCEPTION 'No se puede reconstruir el costo promedio; requiere revisión' USING ERRCODE = '22023';
    END IF;
    v_costo_nuevo := CASE WHEN v_stock_nuevo > 0
      THEN round(greatest(v_valor,0)/v_stock_nuevo,4) ELSE 0 END;
    IF v_group.variante_id IS NULL THEN
      UPDATE public.producto_stock
      SET stock = v_stock_nuevo,costo_promedio = v_costo_nuevo,updated_at = now()
      WHERE empresa_id = v_empresa AND sucursal_id = v_compra.sucursal_id
        AND producto_id = v_group.producto_id;
    ELSE
      UPDATE public.producto_variante_stock
      SET stock = v_stock_nuevo,costo_promedio = v_costo_nuevo,updated_at = now()
      WHERE empresa_id = v_empresa AND sucursal_id = v_compra.sucursal_id
        AND producto_id = v_group.producto_id AND variante_id = v_group.variante_id;
    END IF;
    INSERT INTO public.movimiento_inventario(
      empresa_id,sucursal_id,producto_id,variante_id,compra_id,usuario_id,
      tipo,cantidad,stock_anterior,stock_posterior,motivo
    ) VALUES (
      v_empresa,v_compra.sucursal_id,v_group.producto_id,v_group.variante_id,
      v_compra_id,v_usuario,'SALIDA',v_group.cantidad,v_stock,v_stock_nuevo,
      left('Devolución proveedor #'||v_dev_id||': '||v_motivo,200)
    );
  END LOOP;

  UPDATE public.compra
  SET saldo_pendiente = greatest(0,round(saldo_pendiente-v_aplicado,2))
  WHERE id = v_compra_id AND empresa_id = v_empresa;

  RETURN jsonb_build_object(
    'ok',true,'duplicado',false,'devolucionId',v_dev_id,'compraId',v_compra_id,
    'total',v_total,'aplicadoCuenta',v_aplicado,'saldoAFavor',v_favor
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.pos_compra_devolucion_prevalidar_auth(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pos_compra_devolucion_registrar_auth(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pos_compra_devolucion_prevalidar_auth(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pos_compra_devolucion_registrar_auth(jsonb) TO authenticated;

COMMIT;
