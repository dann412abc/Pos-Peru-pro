-- Expose the exact received inventory lot in purchase detail.
-- This preserves the installed purchase-detail RPC and patches only its line JSON.
DO $migration$
DECLARE
  v_definition text;
  v_old text := '''codigoLote'',cl.codigo_lote,''fechaVencimiento'',cl.fecha_vencimiento';
  v_new text := '''loteId'',(SELECT il.id
          FROM public.inventario_lote il
          WHERE il.compra_linea_id=cl.id
            AND il.compra_id=cl.compra_id
            AND il.producto_id=cl.producto_id
            AND il.variante_id IS NOT DISTINCT FROM cl.variante_id
            AND il.empresa_id=cl.empresa_id
            AND il.sucursal_id=c.sucursal_id
          ORDER BY il.id DESC
          LIMIT 1),
        ''codigoLote'',cl.codigo_lote,''fechaVencimiento'',cl.fecha_vencimiento';
BEGIN
  SELECT pg_get_functiondef(
    'public.pos_compras_consultar_auth(integer,bigint)'::regprocedure
  ) INTO v_definition;

  IF position(v_new IN v_definition) > 0 THEN
    RAISE NOTICE 'pos_compras_consultar_auth already exposes loteId; no change needed';
    RETURN;
  END IF;

  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Expected purchase detail JSON fragment was not found; migration stopped without changes';
  END IF;

  v_definition := replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END
$migration$;
