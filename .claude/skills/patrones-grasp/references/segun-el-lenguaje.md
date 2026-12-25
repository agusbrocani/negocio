# Según el lenguaje

El diseño se decide primero sin lenguaje. Después se ajusta cómo se expresa, sin cambiar quién es responsable de qué.

| | Java | C# | TypeScript | Python |
| --- | --- | --- | --- | --- |
| Heredar de varias clases | No | No | No | Sí, pero conviene evitarlo |
| Contrato sin código | `interface` | `interface` | `interface` | `Protocol`, o `ABC` con todo abstracto |
| Base con código común | `abstract class` | `abstract class` | `abstract class` | `ABC` |
| Cumplir un contrato | Hay que declararlo | Hay que declararlo | Alcanza con tener la misma forma | Con `Protocol`, alcanza con tener la misma forma |
| Una sola operación que varía | Interfaz funcional, con lambda | Delegado, como `Func` | Función | Función |

- **Donde no hay herencia múltiple**, la clase base es una sola: gastarla sólo si de verdad es un "es un". Lo demás, con interfaces.
- **Código por defecto en una interfaz** (Java, C#): sirve para agregar una operación sin romper a quien ya la implementa. No guarda estado, así que no reemplaza a una clase abstracta.
- **TypeScript:** las interfaces no existen al ejecutar. Si hay que preguntar por el tipo en ese momento, usar una clase.
- **Python:** no crear un contrato para una única implementación. El lenguaje no lo exige.
- **Enumeraciones:** en Java pueden tener comportamiento. En los demás, conviene dejarlas como valores.

En otro lenguaje, responder lo mismo antes de decidir: si permite heredar de varias clases, si tiene interfaces y si las funciones se pueden pasar como valor.
