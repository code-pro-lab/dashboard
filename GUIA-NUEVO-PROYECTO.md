# Guía: armar el repo de un proyecto nuevo

Para que cada proyecto de CodePRO Lab se organice igual y aparezca bien en el [dashboard](https://code-pro-lab.github.io/dashboard/).

## Cómo se organiza

| En GitHub | Qué representa | Ejemplo |
|---|---|---|
| Milestone | Una versión del proyecto | `compalab-v1` |
| Issue con etiqueta `progress` | Un sprint | `21 dic – 15 ene (10 dias)` |
| Issue normal | Una tarea del equipo | `Front: login` |
| Tablero | El trabajo del sprint actual | Backlog, In progress, Done |

## Antes de empezar

Definí el nombre de la primera versión, cuántos sprints va a tener y las fechas de cada uno.

## Paso a paso

1. **Crear el repo** en la organización `code-pro-lab`, **público**.
2. **Agregar el topic** `codepro-lab-proyecto` (⚙️ junto a *About*). En el mismo lugar, escribir una descripción corta: es la que muestra el dashboard.
3. **Crear la etiqueta** `progress` (*Issues → Labels → New label*), con ese nombre exacto.
4. **Crear el milestone** de la versión (*Issues → Milestones → New milestone*), por ejemplo `proyecto-v1`.
5. **Crear un issue por sprint**, con:
   - título con las fechas: `21 dic – 15 ene (10 dias)`
   - etiqueta `progress`
   - el milestone de la versión
   - en la descripción, el objetivo del sprint
6. **Armar el tablero:** abrir el de CompaLab, elegir *⋯ → Make a copy*, ponerle el nombre del proyecto y ajustar las fechas de los sprints. Las columnas son Backlog, In progress y Done.
7. **Vincular el tablero al repo:** en el repo, *Projects → Link a project*.
8. **Cargar las tareas** del primer sprint: issues normales, con responsable, agregados al tablero y al sprint. No llevan la etiqueta `progress` ni hace falta asignarles el milestone.
9. **Opcional:** agregar un `proyecto.json` en la raíz, como `proyecto.ejemplo.json`, con el nombre visible y la fecha de inicio.

## Comprobar que quedó bien

En el repo `dashboard`: *Actions → Actualizar dashboard → Run workflow*. A los pocos minutos, el proyecto tiene que mostrar:

- [ ] su nombre en el selector
- [ ] "0 de N sprints", con la cantidad correcta
- [ ] un punto por sprint en la línea de tiempo
- [ ] las tareas del sprint en el tablero, con sus responsables

Si falta algo, la página muestra un aviso. Si no aparece el proyecto, revisar el topic y que el repo sea público.

## Durante el proyecto

- **Cada tarea** se mueve en el tablero: Backlog → In progress → Done.
- **Al cerrar un sprint,** cerrar su issue `progress`: ahí sube el avance. Las tareas sin terminar pasan al sprint siguiente.
- **Si un sprint cambia de fecha,** editar el título de su issue y las fechas del sprint en el tablero.
- **Si se agregan sprints,** el porcentaje baja porque hay más por hacer. Conviene avisarlo.

El dashboard se actualiza solo todos los días, cerca de las 06:00.
