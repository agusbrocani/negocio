// Arranca Vitest con la letra de la unidad en mayúscula. En Windows, si la carpeta se abre como c:\... (minúscula,
// como suele hacer la terminal de VS Code), Vitest carga dos copias de sí mismo y no corre ninguna prueba
// ("Vitest failed to find the runner"), o las corre pero mide 0% de cobertura. En macOS y Linux no cambia nada.
// Hay que pasarle la carpeta con --root: en Windows, process.chdir a la misma carpeta con otra mayúscula no la cambia.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const carpeta = process.cwd().replace(/^[a-z]:/, (unidad) => unidad.toUpperCase());
process.argv.push('--root', carpeta);
await import(pathToFileURL(join(carpeta, 'node_modules', 'vitest', 'vitest.mjs')).href);
