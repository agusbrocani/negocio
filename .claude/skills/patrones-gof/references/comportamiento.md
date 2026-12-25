# Patrones de comportamiento

## Índice

Chain of Responsibility, Command, Interpreter, Iterator, Mediator, Memento, Observer, State, Strategy, Template Method, Visitor.

## Chain of Responsibility

- **Cómo queda:** una clase abstracta o interfaz con la operación y una referencia `0..1` al siguiente. Cada uno resuelve o pasa el pedido.
- **GRASP:** Bajo Acoplamiento y Polimorfismo.
- **Cuesta:** un pedido puede llegar al final sin que nadie lo resuelva.
- **No:** si siempre se sabe quién lo resuelve.

## Command

- **Cómo queda:** una interfaz con `ejecutar`, y `deshacer` si hace falta. Cada acción es una clase que conoce a quién pedírselo y con qué datos.
- **GRASP:** Indirección y Alta Cohesión.
- **Cuesta:** una clase por acción.
- **No:** si la acción se ejecuta en el momento y nadie la guarda.

## Interpreter

- **Cómo queda:** una clase por cada regla del lenguaje, armadas como un árbol. Cada una sabe evaluarse.
- **GRASP:** Polimorfismo y Experto en Información.
- **Cuesta:** no crece bien si el lenguaje se complica.
- **No:** si ya hay una biblioteca que lo resuelve.

## Iterator

- **Cómo queda:** un objeto que sabe cuál sigue y si queda alguno. La colección lo entrega.
- **GRASP:** Alta Cohesión y Variaciones Protegidas.
- **Cuesta:** poco, porque casi todos los lenguajes ya lo traen.
- **No:** en un diagrama de diseño, salvo que el recorrido sea parte del problema.

## Mediator

- **Cómo queda:** un mediador que conoce a los participantes. Ellos sólo lo conocen a él.
- **GRASP:** Indirección y Bajo Acoplamiento.
- **Cuesta:** el mediador puede volverse una clase que hace de todo.
- **No:** si son pocos y se comunican en un solo sentido.

## Memento

- **Cómo queda:** el objeto crea una copia de su estado, que nadie más puede leer, y sabe volver a ella. Otro la guarda.
- **GRASP:** Experto en Información: sólo él conoce su interior.
- **Cuesta:** memoria, si se guarda seguido.
- **No:** si alcanza con guardar un historial de datos del negocio.

## Observer

- **Cómo queda:** una interfaz de observador. El observado tiene `0..*` y les avisa a todos cuando cambia.
- **GRASP:** Bajo Acoplamiento y Variaciones Protegidas.
- **Cuesta:** no se ve fácil qué provoca un cambio.
- **No:** si hay un único interesado y es fijo. Una llamada directa es más clara.

## State

- **Cómo queda:** una clase abstracta de estado con las operaciones que cambian, y una subclase por estado. El objeto tiene uno actual y le delega. La base rechaza cada operación, cada subclase redefine sólo las que acepta, y devuelve el estado que sigue para que el objeto lo guarde. Si varios estados comparten operaciones, una abstracta intermedia los agrupa.
- **GRASP:** Polimorfismo y Alta Cohesión.
- **Cuesta:** una clase por estado, y el recorrido entre estados queda repartido.
- **No:** si el estado sólo se consulta o tiene pocas reglas. Alcanza con una enumeración.

## Strategy

- **Cómo queda:** una interfaz con la operación y una clase por forma de calcular. Quien la usa tiene una y le delega.
- **GRASP:** Polimorfismo y Variaciones Protegidas.
- **Cuesta:** alguien tiene que saber cuál elegir.
- **No:** si sólo cambia un valor, si son pocas y casi no cambian, o si la variante es parte de lo que el objeto es. En ese caso alcanza con subclases.

## Template Method

- **Cómo queda:** la clase base tiene la operación con los pasos en orden, y las subclases completan los que son abstractos.
- **GRASP:** Polimorfismo.
- **Cuesta:** ata a la herencia, y a que todos sigan los mismos pasos.
- **No:** si los pasos cambian mientras el sistema corre.

## Visitor

- **Cómo queda:** una interfaz con una operación por cada clase visitada, y una clase por operación nueva. Los visitados tienen `aceptar`.
- **GRASP:** Alta Cohesión, a costa de Experto: la operación sale de la clase que tiene los datos.
- **Cuesta:** agregar una clase visitada obliga a tocar todos los visitantes.
- **No:** si las clases cambian seguido. Es de los más difíciles de seguir.
