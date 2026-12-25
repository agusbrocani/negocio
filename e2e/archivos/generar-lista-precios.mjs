// Genera lista-precios-proveedor.xlsx, la lista de precios de un proveedor que usa la prueba de Lista de Precios.
// Usa la librería xlsx que ya está instalada en el backend. Para rehacer el archivo, desde la raíz del repo:
//   node e2e/archivos/generar-lista-precios.mjs
//
// La prueba crea un proveedor nuevo y le asocia artículos con los códigos E2E-LP-001 a E2E-LP-004
// (los códigos de proveedor son únicos por proveedor, así que se pueden repetir en cada corrida).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as XLSX from '../../backend/node_modules/xlsx/xlsx.mjs';

const filas = [
  // Una fila de título antes del encabezado, como en muchas listas reales: la app busca el encabezado sola.
  ['Lista de precios mayorista - diciembre'],
  ['Código', 'Descripción', 'Precio neto'],
  ['E2E-LP-001', 'Cerradura de prueba A', 1200],
  ['E2E-LP-002', 'Cerradura de prueba B', '600'],
  ['E2E-LP-003', 'Repuesto sin precio de venta', '$ 400'],
  ['E2E-LP-004', 'Artículo sin costo en la lista', 'consultar'],
  ['NO-EXISTE-999', 'Artículo que no está en el catálogo', 999],
];

const libro = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(filas), 'Lista');
const destino = fileURLToPath(new URL('./lista-precios-proveedor.xlsx', import.meta.url));
writeFileSync(destino, XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }));
console.log(`Listo: ${destino}`);
