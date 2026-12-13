-- PREVIEW ONLY: Merma con descuento exclusivo del lote seleccionado.
-- No ejecutar en producción.
BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.inventario_merma') IS NULL
     OR to_regclass('public.inventario_lote') IS NULL
     OR to_regclass('public.producto_stock') IS NULL
     OR to_regclass('public.producto_variante_stock') IS NULL
     OR to_regclass('public.movimiento_inventario') IS NULL
     OR to_regprocedure('public.mi_usuario_id()') IS NULL
     OR to_regprocedure('public.mi_empresa_id()') IS NULL
     OR to_regprocedure('public.mi_rol()') IS NULL
     OR to_regprocedure('public.mi_puede_ver_sucursal(integer)') IS NULL
     OR to_regprocedure('public.pos_inventario_merma_registrar_auth(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'INVENTORY_WASTE_EXACT_LOT_PREREQUISITES_MISSING';
  END IF;
END
$guard$;

ALTER TABLE public.inventario_merma
  ADD COLUMN IF NOT EXISTS lote_id bigint,
  ADD COLUMN IF NOT EXISTS codigo_lote varchar(80),
  ADD COLUMN IF NOT EXISTS fecha_vencimiento date,
  ADD COLUMN IF NOT EXISTS request_hash varchar(32),
  ADD COLUMN IF NOT EXISTS response jsonb;

-- Homologar variante_id con producto_variante.id.
ALTER TABLE public.inventario_merma
  ALTER COLUMN variante_id TYPE bigint
  USING variante_id::bigint;

CREATE INDEX IF NOT EXISTS ix_inventario_merma_lote
  ON public.inventario_merma(empresa_id,sucursal_id,lote_id);

DO $fk$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.inventario_merma'::regclass
      AND conname='fk_inventario_merma_lote'
  ) THEN
    ALTER TABLE public.inventario_merma
      ADD CONSTRAINT fk_inventario_merma_lote
      FOREIGN KEY (lote_id) REFERENCES public.inventario_lote(id)
      ON DELETE RESTRICT;
  END IF;
END
$fk$;

CREATE OR REPLACE FUNCTION public.pos_inventario_merma_lote_registrar_auth(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_usuario integer := public.mi_usuario_id();
  v_empresa integer := public.mi_empresa_id();

  v_sucursal integer;
  v_producto integer;
  v_lote_id bigint;
  v_variante bigint;
  v_cantidad numeric(12,3);
  v_tipo text;
  v_obs text;
  v_key text;
  v_hash varchar(32);

  v_existente_id bigint;
  v_existente_hash varchar(32);
  v_existente_response jsonb;

  v_stock numeric(12,3);
  v_nuevo_stock numeric(12,3);
  v_cantidad_lote numeric(12,3);
  v_costo numeric(12,4);
  v_codigo_lote varchar(80);
  v_fecha_vencimiento date;

  v_producto_nombre text;
  v_variante_nombre text;
  v_sucursal_nombre text;

  v_movimiento integer;
  v_merma_id bigint;
  v_response jsonb;
BEGIN
  IF v_uid IS NULL OR v_usuario IS NULL OR v_empresa IS NULL THEN
    RAISE EXCEPTION 'INVENTORY_AUTH_REQUIRED';
  END IF;

  IF public.mi_rol() IS DISTINCT FROM 'ADMIN' THEN
    RAISE EXCEPTION 'INVENTORY_ADMIN_REQUIRED';
  END IF;

  IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'INVENTORY_WASTE_INVALID_PAYLOAD';
  END IF;

  v_sucursal := (p_payload->>'sucursalId')::integer;
  v_producto := (p_payload->>'productoId')::integer;
  v_lote_id := (p_payload->>'loteId')::bigint;
  v_variante := NULLIF(p_payload->>'varianteId','')::bigint;
  v_cantidad := (p_payload->>'cantidad')::numeric;
  v_tipo := upper(trim(coalesce(p_payload->>'motivoTipo','')));
  v_obs := trim(coalesce(p_payload->>'observacion',''));
  v_key := trim(coalesce(p_payload->>'idempotencyKey',''));

  IF v_sucursal IS NULL OR v_sucursal<=0
     OR v_producto IS NULL OR v_producto<=0
     OR v_lote_id IS NULL OR v_lote_id<=0
     OR v_cantidad IS NULL OR v_cantidad<=0
     OR v_cantidad>999999999
     OR v_cantidad<>round(v_cantidad,3)
     OR v_tipo NOT IN ('VENCIDO','DANADO','PERDIDA','CONTAMINACION','OTRO')
     OR length(v_obs)<5 OR length(v_obs)>500
     OR v_key !~ '^[A-Za-z0-9._:-]{12,100}$' THEN
    RAISE EXCEPTION 'INVENTORY_WASTE_INVALID_INPUT';
  END IF;

  IF NOT public.mi_puede_ver_sucursal(v_sucursal) THEN
    RAISE EXCEPTION 'INVENTORY_BRANCH_FORBIDDEN';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.producto p
    WHERE p.id=v_producto
      AND p.empresa_id=v_empresa
      AND p.activo=true
  ) THEN
    RAISE EXCEPTION 'INVENTORY_PRODUCT_INVALID';
  END IF;

  IF v_variante IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.producto_variante pv
    WHERE pv.id=v_variante
      AND pv.producto_id=v_producto
      AND pv.empresa_id=v_empresa
      AND pv.activo=true
  ) THEN
    RAISE EXCEPTION 'INVENTORY_VARIANT_INVALID';
  END IF;

  v_hash := md5(jsonb_build_object(
    'sucursalId',v_sucursal,
    'productoId',v_producto,
    'loteId',v_lote_id,
    'varianteId',v_variante,
    'cantidad',v_cantidad,
    'motivoTipo',v_tipo,
    'observacion',v_obs
  )::text);

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'pos:inventario:merma:'||v_empresa||':'||v_usuario||':'||v_key,0
  ));

  SELECT m.id,m.request_hash,m.response
    INTO v_existente_id,v_existente_hash,v_existente_response
  FROM public.inventario_merma m
  WHERE m.empresa_id=v_empresa
    AND m.usuario_id=v_usuario
    AND m.idempotency_key=v_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_existente_hash IS DISTINCT FROM v_hash THEN
      RAISE EXCEPTION 'INVENTORY_WASTE_IDEMPOTENCY_CONFLICT';
    END IF;

    IF v_existente_response IS NULL THEN
      RAISE EXCEPTION 'INVENTORY_WASTE_IDEMPOTENCY_INCOMPLETE';
    END IF;

    RETURN v_existente_response || jsonb_build_object('repetida',true);
  END IF;

  -- Primero se bloquea la fila de stock para serializar salidas concurrentes.
  IF v_variante IS NULL THEN
    SELECT ps.stock INTO v_stock
    FROM public.producto_stock ps
    WHERE ps.empresa_id=v_empresa
      AND ps.sucursal_id=v_sucursal
      AND ps.producto_id=v_producto
    FOR UPDATE;
  ELSE
    SELECT vs.stock INTO v_stock
    FROM public.producto_variante_stock vs
    WHERE vs.empresa_id=v_empresa
      AND vs.sucursal_id=v_sucursal
      AND vs.producto_id=v_producto
      AND vs.variante_id=v_variante
    FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVENTORY_STOCK_ROW_MISSING';
  END IF;

  IF v_stock < v_cantidad THEN
    RAISE EXCEPTION 'INVENTORY_STOCK_INSUFFICIENT';
  END IF;

  -- Se bloquea y valida exclusivamente el lote elegido en pantalla.
  SELECT il.cantidad_disponible,il.costo_unitario,
         il.codigo_lote,il.fecha_vencimiento
    INTO v_cantidad_lote,v_costo,v_codigo_lote,v_fecha_vencimiento
  FROM public.inventario_lote il
  WHERE il.id=v_lote_id
    AND il.empresa_id=v_empresa
    AND il.sucursal_id=v_sucursal
    AND il.producto_id=v_producto
    AND il.variante_id IS NOT DISTINCT FROM v_variante
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVENTORY_WASTE_LOT_NOT_FOUND';
  END IF;

  IF v_cantidad_lote < v_cantidad THEN
    RAISE EXCEPTION 'INVENTORY_WASTE_LOT_INSUFFICIENT';
  END IF;

  UPDATE public.inventario_lote
  SET cantidad_disponible=cantidad_disponible-v_cantidad
  WHERE id=v_lote_id
    AND empresa_id=v_empresa
    AND sucursal_id=v_sucursal
    AND producto_id=v_producto
    AND variante_id IS NOT DISTINCT FROM v_variante
    AND cantidad_disponible>=v_cantidad;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVENTORY_WASTE_LOT_CHANGED'
      USING ERRCODE='40001';
  END IF;

  v_nuevo_stock := v_stock-v_cantidad;

  -- El trigger de conteo físico existente puede bloquear esta actualización.
  -- Si hay conteo abierto, toda la transacción se revierte.
  IF v_variante IS NULL THEN
    UPDATE public.producto_stock
    SET stock=v_nuevo_stock,updated_at=now()
    WHERE empresa_id=v_empresa
      AND sucursal_id=v_sucursal
      AND producto_id=v_producto
      AND stock>=v_cantidad;
  ELSE
    UPDATE public.producto_variante_stock
    SET stock=v_nuevo_stock,updated_at=now()
    WHERE empresa_id=v_empresa
      AND sucursal_id=v_sucursal
      AND producto_id=v_producto
      AND variante_id=v_variante
      AND stock>=v_cantidad;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVENTORY_WASTE_STOCK_CHANGED'
      USING ERRCODE='40001';
  END IF;

  SELECT p.nombre INTO v_producto_nombre
  FROM public.producto p
  WHERE p.id=v_producto AND p.empresa_id=v_empresa;

  IF v_variante IS NOT NULL THEN
    SELECT pv.nombre INTO v_variante_nombre
    FROM public.producto_variante pv
    WHERE pv.id=v_variante
      AND pv.producto_id=v_producto
      AND pv.empresa_id=v_empresa;
  END IF;

  SELECT s.nombre INTO v_sucursal_nombre
  FROM public.sucursal s
  WHERE s.id=v_sucursal AND s.empresa_id=v_empresa;

  IF v_producto_nombre IS NULL OR v_sucursal_nombre IS NULL THEN
    RAISE EXCEPTION 'INVENTORY_WASTE_DISPLAY_DATA_MISSING';
  END IF;

  INSERT INTO public.movimiento_inventario
    (empresa_id,sucursal_id,producto_id,variante_id,usuario_id,
     tipo,cantidad,motivo,stock_anterior,stock_posterior)
  VALUES
    (v_empresa,v_sucursal,v_producto,v_variante,v_usuario,
     'SALIDA',v_cantidad,
     left('MERMA '||v_tipo||': '||v_obs,200),
     v_stock,v_nuevo_stock)
  RETURNING id INTO v_movimiento;

  INSERT INTO public.inventario_merma
    (empresa_id,sucursal_id,producto_id,variante_id,usuario_id,
     movimiento_id,idempotency_key,motivo_tipo,observacion,cantidad,
     costo_unitario,costo_total,producto_nombre,variante_nombre,
     sucursal_nombre,lote_id,codigo_lote,fecha_vencimiento,request_hash)
  VALUES
    (v_empresa,v_sucursal,v_producto,v_variante,v_usuario,
     v_movimiento,v_key,v_tipo,v_obs,v_cantidad,
     coalesce(v_costo,0),round(v_cantidad*coalesce(v_costo,0),4),
     v_producto_nombre,v_variante_nombre,v_sucursal_nombre,
     v_lote_id,v_codigo_lote,v_fecha_vencimiento,v_hash)
  RETURNING id INTO v_merma_id;

  v_response := jsonb_build_object(
    'ok',true,
    'mermaId',v_merma_id,
    'movimientoId',v_movimiento,
    'loteId',v_lote_id,
    'codigoLote',v_codigo_lote,
    'fechaVencimiento',v_fecha_vencimiento,
    'cantidad',v_cantidad,
    'costoUnitario',coalesce(v_costo,0),
    'costoTotal',round(v_cantidad*coalesce(v_costo,0),4),
    'stockAnterior',v_stock,
    'stockNuevo',v_nuevo_stock,
    'trazabilidadLotes',true,
    'repetida',false
  );

  UPDATE public.inventario_merma
  SET response=v_response
  WHERE id=v_merma_id;

  RETURN v_response;
END;
$function$;

CREATE OR REPLACE FUNCTION public.pos_inventario_mermas_listar_auth(p_sucursal_id integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_empresa integer := public.mi_empresa_id();
BEGIN
  IF auth.uid() IS NULL OR v_empresa IS NULL THEN
    RAISE EXCEPTION 'INVENTORY_AUTH_REQUIRED';
  END IF;

  IF p_sucursal_id IS NULL OR p_sucursal_id<=0
     OR NOT public.mi_puede_ver_sucursal(p_sucursal_id) THEN
    RAISE EXCEPTION 'INVENTORY_BRANCH_FORBIDDEN';
  END IF;

  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id',m.id,
      'sucursalNombre',m.sucursal_nombre,
      'productoNombre',m.producto_nombre,
      'varianteNombre',m.variante_nombre,
      'codigoLote',m.codigo_lote,
      'fechaVencimiento',m.fecha_vencimiento,
      'motivoTipo',m.motivo_tipo,
      'observacion',m.observacion,
      'cantidad',m.cantidad,
      'costoUnitario',m.costo_unitario,
      'costoTotal',m.costo_total,
      'usuarioNombre','Usuario #'||m.usuario_id,
      'createdAt',m.created_at
    ) ORDER BY m.created_at DESC,m.id DESC)
    FROM public.inventario_merma m
    WHERE m.empresa_id=v_empresa
      AND m.sucursal_id=p_sucursal_id
  ),'[]'::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.pos_inventario_merma_registrar_auth(jsonb) FROM PUBLIC,anon,authenticated;

REVOKE ALL ON FUNCTION public.pos_inventario_merma_lote_registrar_auth(jsonb)
  FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pos_inventario_merma_lote_registrar_auth(jsonb)
  TO authenticated;

REVOKE ALL ON FUNCTION public.pos_inventario_mermas_listar_auth(integer)
  FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pos_inventario_mermas_listar_auth(integer)
  TO authenticated;

COMMIT;







