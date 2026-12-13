-- PREVIEW ONLY. Requires 202611090006_sales_fefo_auth.sql.
-- Protects the idempotent replay path before it can disclose a receipt from
-- a branch the authenticated POS user is not allowed to access.
BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.pos_registrar_venta_fefo_auth(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'SALE_REPLAY_SCOPE_PREREQUISITE_MISSING: apply preview migration 006 first';
  END IF;
  IF to_regprocedure('public.pos_registrar_venta_fefo_auth_internal(jsonb)') IS NOT NULL THEN
    RAISE EXCEPTION 'SALE_REPLAY_SCOPE_ALREADY_INSTALLED';
  END IF;
END
$guard$;

-- Keep the existing transactionally safe writer as a private implementation.
ALTER FUNCTION public.pos_registrar_venta_fefo_auth(jsonb)
  RENAME TO pos_registrar_venta_fefo_auth_internal;
REVOKE ALL ON FUNCTION public.pos_registrar_venta_fefo_auth_internal(jsonb)
  FROM PUBLIC,anon,authenticated;

-- Serialize lookup with the writer's idempotency lock so a concurrent insert
-- cannot appear after the scope check and be replayed across branches.
CREATE FUNCTION public.pos_registrar_venta_fefo_auth(p_venta jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $fn$
DECLARE
  v_uid uuid:=auth.uid();
  v_usuario integer;
  v_empresa integer;
  v_key text;
  v_sucursal integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE='42501';
  END IF;
  v_usuario:=public.mi_usuario_id();
  v_empresa:=public.mi_empresa_id();
  IF v_usuario IS NULL OR v_empresa IS NULL
     OR COALESCE(public.mi_rol(),'') NOT IN ('ADMIN','CAJERO') THEN
    RAISE EXCEPTION 'SALE_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF p_venta IS NULL OR jsonb_typeof(p_venta) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'INVALID_SALE_PAYLOAD' USING ERRCODE='22023';
  END IF;

  v_key:=NULLIF(btrim(p_venta->>'idempotencyKey'),'');
  IF v_key IS NULL OR v_key !~ '^[A-Za-z0-9._:-]{8,100}$' THEN
    RAISE EXCEPTION 'SALE_IDEMPOTENCY_KEY_INVALID' USING ERRCODE='22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('pos:venta:'||v_empresa||':'||v_key,0)
  );

  SELECT c.sucursal_id INTO v_sucursal
  FROM public.comprobante c
  WHERE c.empresa_id=v_empresa AND c.idempotency_key=v_key
  FOR UPDATE;

  IF FOUND AND public.mi_puede_ver_sucursal(v_sucursal) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'SALE_FORBIDDEN' USING ERRCODE='42501';
  END IF;

  RETURN public.pos_registrar_venta_fefo_auth_internal(p_venta);
END;
$fn$;

REVOKE ALL ON FUNCTION public.pos_registrar_venta_fefo_auth(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pos_registrar_venta_fefo_auth(jsonb) TO authenticated;
COMMENT ON FUNCTION public.pos_registrar_venta_fefo_auth(jsonb) IS
  'PREVIEW: checks authorized branch scope before delegating to the atomic FEFO sale writer, including idempotent replays.';

COMMIT;
