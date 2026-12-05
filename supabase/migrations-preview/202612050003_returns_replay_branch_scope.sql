-- PREVIEW ONLY. Requires 202611090003_returns_register_fefo_auth.sql and
-- 202611090012_returns_transactional_writer_auth.sql.
-- Check branch authorization before an idempotent replay can disclose a return.
BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.pos_devolucion_registrar_auth(integer,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'RETURN_REPLAY_SCOPE_PREREQUISITE_MISSING: apply preview migrations 003 and 012 first';
  END IF;
  IF to_regprocedure('public.pos_devolucion_registrar_auth_internal(integer,jsonb)') IS NOT NULL THEN
    RAISE EXCEPTION 'RETURN_REPLAY_SCOPE_ALREADY_INSTALLED';
  END IF;
END
$guard$;

ALTER FUNCTION public.pos_devolucion_registrar_auth(integer,jsonb)
  RENAME TO pos_devolucion_registrar_auth_internal;
REVOKE ALL ON FUNCTION public.pos_devolucion_registrar_auth_internal(integer,jsonb)
  FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.pos_devolucion_registrar_auth(
  p_comprobante_id integer,
  p_payload jsonb
)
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
     OR public.mi_rol() IS DISTINCT FROM 'ADMIN' THEN
    RAISE EXCEPTION 'RETURN_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF p_comprobante_id IS NULL OR p_payload IS NULL
     OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'INVALID_RETURN_PAYLOAD' USING ERRCODE='22023';
  END IF;

  v_key:=btrim(coalesce(p_payload->>'idempotencyKey',''));
  IF v_key !~ '^[A-Za-z0-9._:-]{8,100}$' THEN
    RAISE EXCEPTION 'RETURN_IDEMPOTENCY_KEY_INVALID' USING ERRCODE='22023';
  END IF;

  -- Match the transactional writer's lock to close the concurrent replay gap.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('pos-return:'||v_empresa||':'||v_usuario||':'||v_key,0)
  );

  SELECT d.sucursal_id INTO v_sucursal
  FROM public.devolucion_venta d
  WHERE d.empresa_id=v_empresa AND d.usuario_id=v_usuario
    AND d.idempotency_key=v_key
  FOR UPDATE;

  IF FOUND AND public.mi_puede_ver_sucursal(v_sucursal) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'RETURN_BRANCH_FORBIDDEN' USING ERRCODE='42501';
  END IF;

  RETURN public.pos_devolucion_registrar_auth_internal(p_comprobante_id,p_payload);
END;
$fn$;

REVOKE ALL ON FUNCTION public.pos_devolucion_registrar_auth(integer,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pos_devolucion_registrar_auth(integer,jsonb) TO authenticated;
COMMENT ON FUNCTION public.pos_devolucion_registrar_auth(integer,jsonb) IS
  'PREVIEW: authorized return wrapper; serializes retries and checks return branch access before delegating to transactional FEFO writer.';

COMMIT;
