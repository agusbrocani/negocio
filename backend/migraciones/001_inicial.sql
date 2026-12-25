-- Esquema inicial de la app de Cerrajería Oscar: ventas, stock, trabajos y órdenes de compra.
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE TABLE usuarios (
  id          SERIAL PRIMARY KEY,
  nombre      TEXT NOT NULL,
  mail        TEXT NOT NULL,
  clave_hash  TEXT NOT NULL,
  rol         TEXT CHECK (rol IN ('Administrador', 'Vendedor')),
  activo      BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX usuarios_mail ON usuarios (lower(mail));

CREATE TABLE sesiones (
  token_hash  TEXT PRIMARY KEY,
  usuario_id  INT NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  creada_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_en   TIMESTAMPTZ NOT NULL
);

CREATE TABLE recuperaciones (
  token_hash  TEXT PRIMARY KEY,
  usuario_id  INT NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  expira_en   TIMESTAMPTZ NOT NULL,
  usada_en    TIMESTAMPTZ
);

CREATE TABLE proveedores (
  id            SERIAL PRIMARY KEY,
  nombre        TEXT NOT NULL,
  forma_pedido  TEXT NOT NULL DEFAULT 'WhatsApp',
  telefono      TEXT NOT NULL DEFAULT '',
  mail          TEXT NOT NULL DEFAULT '',
  ganancia      NUMERIC(7, 2),
  columnas      JSONB,               -- columnas elegidas la última vez que se importó su lista
  activo        BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE articulos (
  id               SERIAL PRIMARY KEY,
  nombre           TEXT NOT NULL,
  tipo             TEXT NOT NULL DEFAULT 'Producto' CHECK (tipo IN ('Producto', 'Servicio')),
  codigo           TEXT,
  codigo_barras    TEXT,
  boton            BOOLEAN NOT NULL DEFAULT FALSE,   -- aparece como botón en Registrar Venta
  costo            NUMERIC(14, 2),
  ganancia         NUMERIC(7, 2),
  precio           NUMERIC(14, 2),                  -- NULL: el precio se pide en cada venta
  stock            INT NOT NULL DEFAULT 0,
  minimo           INT NOT NULL DEFAULT 0,
  descuenta_de_id  INT REFERENCES articulos (id),   -- p. ej. la llave virgen que gasta una copia
  activo           BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX articulos_codigo ON articulos (lower(codigo)) WHERE codigo IS NOT NULL;
CREATE UNIQUE INDEX articulos_barras ON articulos (codigo_barras) WHERE codigo_barras IS NOT NULL;

CREATE TABLE articulo_proveedor (
  articulo_id   INT NOT NULL REFERENCES articulos (id) ON DELETE CASCADE,
  proveedor_id  INT NOT NULL REFERENCES proveedores (id),
  codigo        TEXT NOT NULL,
  PRIMARY KEY (articulo_id, proveedor_id)
);
CREATE UNIQUE INDEX articulo_proveedor_codigo ON articulo_proveedor (proveedor_id, lower(codigo));

CREATE TABLE historial_precios (
  id              BIGSERIAL PRIMARY KEY,
  articulo_id     INT NOT NULL REFERENCES articulos (id) ON DELETE CASCADE,
  fecha           TIMESTAMPTZ NOT NULL DEFAULT now(),
  usuario_id      INT REFERENCES usuarios (id),
  origen          TEXT NOT NULL,   -- a mano, por Excel, al deshacer una importación
  costo_antes     NUMERIC(14, 2),
  costo_despues   NUMERIC(14, 2),
  precio_antes    NUMERIC(14, 2),
  precio_despues  NUMERIC(14, 2)
);
CREATE INDEX historial_precios_articulo ON historial_precios (articulo_id, fecha DESC);

CREATE TABLE ventas (
  id                SERIAL PRIMARY KEY,
  fecha             TIMESTAMPTZ NOT NULL DEFAULT now(),
  usuario_id        INT NOT NULL REFERENCES usuarios (id),
  total             NUMERIC(14, 2) NOT NULL,
  anulada_en        TIMESTAMPTZ,
  anulada_por       INT REFERENCES usuarios (id),
  motivo_anulacion  TEXT
);
CREATE INDEX ventas_fecha ON ventas (fecha);

CREATE TABLE venta_items (
  id                 SERIAL PRIMARY KEY,
  venta_id           INT NOT NULL REFERENCES ventas (id) ON DELETE CASCADE,
  articulo_id        INT REFERENCES articulos (id),
  descripcion        TEXT NOT NULL,
  cantidad           INT NOT NULL CHECK (cantidad > 0),
  precio             NUMERIC(14, 2) NOT NULL,   -- lo que se cobró por unidad
  precio_lista       NUMERIC(14, 2),            -- el precio del catálogo en ese momento
  costo              NUMERIC(14, 2),            -- NULL: vendido sin costo cargado
  stock_articulo_id  INT REFERENCES articulos (id),   -- de qué artículo se descontó el stock
  no_cargado         BOOLEAN NOT NULL DEFAULT FALSE,
  regularizado_en    TIMESTAMPTZ,
  regularizado_por   INT REFERENCES usuarios (id),
  regularizacion     TEXT
);
CREATE INDEX venta_items_venta ON venta_items (venta_id);
CREATE INDEX venta_items_pendientes ON venta_items (venta_id) WHERE no_cargado AND regularizado_en IS NULL;

CREATE TABLE trabajos (
  id                SERIAL PRIMARY KEY,
  tipo              TEXT NOT NULL DEFAULT 'A domicilio' CHECK (tipo IN ('A domicilio', 'En el local')),
  estado            TEXT NOT NULL DEFAULT 'Pendiente'
                    CHECK (estado IN ('Pendiente', 'En curso', 'Listo', 'Entregado', 'Cancelado')),
  responsable_id    INT REFERENCES usuarios (id),
  descripcion       TEXT NOT NULL,
  cliente           TEXT NOT NULL DEFAULT '',
  telefono          TEXT NOT NULL DEFAULT '',
  direccion         TEXT NOT NULL DEFAULT '',
  dia               DATE,
  hora              TIME,
  presupuesto       NUMERIC(14, 2),
  stock_descontado  BOOLEAN NOT NULL DEFAULT FALSE,
  creado_por        INT NOT NULL REFERENCES usuarios (id),
  creado_en         TIMESTAMPTZ NOT NULL DEFAULT now(),
  entregado_en      TIMESTAMPTZ,
  cancelado_en      TIMESTAMPTZ
);

CREATE TABLE trabajo_productos (
  trabajo_id   INT NOT NULL REFERENCES trabajos (id) ON DELETE CASCADE,
  articulo_id  INT NOT NULL REFERENCES articulos (id),
  cantidad     INT NOT NULL CHECK (cantidad > 0),
  PRIMARY KEY (trabajo_id, articulo_id)
);

CREATE TABLE pagos (
  id          SERIAL PRIMARY KEY,
  venta_id    INT REFERENCES ventas (id) ON DELETE CASCADE,
  trabajo_id  INT REFERENCES trabajos (id) ON DELETE CASCADE,
  medio       TEXT NOT NULL CHECK (medio IN ('Efectivo', 'Transferencia', 'Tarjeta')),
  monto       NUMERIC(14, 2) NOT NULL CHECK (monto <> 0),   -- negativo: devolución de una seña
  fecha       TIMESTAMPTZ NOT NULL DEFAULT now(),
  usuario_id  INT NOT NULL REFERENCES usuarios (id),
  CHECK ((venta_id IS NULL) <> (trabajo_id IS NULL))
);
CREATE INDEX pagos_fecha ON pagos (fecha);
CREATE INDEX pagos_venta ON pagos (venta_id);
CREATE INDEX pagos_trabajo ON pagos (trabajo_id);

CREATE TABLE ordenes (
  id            SERIAL PRIMARY KEY,
  proveedor_id  INT NOT NULL REFERENCES proveedores (id),
  estado        TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'RECIBIDA', 'CANCELADA')),
  creada_por    INT NOT NULL REFERENCES usuarios (id),
  creada_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  cerrada_en    TIMESTAMPTZ
);

CREATE TABLE orden_items (
  orden_id     INT NOT NULL REFERENCES ordenes (id) ON DELETE CASCADE,
  articulo_id  INT NOT NULL REFERENCES articulos (id),
  codigo       TEXT NOT NULL DEFAULT '',
  pedida       INT NOT NULL CHECK (pedida >= 0),
  recibida     INT NOT NULL DEFAULT 0 CHECK (recibida >= 0),
  costo        NUMERIC(14, 2),
  PRIMARY KEY (orden_id, articulo_id)
);

CREATE TABLE importaciones (
  id            SERIAL PRIMARY KEY,
  proveedor_id  INT NOT NULL REFERENCES proveedores (id),
  usuario_id    INT NOT NULL REFERENCES usuarios (id),
  fecha         TIMESTAMPTZ NOT NULL DEFAULT now(),
  archivo       TEXT NOT NULL DEFAULT '',
  cambios       JSONB NOT NULL DEFAULT '[]',
  no_usados     JSONB NOT NULL DEFAULT '[]',
  deshecha_en   TIMESTAMPTZ,
  deshecha_por  INT REFERENCES usuarios (id)
);

-- Registro de Cambios: quién hizo qué y cuándo.
CREATE TABLE registro (
  id           BIGSERIAL PRIMARY KEY,
  fecha        TIMESTAMPTZ NOT NULL DEFAULT now(),
  usuario_id   INT REFERENCES usuarios (id),
  tipo         TEXT NOT NULL,
  descripcion  TEXT NOT NULL,
  antes        TEXT,
  despues      TEXT,
  entidad      TEXT,
  entidad_id   INT
);
CREATE INDEX registro_fecha ON registro (fecha DESC);
