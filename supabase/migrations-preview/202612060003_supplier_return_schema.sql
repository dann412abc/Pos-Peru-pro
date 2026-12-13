BEGIN;

-- ============================================================
-- CONTROLa VENTAS - DEVOLUCIONES A PROVEEDOR
-- Migración estructural para Staging
-- Propietario de ejecución: postgres
-- ============================================================

-- ============================================================
-- 1. CABECERA
-- ============================================================

CREATE TABLE public.devolucion_proveedor (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    empresa_id integer NOT NULL,
    sucursal_id integer NOT NULL,
    compra_id bigint NOT NULL,
    proveedor_id integer NOT NULL,
    usuario_id integer NOT NULL,

    motivo varchar(500) NOT NULL,

    total numeric(12,2) NOT NULL,
    aplicado_cuenta numeric(12,2) NOT NULL DEFAULT 0,
    saldo_a_favor numeric(12,2) NOT NULL DEFAULT 0,

    idempotency_key varchar(100) NOT NULL,
    request_hash varchar(64) NOT NULL,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT uq_devolucion_proveedor_id_empresa
        UNIQUE (id, empresa_id),

    CONSTRAINT uq_devolucion_proveedor_idempotency
        UNIQUE (empresa_id, usuario_id, idempotency_key),

    CONSTRAINT fk_devolucion_proveedor_compra
        FOREIGN KEY (compra_id, empresa_id)
        REFERENCES public.compra (id, empresa_id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_devolucion_proveedor_proveedor
        FOREIGN KEY (proveedor_id, empresa_id)
        REFERENCES public.proveedor (id, empresa_id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_devolucion_proveedor_sucursal
        FOREIGN KEY (sucursal_id, empresa_id)
        REFERENCES public.sucursal (id, empresa_id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_devolucion_proveedor_usuario
        FOREIGN KEY (usuario_id)
        REFERENCES public.usuario (id)
        ON DELETE RESTRICT,

    CONSTRAINT ck_devolucion_proveedor_motivo
        CHECK (length(btrim(motivo)) >= 5),

    CONSTRAINT ck_devolucion_proveedor_total
        CHECK (total > 0),

    CONSTRAINT ck_devolucion_proveedor_aplicado
        CHECK (aplicado_cuenta >= 0),

    CONSTRAINT ck_devolucion_proveedor_favor
        CHECK (saldo_a_favor >= 0),

    CONSTRAINT ck_devolucion_proveedor_balance
        CHECK (round(aplicado_cuenta + saldo_a_favor, 2) = total),

    CONSTRAINT ck_devolucion_proveedor_idempotency
        CHECK (idempotency_key ~ '^[A-Za-z0-9._:-]{12,100}$'),

    CONSTRAINT ck_devolucion_proveedor_hash
        CHECK (request_hash ~ '^[0-9a-f]{64}$')
);

CREATE INDEX idx_devolucion_proveedor_compra_fecha
    ON public.devolucion_proveedor
       (empresa_id, compra_id, created_at DESC);

CREATE INDEX idx_devolucion_proveedor_proveedor_fecha
    ON public.devolucion_proveedor
       (empresa_id, proveedor_id, created_at DESC);

CREATE INDEX idx_devolucion_proveedor_sucursal_fecha
    ON public.devolucion_proveedor
       (empresa_id, sucursal_id, created_at DESC);


-- ============================================================
-- 2. DETALLE
-- Un registro por lote consumido.
-- ============================================================

CREATE TABLE public.devolucion_proveedor_linea (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    devolucion_id bigint NOT NULL,
    empresa_id integer NOT NULL,
    sucursal_id integer NOT NULL,

    compra_linea_id bigint NOT NULL,
    lote_id bigint NOT NULL,

    producto_id integer NOT NULL,
    variante_id bigint,

    cantidad numeric(12,3) NOT NULL,
    costo_unitario numeric(12,4) NOT NULL,
    subtotal numeric(12,2) NOT NULL,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT uq_devolucion_proveedor_linea_lote
        UNIQUE (devolucion_id, lote_id),

    CONSTRAINT fk_devolucion_linea_cabecera
        FOREIGN KEY (devolucion_id, empresa_id)
        REFERENCES public.devolucion_proveedor (id, empresa_id)
        ON DELETE CASCADE,

    CONSTRAINT fk_devolucion_linea_sucursal
        FOREIGN KEY (sucursal_id, empresa_id)
        REFERENCES public.sucursal (id, empresa_id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_devolucion_linea_compra_linea
        FOREIGN KEY (compra_linea_id)
        REFERENCES public.compra_linea (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_devolucion_linea_lote
        FOREIGN KEY (lote_id)
        REFERENCES public.inventario_lote (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_devolucion_linea_producto
        FOREIGN KEY (producto_id, empresa_id)
        REFERENCES public.producto (id, empresa_id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_devolucion_linea_variante
        FOREIGN KEY (variante_id)
        REFERENCES public.producto_variante (id)
        ON DELETE RESTRICT,

    CONSTRAINT ck_devolucion_linea_cantidad
        CHECK (cantidad > 0),

    CONSTRAINT ck_devolucion_linea_costo
        CHECK (costo_unitario > 0),

    CONSTRAINT ck_devolucion_linea_subtotal
        CHECK (
            subtotal > 0
            AND subtotal = round(cantidad * costo_unitario, 2)
        )
);

CREATE INDEX idx_devolucion_linea_cabecera
    ON public.devolucion_proveedor_linea
       (devolucion_id, empresa_id);

CREATE INDEX idx_devolucion_linea_compra_linea
    ON public.devolucion_proveedor_linea
       (compra_linea_id);

CREATE INDEX idx_devolucion_linea_lote
    ON public.devolucion_proveedor_linea
       (lote_id);


-- ============================================================
-- 3. RLS Y PERMISOS DE TABLAS
-- ============================================================

ALTER TABLE public.devolucion_proveedor
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.devolucion_proveedor_linea
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE
    public.devolucion_proveedor,
    public.devolucion_proveedor_linea
FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- 4. PERMISOS DE SECUENCIAS IDENTITY
-- ============================================================

DO $$
DECLARE
    v_seq text;
BEGIN
    FOREACH v_seq IN ARRAY ARRAY[
        pg_catalog.pg_get_serial_sequence(
            'public.devolucion_proveedor',
            'id'
        ),
        pg_catalog.pg_get_serial_sequence(
            'public.devolucion_proveedor_linea',
            'id'
        )
    ]
    LOOP
        IF v_seq IS NOT NULL THEN
            EXECUTE format(
                'REVOKE ALL PRIVILEGES ON SEQUENCE %s
                 FROM PUBLIC, anon, authenticated, service_role',
                v_seq::regclass
            );
        END IF;
    END LOOP;
END;
$$;

COMMIT;
