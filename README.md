# Dashboard de CodePRO Lab

Página pública que muestra el avance de los proyectos de la organización. Se actualiza sola una vez al día.

## Instalación (una sola vez)

1. **Crear el repo** `dashboard` en la organización `code-pro-lab`, público, y subir estos archivos.
2. **Crear el token.** En tu cuenta: *Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token*. Marcá los permisos `read:org` y `read:project`, sin fecha de vencimiento o con una larga, y copiá el token.
3. **Guardar el token.** En el repo `dashboard`: *Settings → Secrets and variables → Actions → New repository secret*. Nombre: `DASHBOARD_TOKEN`, valor: el token.
4. **Activar Pages.** En el repo `dashboard`: *Settings → Pages → Source: GitHub Actions*.
5. **Primera ejecución.** Pestaña *Actions → Actualizar dashboard → Run workflow*.

El dashboard queda en `https://code-pro-lab.github.io/dashboard/`.

## Cómo sumar un proyecto

Seguí la [guía para armar un proyecto nuevo](GUIA-NUEVO-PROYECTO.md). El proyecto aparece en la siguiente actualización diaria.

En lugar del topic, también se puede registrar el repo en `config-proyectos.json`, con su nombre, descripción y fecha de inicio.

## Modo pantalla

Para dejarlo fijo en un monitor, tocá **Modo pantalla** o abrí directamente:

- `https://code-pro-lab.github.io/dashboard/?pantalla` muestra los proyectos por turnos, un minuto cada uno.
- `https://code-pro-lab.github.io/dashboard/?pantalla#compalab` deja fijo un proyecto.

Entra todo en una sola vista y lo que no cabe se desplaza solo. Vuelve a leer los datos cada 10 minutos. Se sale con Esc.

## Cómo se calcula

- **Avance del sprint:** tareas en *Done* o cerradas sobre el total de tareas del sprint actual del tablero.
- **Avance de versiones:** tareas cerradas sobre el total de tareas asignadas a los milestones.
- **Proyección:** tareas cerradas por semana en las últimas 4 semanas; con ese ritmo se estima cuándo se terminan las tareas abiertas de cada versión.
- **Con atraso:** la fecha proyectada supera la fecha planificada del milestone.
- **Historial:** cada ejecución guarda la foto del día en `data/historial/`.
- **Fallas:** si un proyecto no se puede leer, se conservan sus últimos datos y se avisa en la página.
- **Cierres de sprint:** los issues con la etiqueta `progress` y un título como `21 dic – 15 ene (10 dias)` marcan sprints, no tareas. Si un milestone los tiene, su avance es sprints cerrados sobre el total y no se muestra proyección. La fecha final es la del último sprint, no la del milestone. Figura con atraso si un sprint vence sin cerrarse.
- **Alias:** en `config-proyectos.json`, `alias` une varias cuentas de una misma persona.
