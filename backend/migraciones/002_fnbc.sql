-- La base pasa a la forma normal de Boyce-Codd (FNBC), sin perder datos.
-- Si algo de lo que hay no se puede pasar, la migración frena con un mensaje y no cambia nada.

-- 1. Trabajos: "stock_descontado" repetía lo que ya dice el estado. El stock de un trabajo está descontado
--    si y sólo si está Entregado.
DO $$
DECLARE
  ids TEXT;
BEGIN
  SELECT string_agg(id::text, ', ' ORDER BY id) INTO ids FROM trabajos WHERE stock_descontado <> (estado = 'Entregado');
  IF ids IS NOT NULL THEN
    RAISE EXCEPTION 'Migración 002: los trabajos % tienen el stock descontado sin estar entregados, o al revés. No se migró nada.', ids;
  END IF;
END $$;

ALTER TABLE trabajos DROP COLUMN stock_descontado;

-- 2. Cambios de cada importación: cada uno es una fila del historial de precios.
CREATE TABLE importacion_cambios (
  historial_id    BIGINT PRIMARY KEY REFERENCES historial_precios (id) ON DELETE CASCADE,
  importacion_id  INT NOT NULL REFERENCES importaciones (id) ON DELETE CASCADE
);
CREATE INDEX importacion_cambios_importacion ON importacion_cambios (importacion_id);

-- Lo ya importado: cada cambio se busca en el historial (mismo artículo, misma fecha, por Excel).
-- La importación y su historial se guardaron en la misma transacción, así que tienen la misma fecha.
-- Si un cambio no tiene su fila, tiene más de una, o la fila dice otros costos o precios, frena: no se pierde nada.
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT i.id AS importacion_id, x.n, x.cambio, (x.cambio ->> 'articulo_id')::int AS articulo_id,
           array(SELECT h.id FROM historial_precios h
                  WHERE h.articulo_id = (x.cambio ->> 'articulo_id')::int AND h.fecha = i.fecha AND h.origen = 'por Excel'
                  ORDER BY h.id) AS filas
      FROM importaciones i
     CROSS JOIN LATERAL jsonb_array_elements(i.cambios) WITH ORDINALITY AS x (cambio, n)
     ORDER BY i.id, x.n
  LOOP
    IF cardinality(c.filas) = 0 THEN
      RAISE EXCEPTION 'Migración 002: el cambio % de la importación % (artículo %) no tiene su fila en historial_precios. No se migró nada.',
        c.n, c.importacion_id, c.articulo_id;
    END IF;
    IF cardinality(c.filas) > 1 THEN
      RAISE EXCEPTION 'Migración 002: el cambio % de la importación % (artículo %) tiene % filas posibles en historial_precios (%). No se migró nada.',
        c.n, c.importacion_id, c.articulo_id, cardinality(c.filas), array_to_string(c.filas, ', ');
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM historial_precios h
       WHERE h.id = c.filas[1]
         AND h.costo_antes IS NOT DISTINCT FROM (c.cambio ->> 'costo_antes')::numeric
         AND h.costo_despues IS NOT DISTINCT FROM (c.cambio ->> 'costo_despues')::numeric
         AND h.precio_antes IS NOT DISTINCT FROM (c.cambio ->> 'precio_antes')::numeric
         AND h.precio_despues IS NOT DISTINCT FROM (c.cambio ->> 'precio_despues')::numeric
    ) THEN
      RAISE EXCEPTION 'Migración 002: el cambio % de la importación % (artículo %) no coincide con la fila % de historial_precios: los costos o precios son distintos. No se migró nada.',
        c.n, c.importacion_id, c.articulo_id, c.filas[1];
    END IF;
    INSERT INTO importacion_cambios (historial_id, importacion_id) VALUES (c.filas[1], c.importacion_id);
  END LOOP;
END $$;

ALTER TABLE importaciones DROP COLUMN cambios;

-- 3. Filas de la lista que no se usaron en cada importación.
CREATE TABLE importacion_no_usados (
  importacion_id  INT NOT NULL REFERENCES importaciones (id) ON DELETE CASCADE,
  fila            INT NOT NULL,
  codigo          TEXT NOT NULL,
  descripcion     TEXT NOT NULL,
  motivo          TEXT NOT NULL,
  PRIMARY KEY (importacion_id, fila)
);

INSERT INTO importacion_no_usados (importacion_id, fila, codigo, descripcion, motivo)
SELECT i.id, x.fila, x.codigo, x.descripcion, x.motivo
  FROM importaciones i
 CROSS JOIN LATERAL jsonb_to_recordset(i.no_usados) AS x (fila INT, codigo TEXT, descripcion TEXT, motivo TEXT);

ALTER TABLE importaciones DROP COLUMN no_usados;

-- 4. Proveedores: las columnas elegidas la última vez que se importó su lista, una por campo. Vacías si nunca se importó.
ALTER TABLE proveedores
  ADD COLUMN columna_codigo TEXT,
  ADD COLUMN columna_descripcion TEXT,
  ADD COLUMN columna_costo TEXT;

UPDATE proveedores
   SET columna_codigo = columnas ->> 'codigo',
       columna_descripcion = columnas ->> 'descripcion',
       columna_costo = columnas ->> 'costo'
 WHERE columnas IS NOT NULL;

ALTER TABLE proveedores DROP COLUMN columnas;
