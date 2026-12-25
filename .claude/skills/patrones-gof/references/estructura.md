# Patrones de estructura

Cómo se arman las clases para que una parte pueda cambiar sin las demás.

## Adapter

- **Cómo queda:** una interfaz con lo que el sistema necesita, y un `Adaptador` por proveedor que la implementa y traduce.
- **GRASP:** Indirección, Variaciones Protegidas y Polimorfismo.
- **Cuesta:** una clase por proveedor.
- **No:** si lo hace el propio sistema, o si la interfaz del tercero ya sirve y no va a cambiar.

## Bridge

- **Cómo queda:** dos jerarquías separadas, por ejemplo tipos de reporte y formatos. La primera tiene una referencia a la segunda y le delega.
- **GRASP:** Variaciones Protegidas y Bajo Acoplamiento.
- **Cuesta:** más difícil de seguir. Se decide al diseñar, no después.
- **No:** si sólo cambia una de las dos cosas.

## Composite

- **Cómo queda:** una clase abstracta o interfaz común, de la que salen el elemento y el grupo. El grupo contiene `0..*` del tipo común y resuelve recorriéndolos.
- **GRASP:** Polimorfismo y Experto en Información.
- **Cuesta:** es difícil impedir que un grupo contenga algo que no debería.
- **No:** si el grupo no se usa en el lugar de un elemento. Es una composición común.

## Decorator

- **Cómo queda:** el decorador implementa la misma interfaz que lo decorado, contiene uno y suma lo suyo antes o después de delegar.
- **GRASP:** Polimorfismo y Alta Cohesión: cada extra, en su clase.
- **Cuesta:** muchos objetos chicos, y el orden puede importar.
- **No:** si los extras son sólo datos, como adicionales con un precio. Alcanza con una lista.

## Facade

- **Cómo queda:** una clase con las pocas operaciones que se necesitan, que delega en el subsistema. El subsistema no la conoce.
- **GRASP:** Indirección y Bajo Acoplamiento.
- **Cuesta:** puede crecer hasta hacer de todo.
- **No:** si es un controlador. El controlador recibe eventos de afuera; una fachada simplifica algo de adentro.

## Flyweight

- **Cómo queda:** los datos que se repiten van en un objeto compartido y sin cambios. Lo propio de cada caso se le pasa por parámetro, y una fábrica entrega los compartidos.
- **GRASP:** Fabricación Pura.
- **Cuesta:** complica el diseño por una razón técnica, no del problema.
- **No:** sin un problema de memoria comprobado.

## Proxy

- **Cómo queda:** implementa la misma interfaz que el objeto real, lo conoce, y decide cuándo o si le pasa el pedido.
- **GRASP:** Indirección y Variaciones Protegidas.
- **Cuesta:** un paso más en cada pedido, que no se ve desde afuera.
- **No:** si el control es una regla del dominio. Va en el experto.
