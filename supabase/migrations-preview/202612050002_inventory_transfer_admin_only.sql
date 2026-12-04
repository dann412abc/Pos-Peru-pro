-- PREVIEW ONLY. Requires 202611090008_inventory_transfers_auth.sql.
-- The application exposes stock transfer controls to ADMIN only; enforce the
-- same role at the RPC boundary so direct PostgREST calls cannot bypass the UI.
BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.pos_inventario_transferir_auth(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'INVENTORY_TRANSFER_ADMIN_PREREQUISITE_MISSING: apply preview migration 008 first';
  END IF;
  IF to_regprocedure('public.pos_inventario_transferir_auth_internal(jsonb)') IS NOT NULL THEN
    RAISE EXCEPTION 'INVENTORY_TRANSFER_ADMIN_GUARD_ALREADY_INSTALLED';
  END IF;
END
$guard$;

ALTER FUNCTION public.pos_inventario_transferir_auth(jsonb)
  RENAME TO pos_inventario_transferir_auth_internal;
REVOKE ALL ON FUNCTION public.pos_inventario_transferir_auth_internal(jsonb)
  FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.pos_inventario_transferir_auth(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'INVENTORY_AUTH_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF public.mi_rol() IS DISTINCT FROM 'ADMIN' THEN
    RAISE EXCEPTION 'INVENTORY_TRANSFER_ADMIN_REQUIRED' USING ERRCODE='42501';
  END IF;

  RETURN public.pos_inventario_transferir_auth_internal(p_payload);
END;
$fn$;

REVOKE ALL ON FUNCTION public.pos_inventario_transferir_auth(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pos_inventario_transferir_auth(jsonb) TO authenticated;
COMMENT ON FUNCTION public.pos_inventario_transferir_auth(jsonb) IS
  'PREVIEW: ADMIN-only transfer wrapper; delegates branch, payload, stock, lot and idempotency checks to the existing atomic writer.';

COMMIT;
