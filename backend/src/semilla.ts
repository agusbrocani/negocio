import bcrypt from 'bcryptjs';
import type pg from 'pg';
import { pool, tx, uno } from './db.js';

// Datos de ejemplo para probar la app. Sólo se cargan con SEED_DEMO=true y si todavía no hay ninguna cuenta.
export async function sembrarDemo(): Promise<void> {
  if (await uno(pool, 'SELECT 1 FROM usuarios LIMIT 1')) return;
  const clave = await bcrypt.hash('demo1234', 10);
  await tx(async (c) => {
    const id = async (sql: string, params: unknown[]) => (await uno<{ id: number }>(c, sql + ' RETURNING id', params))!.id;
    const usuario = (nombre: string, mail: string, rol: string | null) =>
      id(
        "INSERT INTO usuarios (nombre, mail, clave_hash, rol, creado_en, mail_confirmado_en) VALUES ($1, $2, $3, $4, now() - interval '30 days', now() - interval '30 days')",
        [nombre, mail, clave, rol],
      );
    const admin = await usuario('Oscar', 'admin@ejemplo.com', 'Administrador');
    const vendedor = await usuario('Vendedor de ejemplo', 'vendedor@ejemplo.com', 'Vendedor');
    // Confirmó su mail y espera un rol.
    await c.query("INSERT INTO usuarios (nombre, mail, clave_hash, mail_confirmado_en) VALUES ('Persona nueva', 'nueva@ejemplo.com', $1, now())", [clave]);

    const proveedor = (nombre: string, forma: string, telefono: string, mail: string) =>
      id('INSERT INTO proveedores (nombre, forma_pedido, telefono, mail, ganancia) VALUES ($1, $2, $3, $4, 100)', [nombre, forma, telefono, mail]);
    const mayorista = await proveedor('Mayorista de cerrajería', 'WhatsApp', '11 5555-0101', '');
    const repuestos = await proveedor('Repuestos para autos', 'En su app, por código', '', 'pedidos@repuestos.example');

    const art: Record<string, number> = {};
    const articulo = async (
      codigo: string,
      nombre: string,
      d: { tipo?: string; costo?: number; precio?: number; stock?: number; minimo?: number; boton?: boolean; desc?: string; barras?: string },
      prov?: [number, string],
    ) => {
      art[codigo] = await id(
        `INSERT INTO articulos (codigo, nombre, tipo, costo, ganancia, precio, stock, minimo, boton, descuenta_de_id, codigo_barras)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [codigo, nombre, d.tipo ?? 'Producto', d.costo ?? null, d.costo ? 100 : null, d.precio ?? null, d.stock ?? 0, d.minimo ?? 0,
          d.boton ?? false, d.desc ? art[d.desc] : null, d.barras ?? null],
      );
      if (prov) await c.query('INSERT INTO articulo_proveedor (articulo_id, proveedor_id, codigo) VALUES ($1, $2, $3)', [art[codigo], prov[0], prov[1]]);
    };
    await articulo('501', 'Llave virgen doble paleta', { costo: 600, precio: 1200, stock: 48, minimo: 30 }, [mayorista, 'LV-DP']);
    await articulo('502', 'Llave virgen yale', { costo: 450, precio: 900, stock: 35, minimo: 20 }, [mayorista, 'LV-YA']);
    await articulo('503', 'Llave virgen candado', { costo: 450, precio: 900, stock: 12, minimo: 20 }, [mayorista, 'LV-CA']);
    await articulo('504', 'Llave virgen china', { costo: 500, precio: 1000, stock: 20, minimo: 10 }, [mayorista, 'LV-CH']);
    await articulo('101', 'Copia llave doble paleta', { costo: 1750, precio: 3500, boton: true, desc: '501' });
    await articulo('102', 'Copia llave yale', { costo: 1250, precio: 2500, boton: true, desc: '502' });
    await articulo('103', 'Copia llave candado', { costo: 1250, precio: 2500, boton: true, desc: '503' });
    await articulo('104', 'Copia llave china', { costo: 1500, precio: 3000, boton: true, desc: '504' });
    await articulo('201', 'Cerradura de embutir', { costo: 14000, precio: 28000, stock: 6, minimo: 3, boton: true }, [mayorista, 'CE-01']);
    await articulo('202', 'Cilindro', { costo: 7500, precio: 15000, stock: 9, minimo: 10, boton: true }, [mayorista, 'CI-60']);
    await articulo('203', 'Candado 40 mm', { costo: 4750, precio: 9500, stock: 0, minimo: 6, boton: true, barras: '7791234000203' }, [mayorista, 'CA-40']);
    await articulo('204', 'Cerrojo', { costo: 6000, precio: 12000, stock: 5, minimo: 8 }, [mayorista, 'CJ-10']);
    await articulo('301', 'Carcasa control de auto', { costo: 9000, precio: 18000, stock: 4, minimo: 3, boton: true }, [repuestos, 'RC-2210']);
    await articulo('302', 'Pila para control', { costo: 1500, precio: 3000, stock: 22, minimo: 10, boton: true }, [repuestos, 'CR-2032']);
    await articulo('303', 'Llave codificada', { costo: 17500, precio: 35000, stock: 3, minimo: 2 }, [repuestos, 'LC-0480']);
    await articulo('401', 'Service a domicilio', { tipo: 'Servicio', boton: true });
    await articulo('402', 'Reparación de cerradura', { tipo: 'Servicio', boton: true });
    await articulo('403', 'Apertura de puerta', { tipo: 'Servicio', boton: true });

    await sembrarVentas(c, art, admin, vendedor);
    await sembrarTrabajos(c, art, admin, vendedor);
    await sembrarOrdenes(c, art, admin, vendedor, mayorista, repuestos);

    await c.query(
      `INSERT INTO historial_precios (articulo_id, fecha, usuario_id, origen, costo_antes, costo_despues, precio_antes, precio_despues) VALUES
       ($1, now() - interval '22 days', $2, 'a mano', 4100, 4100, 8200, 8900),
       ($1, now() - interval '2 hours', $3, 'por Excel', 4450, 4750, 8900, 9500)`,
      [art['203'], vendedor, admin],
    );
    await c.query(
      `INSERT INTO registro (fecha, usuario_id, tipo, descripcion, antes, despues) VALUES
       (now() - interval '1 day 15 hours', $1, 'Roles', 'Asignó un rol a Vendedor de ejemplo', 'Sin rol', 'Vendedor'),
       (now() - interval '1 day 2 hours', $1, 'Stock', 'Corrigió el stock: Cerrojo', '7', '5'),
       (now() - interval '2 hours', $1, 'Precios', 'Importó la lista de Mayorista de cerrajería', NULL, '3 precios')`,
      [admin],
    );
  });
  console.log('Datos de ejemplo cargados. Entrá con admin@ejemplo.com o vendedor@ejemplo.com y la contraseña demo1234.');
}

// Momento local: hace `dias` días, a la hora indicada en minutos desde las 9.
const momento = (dias: number, minutos: number) =>
  dias === 0 ? `now() - interval '${(10 - minutos / 60).toFixed(2)} hours'` : `((current_date - ${dias}) + time '09:00' + interval '${minutos} minutes')::timestamptz`;

async function sembrarVentas(c: pg.PoolClient, art: Record<string, number>, admin: number, vendedor: number) {
  const medios = ['Efectivo', 'Transferencia', 'Tarjeta'];
  const precios: Record<string, number> = { '101': 3500, '102': 2500, '103': 2500, '104': 3000, '201': 28000, '202': 15000, '203': 9500, '301': 18000, '302': 3000, '402': 25000, '403': 40000 };
  const costos: Record<string, number> = { '101': 1750, '102': 1250, '103': 1250, '104': 1500, '201': 14000, '202': 7500, '203': 4750, '301': 9000, '302': 1500, '402': 0, '403': 0 };
  const stockDe: Record<string, string | null> = { '101': '501', '102': '502', '103': '503', '104': '504', '402': null, '403': null };
  const codigos = Object.keys(precios);
  const nombres: Record<string, string> = {};
  for (const cod of codigos) nombres[cod] = (await uno(c, 'SELECT nombre FROM articulos WHERE id = $1', [art[cod]]))!.nombre;
  let semilla = 7;
  const azar = (n: number) => {
    semilla = (semilla * 9301 + 49297) % 233280;
    return Math.floor((semilla / 233280) * n);
  };
  for (let dia = 13; dia >= 0; dia--) {
    const cantidadVentas = 3 + azar(5);
    for (let k = 0; k < cantidadVentas; k++) {
      const items: [string, number][] = [];
      const distintos = 1 + azar(2);
      for (let j = 0; j < distintos; j++) {
        const cod = codigos[azar(codigos.length)]!;
        if (!items.some(([x]) => x === cod)) items.push([cod, cod.startsWith('10') ? 1 + azar(3) : 1]);
      }
      const total = items.reduce((t, [cod, n]) => t + precios[cod]! * n, 0);
      const quien = azar(3) === 0 ? admin : vendedor;
      const v = await uno(c, `INSERT INTO ventas (usuario_id, total, fecha) VALUES ($1, $2, ${momento(dia, 20 + k * 70 + azar(40))}) RETURNING id, fecha`, [quien, total]);
      for (const [cod, n] of items) {
        const stock = cod in stockDe ? stockDe[cod] : cod;
        await c.query(
          `INSERT INTO venta_items (venta_id, articulo_id, descripcion, cantidad, precio, precio_lista, costo, stock_articulo_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [v!.id, art[cod], nombres[cod], n, precios[cod], cod.startsWith('40') ? null : precios[cod], costos[cod], stock ? art[stock] : null],
        );
      }
      await c.query('INSERT INTO pagos (venta_id, medio, monto, usuario_id, fecha) VALUES ($1, $2, $3, $4, $5)', [v!.id, medios[azar(3)], total, quien, v!.fecha]);
    }
  }
  // Una venta anulada y ítems vendidos sin estar en el catálogo.
  const anulada = await uno(c, `INSERT INTO ventas (usuario_id, total, fecha, anulada_en, anulada_por, motivo_anulacion)
    VALUES ($1, 28000, now() - interval '3 hours', now() - interval '2 hours', $2, 'El cliente la devolvió') RETURNING id, fecha`, [vendedor, admin]);
  await c.query(`INSERT INTO venta_items (venta_id, articulo_id, descripcion, cantidad, precio, precio_lista, costo, stock_articulo_id)
    VALUES ($1, $2, 'Cerradura de embutir', 1, 28000, 28000, 14000, $2)`, [anulada!.id, art['201']]);
  await c.query("INSERT INTO pagos (venta_id, medio, monto, usuario_id, fecha) VALUES ($1, 'Tarjeta', 28000, $2, $3)", [anulada!.id, vendedor, anulada!.fecha]);
  await c.query(
    `INSERT INTO registro (fecha, usuario_id, tipo, descripcion, antes, despues, entidad, entidad_id)
     VALUES (now() - interval '2 hours', $1, 'Ventas anuladas', 'Anuló una venta: El cliente la devolvió', '$28.000', 'Anulada', 'venta', $2)`,
    [admin, anulada!.id],
  );
  const noCargado = async (descripcion: string, cantidad: number, precio: number, fecha: string, quien: number) => {
    const v = await uno(c, `INSERT INTO ventas (usuario_id, total, fecha) VALUES ($1, $2, ${fecha}) RETURNING id, fecha`, [quien, cantidad * precio]);
    await c.query('INSERT INTO venta_items (venta_id, descripcion, cantidad, precio, no_cargado) VALUES ($1, $2, $3, $4, TRUE)', [v!.id, descripcion, cantidad, precio]);
    await c.query("INSERT INTO pagos (venta_id, medio, monto, usuario_id, fecha) VALUES ($1, 'Efectivo', $2, $3, $4)", [v!.id, cantidad * precio, quien, v!.fecha]);
  };
  await noCargado('cerradura para portón', 1, 32000, "now() - interval '1 hour'", vendedor);
  await noCargado('funda para llave', 2, 1500, "now() - interval '90 minutes'", vendedor);
  await noCargado('manija de aluminio', 1, 10000, momento(1, 540), admin);
}

async function sembrarTrabajos(c: pg.PoolClient, art: Record<string, number>, admin: number, vendedor: number) {
  const trabajo = async (d: { tipo: string; estado: string; resp: number; desc: string; cliente: string; tel?: string; dir?: string; dia: string; hora: string | null; presupuesto: number }) =>
    (await uno(
      c,
      `INSERT INTO trabajos (tipo, estado, responsable_id, descripcion, cliente, telefono, direccion, dia, hora, presupuesto, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, ${d.dia}, $8, $9, $10) RETURNING id`,
      [d.tipo, d.estado, d.resp, d.desc, d.cliente, d.tel ?? '', d.dir ?? '', d.hora, d.presupuesto, admin],
    ))!.id as number;
  const t1 = await trabajo({ tipo: 'A domicilio', estado: 'Pendiente', resp: admin, desc: 'Cambio de cerradura', cliente: 'Marta Gómez', tel: '11 4444-1234', dir: 'Av. Mitre 450', dia: 'current_date', hora: '15:00', presupuesto: 30000 });
  await c.query('INSERT INTO trabajo_productos (trabajo_id, articulo_id, cantidad) VALUES ($1, $2, 1)', [t1, art['201']]);
  await c.query("INSERT INTO pagos (trabajo_id, medio, monto, usuario_id, fecha) VALUES ($1, 'Efectivo', 10000, $2, now() - interval '1 day')", [t1, admin]);
  await trabajo({ tipo: 'A domicilio', estado: 'Pendiente', resp: vendedor, desc: 'Apertura de puerta', cliente: 'Luis Páez', tel: '11 4444-9876', dir: 'San Martín 1200, 3º B', dia: 'current_date + 1', hora: '10:00', presupuesto: 40000 });
  await trabajo({ tipo: 'En el local', estado: 'En curso', resp: admin, desc: 'Reparación de cerradura', cliente: 'Consorcio Belgrano 88', dia: 'current_date + 2', hora: null, presupuesto: 25000 });
  await trabajo({ tipo: 'En el local', estado: 'Listo', resp: vendedor, desc: 'Llave codificada', cliente: 'Taller Norte', tel: '11 4444-5555', dia: 'current_date', hora: null, presupuesto: 35000 });
  const t5 = await trabajo({ tipo: 'A domicilio', estado: 'Entregado', resp: admin, desc: 'Colocación de cerrojo', cliente: 'Ana Ruiz', dir: 'Rivadavia 310', dia: 'current_date - 1', hora: '17:30', presupuesto: 22000 });
  await c.query('INSERT INTO trabajo_productos (trabajo_id, articulo_id, cantidad) VALUES ($1, $2, 1)', [t5, art['204']]);
  await c.query("UPDATE trabajos SET entregado_en = now() - interval '1 day' WHERE id = $1", [t5]);
  await c.query("INSERT INTO pagos (trabajo_id, medio, monto, usuario_id, fecha) VALUES ($1, 'Transferencia', 22000, $2, now() - interval '1 day')", [t5, admin]);
}

async function sembrarOrdenes(c: pg.PoolClient, art: Record<string, number>, admin: number, vendedor: number, mayorista: number, repuestos: number) {
  const orden = async (prov: number, quien: number, dias: number, estado: string, items: [string, string, number, number, number][]) => {
    const o = await uno(
      c,
      `INSERT INTO ordenes (proveedor_id, creada_por, creada_en, estado, cerrada_en)
       VALUES ($1, $2, now() - make_interval(days => $3), $4, CASE WHEN $4 = 'PENDIENTE' THEN NULL ELSE now() - make_interval(days => $3 - 2) END)
       RETURNING id`,
      [prov, quien, dias, estado],
    );
    for (const [cod, codProv, pedida, recibida, costo] of items) {
      await c.query('INSERT INTO orden_items (orden_id, articulo_id, codigo, pedida, recibida, costo) VALUES ($1, $2, $3, $4, $5, $6)', [o!.id, art[cod], codProv, pedida, recibida, costo]);
    }
  };
  await orden(mayorista, vendedor, 13, 'RECIBIDA', [['201', 'CE-01', 4, 4, 14000], ['501', 'LV-DP', 50, 50, 600]]);
  await orden(mayorista, admin, 6, 'PENDIENTE', [['202', 'CI-60', 6, 0, 7500]]);
  await orden(repuestos, vendedor, 3, 'PENDIENTE', [['301', 'RC-2210', 4, 0, 9000], ['302', 'CR-2032', 10, 0, 1500], ['303', 'LC-0480', 4, 0, 17500]]);
}
