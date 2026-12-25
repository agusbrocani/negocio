import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { anotar, anotarPrecio } from '../auditoria.js';
import { esAdmin, quien, soloAdmin, type UsuarioSesion } from '../auth.js';
import { pool, todos, tx, uno, type Fila } from '../db.js';
import { escaparLike, falla, idParam, leer, plata, redondear2, texto } from '../util.js';

export const rutasArticulos = Router();

// Stock y mínimo "efectivos": una copia muestra los de la llave virgen de la que descuenta.
const SELECT_ARTICULO = `
  SELECT a.id, a.codigo, a.codigo_barras, a.nombre, a.tipo, a.boton, a.costo, a.ganancia, a.precio, a.activo,
         a.descuenta_de_id, d.nombre AS descuenta_de_nombre,
         CASE WHEN a.descuenta_de_id IS NOT NULL THEN d.stock WHEN a.tipo = 'Producto' THEN a.stock END AS stock,
         CASE WHEN a.descuenta_de_id IS NOT NULL THEN d.minimo WHEN a.tipo = 'Producto' THEN a.minimo END AS minimo
    FROM articulos a LEFT JOIN articulos d ON d.id = a.descuenta_de_id`;

const sinAcentos = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Coincide por código exacto, código de barras, código del proveedor, comienzo del código o todas las palabras del nombre.
function condicionBusqueda(q: string, params: unknown[]): string {
  if (!q) return 'TRUE';
  params.push(q);
  const pq = `$${params.length}`;
  params.push(escaparLike(q) + '%');
  const pc = `$${params.length}`;
  params.push(sinAcentos(q).split(/\s+/).filter(Boolean).map((p) => `%${escaparLike(p)}%`));
  const pp = `$${params.length}`;
  return `(lower(a.codigo) = lower(${pq}) OR a.codigo_barras = ${pq} OR a.codigo ILIKE ${pc}
           OR unaccent(a.nombre) ILIKE ALL (${pp}::text[])
           OR EXISTS (SELECT 1 FROM articulo_proveedor ap WHERE ap.articulo_id = a.id AND lower(ap.codigo) = lower(${pq})))`;
}

const ORDEN_CODIGO = 'a.codigo IS NULL, length(a.codigo), a.codigo, a.nombre';

function sinCostos(filas: Fila[]): Fila[] {
  return filas.map(({ costo: _c, ganancia: _g, ...resto }) => resto);
}

rutasArticulos.get('/', async (req, res) => {
  const q = texto(req.query.q);
  const filtro = texto(req.query.filtro) || 'todos';
  const params: unknown[] = [];
  const condiciones = [condicionBusqueda(q, params)];
  if (filtro === 'bajas') condiciones.push('NOT a.activo');
  else condiciones.push('a.activo');
  if (filtro === 'servicios') condiciones.push("a.tipo = 'Servicio'");
  if (filtro === 'stock-bajo') {
    condiciones.push(`(CASE WHEN a.descuenta_de_id IS NOT NULL THEN d.minimo > 0 AND d.stock < d.minimo
                            WHEN a.tipo = 'Producto' THEN a.minimo > 0 AND a.stock < a.minimo ELSE FALSE END)`);
  }
  const filas = await todos(pool, `${SELECT_ARTICULO} WHERE ${condiciones.join(' AND ')} ORDER BY ${ORDEN_CODIGO} LIMIT 2000`, params);
  res.json(esAdmin(req) ? filas : sinCostos(filas));
});

// Para Registrar Venta y los buscadores de artículos.
rutasArticulos.get('/buscar', async (req, res) => {
  const q = texto(req.query.q);
  const limite = Math.min(Number(req.query.limite) || 24, 60);
  const proveedorId = Number(req.query.proveedor_id) || 0;
  const soloProductos = req.query.productos === '1';
  const params: unknown[] = [];
  const condicion = condicionBusqueda(q, params);
  params.push(q, proveedorId, limite);
  const n = params.length;
  const filas = await todos(
    pool,
    `SELECT b.*, ap.codigo AS codigo_proveedor,
            (lower(b.codigo) = lower($${n - 2}) OR b.codigo_barras = $${n - 2}) AS exacto
       FROM (${SELECT_ARTICULO} WHERE a.activo AND ${condicion} ${soloProductos ? "AND a.tipo = 'Producto' AND a.descuenta_de_id IS NULL" : ''}) b
       LEFT JOIN articulo_proveedor ap ON ap.articulo_id = b.id AND ap.proveedor_id = $${n - 1}
      ORDER BY exacto DESC, (ap.codigo IS NOT NULL) DESC, b.boton DESC, b.nombre
      LIMIT $${n}`,
    params,
  );
  if (esAdmin(req)) return void res.json(filas);
  // Buscando para la orden de compra de un proveedor, el Vendedor ve el costo: con él se calcula el total estimado,
  // igual que en los faltantes (Gestionar Órdenes de Compra, A4). La ganancia sigue siendo sólo para el Administrador.
  res.json(proveedorId ? filas.map(({ ganancia: _g, ...resto }) => resto) : sinCostos(filas));
});

// Botones de Registrar Venta: los marcados, primero los más vendidos en los últimos 90 días.
rutasArticulos.get('/botones', async (req, res) => {
  const filas = await todos(
    pool,
    `${SELECT_ARTICULO}
     LEFT JOIN (SELECT vi.articulo_id, SUM(vi.cantidad) AS vendidos
                  FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id
                 WHERE v.anulada_en IS NULL AND v.fecha > now() - interval '90 days'
                 GROUP BY vi.articulo_id) s ON s.articulo_id = a.id
     WHERE a.activo AND a.boton
     ORDER BY COALESCE(s.vendidos, 0) DESC, ${ORDEN_CODIGO}
     LIMIT 60`,
  );
  res.json(esAdmin(req) ? filas : sinCostos(filas));
});

rutasArticulos.get('/:id', soloAdmin, async (req, res) => {
  const id = idParam(req.params.id);
  const a = await uno(
    pool,
    `SELECT a.*, d.nombre AS descuenta_de_nombre FROM articulos a LEFT JOIN articulos d ON d.id = a.descuenta_de_id WHERE a.id = $1`,
    [id],
  );
  if (!a) throw falla(404, 'Ese artículo no existe.');
  a.proveedores = await todos(
    pool,
    `SELECT ap.proveedor_id, ap.codigo, p.nombre, p.ganancia FROM articulo_proveedor ap JOIN proveedores p ON p.id = ap.proveedor_id
      WHERE ap.articulo_id = $1 ORDER BY p.nombre`,
    [id],
  );
  res.json(a);
});

const codigoOpcional = z
  .string()
  .trim()
  .nullish()
  .transform((v) => v || null);

export const esquemaArticulo = z.object({
  nombre: z.string().trim().min(1, 'Ingresá el nombre.'),
  tipo: z.enum(['Producto', 'Servicio']),
  codigo: codigoOpcional,
  codigo_barras: codigoOpcional,
  boton: z.boolean(),
  costo: z.number().min(0, 'El costo no puede ser negativo.').nullable(),
  ganancia: z.number().min(-100, 'La ganancia no es válida.').nullable(),
  precio: z.number().positive('El precio tiene que ser mayor que cero.').nullable(),
  stock: z.number().int('El stock tiene que ser un número entero.'),
  minimo: z.number().int('El mínimo tiene que ser un número entero.').min(0, 'El mínimo no puede ser negativo.'),
  descuenta_de_id: z.number().int().nullable(),
  proveedores: z
    .array(z.object({ proveedor_id: z.number().int(), codigo: z.string().trim().min(1, 'Ingresá el código de cada proveedor.') }))
    .max(30),
});
type DatosArticulo = z.infer<typeof esquemaArticulo>;

async function validarArticulo(c: pg.PoolClient, id: number | null, d: DatosArticulo) {
  if (d.codigo) {
    const otro = await uno(c, 'SELECT nombre FROM articulos WHERE lower(codigo) = lower($1) AND id <> $2', [d.codigo, id ?? 0]);
    if (otro) throw falla(409, `Ese código ya es de otro artículo: ${otro.nombre}.`);
  }
  if (d.codigo_barras) {
    const otro = await uno(c, 'SELECT nombre FROM articulos WHERE codigo_barras = $1 AND id <> $2', [d.codigo_barras, id ?? 0]);
    if (otro) throw falla(409, `Ese código de barras ya es de otro artículo: ${otro.nombre}.`);
  }
  if (d.descuenta_de_id != null) {
    if (d.descuenta_de_id === id) throw falla(400, 'Un artículo no puede descontar de sí mismo.');
    const base = await uno(c, 'SELECT tipo, descuenta_de_id FROM articulos WHERE id = $1 AND activo', [d.descuenta_de_id]);
    if (!base || base.tipo !== 'Producto' || base.descuenta_de_id != null) {
      throw falla(400, 'Para descontar, elegí un producto que tenga su propio stock.');
    }
  }
  const vistos = new Set<number>();
  for (const p of d.proveedores) {
    if (vistos.has(p.proveedor_id)) throw falla(400, 'Hay un proveedor repetido.');
    vistos.add(p.proveedor_id);
    const otro = await uno(
      c,
      `SELECT a.nombre, pr.nombre AS proveedor FROM articulo_proveedor ap
         JOIN articulos a ON a.id = ap.articulo_id JOIN proveedores pr ON pr.id = ap.proveedor_id
        WHERE ap.proveedor_id = $1 AND lower(ap.codigo) = lower($2) AND ap.articulo_id <> $3`,
      [p.proveedor_id, p.codigo, id ?? 0],
    );
    if (otro) throw falla(409, `El código ${p.codigo} de ${otro.proveedor} ya es de otro artículo: ${otro.nombre}.`);
  }
}

const textoPrecio = (p: number | null) => (p == null ? 'A definir' : plata(p));

export async function guardarArticulo(c: pg.PoolClient, yo: UsuarioSesion, id: number | null, d: DatosArticulo): Promise<number> {
  await validarArticulo(c, id, d);
  const valores = [d.nombre, d.tipo, d.codigo, d.codigo_barras, d.boton, d.costo, d.ganancia, d.precio, d.stock, d.minimo, d.descuenta_de_id];
  let articuloId: number;
  if (id == null) {
    const nuevo = await uno(
      c,
      `INSERT INTO articulos (nombre, tipo, codigo, codigo_barras, boton, costo, ganancia, precio, stock, minimo, descuenta_de_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      valores,
    );
    articuloId = nuevo!.id;
    await anotar(c, yo.id, { tipo: 'Artículos', descripcion: `Creó el artículo: ${d.nombre}`, despues: textoPrecio(d.precio), entidad: 'articulo', entidadId: articuloId });
    await anotarPrecio(c, yo.id, articuloId, 'a mano', { costo: null, precio: null }, { costo: d.costo, precio: d.precio });
  } else {
    const antes = await uno(c, 'SELECT * FROM articulos WHERE id = $1 FOR UPDATE', [id]);
    if (!antes) throw falla(404, 'Ese artículo no existe.');
    articuloId = id;
    await c.query(
      `UPDATE articulos SET nombre = $1, tipo = $2, codigo = $3, codigo_barras = $4, boton = $5, costo = $6, ganancia = $7,
              precio = $8, stock = $9, minimo = $10, descuenta_de_id = $11 WHERE id = $12`,
      [...valores, id],
    );
    const base = { entidad: 'articulo', entidadId: id };
    if (antes.precio !== d.precio) {
      await anotar(c, yo.id, { tipo: 'Precios', descripcion: `Cambió el precio: ${d.nombre}`, antes: textoPrecio(antes.precio), despues: textoPrecio(d.precio), ...base });
    } else if (antes.costo !== d.costo) {
      await anotar(c, yo.id, { tipo: 'Precios', descripcion: `Cambió el costo: ${d.nombre}`, antes: plata(antes.costo) || 'Sin costo', despues: plata(d.costo) || 'Sin costo', ...base });
    }
    await anotarPrecio(c, yo.id, id, 'a mano', { costo: antes.costo, precio: antes.precio }, { costo: d.costo, precio: d.precio });
    if (antes.stock !== d.stock) {
      await anotar(c, yo.id, { tipo: 'Stock', descripcion: `Corrigió el stock: ${d.nombre}`, antes: String(antes.stock), despues: String(d.stock), ...base });
    }
    const otrosCambios = ['nombre', 'tipo', 'codigo', 'codigo_barras', 'boton', 'ganancia', 'minimo', 'descuenta_de_id'].some(
      (k) => antes[k] !== d[k as keyof DatosArticulo],
    );
    if (otrosCambios) await anotar(c, yo.id, { tipo: 'Artículos', descripcion: `Modificó el artículo: ${d.nombre}`, ...base });
  }
  await c.query('DELETE FROM articulo_proveedor WHERE articulo_id = $1', [articuloId]);
  for (const p of d.proveedores) {
    await c.query('INSERT INTO articulo_proveedor (articulo_id, proveedor_id, codigo) VALUES ($1, $2, $3)', [articuloId, p.proveedor_id, p.codigo]);
  }
  return articuloId;
}

const mensajeGuardado = (d: DatosArticulo) =>
  d.precio == null ? 'Artículo guardado. El precio se pide en cada venta.' : 'Artículo guardado';

rutasArticulos.post('/', soloAdmin, async (req, res) => {
  const d = leer(esquemaArticulo, req.body);
  const id = await tx((c) => guardarArticulo(c, quien(req), null, d));
  res.status(201).json({ id, mensaje: mensajeGuardado(d) });
});

rutasArticulos.put('/:id', soloAdmin, async (req, res) => {
  const id = idParam(req.params.id);
  const d = leer(esquemaArticulo, req.body);
  await tx((c) => guardarArticulo(c, quien(req), id, d));
  res.json({ id, mensaje: mensajeGuardado(d) });
});

async function cambiarActivo(id: number, activo: boolean, yo: UsuarioSesion) {
  await tx(async (c) => {
    const a = await uno(c, 'UPDATE articulos SET activo = $2 WHERE id = $1 RETURNING nombre', [id, activo]);
    if (!a) throw falla(404, 'Ese artículo no existe.');
    await anotar(c, yo.id, {
      tipo: 'Artículos',
      descripcion: `${activo ? 'Reactivó' : 'Dio de baja'} el artículo: ${a.nombre}`,
      entidad: 'articulo',
      entidadId: id,
    });
  });
}

rutasArticulos.post('/:id/baja', soloAdmin, async (req, res) => {
  await cambiarActivo(idParam(req.params.id), false, quien(req));
  res.json({ mensaje: 'Artículo dado de baja' });
});

rutasArticulos.post('/:id/reactivar', soloAdmin, async (req, res) => {
  await cambiarActivo(idParam(req.params.id), true, quien(req));
  res.json({ mensaje: 'Artículo reactivado' });
});

// Actualizar Precio: lo pueden hacer el Vendedor y el Administrador.
rutasArticulos.put('/:id/precio', async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  const precio = Number(req.body?.precio);
  if (!Number.isFinite(precio) || precio <= 0) throw falla(400, 'Ingresá un precio mayor que cero.');
  await tx(async (c) => {
    const a = await uno(c, 'SELECT nombre, costo, precio FROM articulos WHERE id = $1 AND activo FOR UPDATE', [id]);
    if (!a) throw falla(404, 'Ese artículo no existe.');
    const ganancia = a.costo ? redondear2((precio / a.costo - 1) * 100) : null;
    await c.query('UPDATE articulos SET precio = $2, ganancia = COALESCE($3, ganancia) WHERE id = $1', [id, precio, ganancia]);
    await anotarPrecio(c, yo.id, id, 'a mano', { costo: a.costo, precio: a.precio }, { costo: a.costo, precio });
    await anotar(c, yo.id, { tipo: 'Precios', descripcion: `Actualizó el precio: ${a.nombre}`, antes: textoPrecio(a.precio), despues: plata(precio), entidad: 'articulo', entidadId: id });
  });
  res.json({ mensaje: 'Precio actualizado' });
});

rutasArticulos.get('/:id/precios', async (req, res) => {
  const id = idParam(req.params.id);
  const filas = await todos(
    pool,
    `SELECT h.fecha, h.origen, h.precio_antes, h.precio_despues, h.costo_antes, h.costo_despues, u.nombre AS quien
       FROM historial_precios h LEFT JOIN usuarios u ON u.id = h.usuario_id
      WHERE h.articulo_id = $1 ORDER BY h.fecha DESC LIMIT 30`,
    [id],
  );
  res.json(esAdmin(req) ? filas : filas.filter((f) => f.precio_antes !== f.precio_despues).map(({ costo_antes: _a, costo_despues: _d, ...r }) => r));
});
