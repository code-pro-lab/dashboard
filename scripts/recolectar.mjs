// Recolecta datos de los repos de la organización y genera los JSON del dashboard.
// Se ejecuta una vez al día desde GitHub Actions. Requiere Node 20 (sin dependencias).

import { mkdir, readFile, writeFile } from 'node:fs/promises';

const ORG = process.env.ORG || 'code-pro-lab';
const TOPIC = process.env.TOPIC || 'codepro-lab-proyecto';
const TOKEN = process.env.GH_TOKEN;
const ETIQUETA_SPRINT = 'progress'; // issues que marcan el cierre de un sprint, no son tareas
const DIAS = 24 * 60 * 60 * 1000;

if (!TOKEN) {
  console.error('Falta GH_TOKEN. Guardá el token como secret DASHBOARD_TOKEN en el repo.');
  process.exit(1);
}

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors, null, 2));
  return json.data;
}

// Recorre todas las páginas de una conexión GraphQL.
async function paginar(query, variables, obtener) {
  const nodos = [];
  let cursor = null;
  do {
    const data = await gql(query, { ...variables, cursor });
    const conexion = obtener(data);
    if (!conexion) break;
    nodos.push(...conexion.nodes.filter(Boolean));
    cursor = conexion.pageInfo.hasNextPage ? conexion.pageInfo.endCursor : null;
  } while (cursor);
  return nodos;
}

const Q_REPOS = `query($org:String!,$cursor:String){ organization(login:$org){
  repositories(first:50, after:$cursor){ pageInfo{hasNextPage endCursor}
    nodes{ name description url createdAt isArchived
      repositoryTopics(first:20){ nodes{ topic{ name } } } } } } }`;

const Q_META = `query($org:String!,$repo:String!){ repository(owner:$org, name:$repo){
  object(expression:"HEAD:proyecto.json"){ ... on Blob { text } }
  milestones(first:30, orderBy:{field:DUE_DATE, direction:ASC}){
    nodes{ title description dueOn state createdAt closedAt url } }
} }`;

// El tablero se consulta aparte: necesita el permiso read:project y no debe frenar el resto.
const Q_TABLERO = `query($org:String!,$repo:String!){ repository(owner:$org, name:$repo){
  projectsV2(first:1){ nodes{ id title url
    fields(first:30){ nodes{ ... on ProjectV2IterationField { name
      configuration{ iterations{ id title startDate duration }
                     completedIterations{ id title startDate duration } } } } } } } } }`;

const Q_ISSUES = `query($org:String!,$repo:String!,$cursor:String){ repository(owner:$org, name:$repo){
  issues(first:100, after:$cursor){ pageInfo{hasNextPage endCursor}
    nodes{ number title state createdAt closedAt url
      labels(first:10){ nodes{ name } }
      assignees(first:5){ nodes{ login } }
      milestone{ title } } } } }`;

const Q_PRS = `query($org:String!,$repo:String!,$cursor:String){ repository(owner:$org, name:$repo){
  pullRequests(first:100, after:$cursor){ pageInfo{hasNextPage endCursor}
    nodes{ number title state createdAt mergedAt url author{ login }
      reviews(first:30){ nodes{ author{ login } } } } } } }`;

const Q_ITEMS = `query($id:ID!,$cursor:String){ node(id:$id){ ... on ProjectV2 {
  items(first:100, after:$cursor){ pageInfo{hasNextPage endCursor}
    nodes{
      content{ ... on Issue { number title url state assignees(first:5){ nodes{ login } } } ... on PullRequest { number title url state } ... on DraftIssue { title } }
      fieldValues(first:20){ nodes{
        ... on ProjectV2ItemFieldSingleSelectValue { name field{ ... on ProjectV2FieldCommon { name } } }
        ... on ProjectV2ItemFieldIterationValue { iterationId field{ ... on ProjectV2FieldCommon { name } } } } } } } } } }`;

const fechaISO = (d) => new Date(d).toISOString().slice(0, 10);
const sumarDias = (fecha, dias) => new Date(new Date(fecha).getTime() + dias * DIAS);

// Fecha de cierre a partir de un título como "21 dic – 15 ene (10 dias)".
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function finDelTitulo(titulo, creado) {
  const m = titulo.toLowerCase().match(/[–—-]\s*(\d{1,2})\s+([a-z]{3})/);
  const mes = m ? MESES.indexOf(m[2]) : -1;
  if (mes < 0) return null;
  const base = new Date(creado);
  const fin = new Date(Date.UTC(base.getUTCFullYear(), mes, Number(m[1])));
  if (fin < sumarDias(base, -31)) fin.setUTCFullYear(fin.getUTCFullYear() + 1);
  return fechaISO(fin);
}

function lunesDe(fecha) {
  const d = new Date(fecha);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}

async function recolectarRepo(repo, hoy, base = {}) {
  const avisos = [];
  const vars = { org: ORG, repo: repo.name };
  const meta = (await gql(Q_META, vars)).repository;
  const todos = await paginar(Q_ISSUES, vars, (d) => d.repository.issues);
  const esCierre = (i) => i.labels.nodes.some((l) => l.name === ETIQUETA_SPRINT);
  const cierres = todos.filter(esCierre);
  const issues = todos.filter((i) => !esCierre(i));
  const numerosCierre = new Set(cierres.map((i) => i.number));
  const prs = await paginar(Q_PRS, vars, (d) => d.repository.pullRequests);

  // proyecto.json del repo (opcional) tiene prioridad sobre config-proyectos.json.
  let config = base;
  try { if (meta.object) config = { ...base, ...JSON.parse(meta.object.text) }; }
  catch { console.warn(`proyecto.json de ${repo.name} no es un JSON válido; se ignora.`); }

  // "alias" une las cuentas de una misma persona.
  const quien = (login) => config.alias?.[login] || login;

  // Velocidad: issues cerrados por semana en las últimas 4 semanas.
  const hace28 = sumarDias(hoy, -28);
  const cerradosRecientes = issues.filter((i) => i.closedAt && new Date(i.closedAt) >= hace28).length;
  const velocidad = cerradosRecientes / 4;

  // Milestones: avance, fecha planificada y fecha proyectada según la velocidad.
  const milestones = meta.milestones.nodes.map((m) => {
    // Si el milestone tiene cierres de sprint, el avance se mide en sprints; si no, en tareas.
    const sprints = cierres.filter((i) => i.milestone?.title === m.title)
      .map((i) => ({ titulo: i.title, url: i.url, fin: finDelTitulo(i.title, i.createdAt), cerrado: i.state === 'CLOSED' }))
      .sort((a, b) => (a.fin || '9').localeCompare(b.fin || '9'));
    const porSprints = sprints.length > 0;
    // La fecha final es la del último sprint; si no hay sprints, la del milestone.
    const planificado = sprints.map((s) => s.fin).filter(Boolean).at(-1) || (m.dueOn ? fechaISO(m.dueOn) : null);
    const propios = todos.filter((i) => i.milestone?.title === m.title && esCierre(i) === porSprints);
    const cerrados = propios.filter((i) => i.state === 'CLOSED').length;
    const abiertos = propios.length - cerrados;
    let proyectado = null;
    if (propios.length && abiertos === 0) proyectado = fechaISO(m.closedAt || hoy);
    else if (!porSprints && propios.length && velocidad > 0) proyectado = fechaISO(sumarDias(hoy, Math.ceil((abiertos / velocidad) * 7)));
    let estado = 'sin-datos';
    if (propios.length && abiertos === 0) estado = 'completo';
    else if (porSprints) {
      const vencido = sprints.some((s) => !s.cerrado && s.fin && s.fin < fechaISO(hoy));
      estado = vencido ? 'atrasado' : 'en-tiempo';
    } else if (m.dueOn && proyectado) estado = proyectado > fechaISO(m.dueOn) ? 'atrasado' : 'en-tiempo';
    else if (m.dueOn && fechaISO(m.dueOn) < fechaISO(hoy) && abiertos > 0) estado = 'atrasado';
    return {
      titulo: m.title,
      descripcion: m.description || '',
      url: m.url,
      planificado,
      proyectado,
      unidad: porSprints ? 'sprints' : 'tareas',
      sprints,
      total: propios.length,
      cerrados,
      progreso: propios.length ? Math.round((cerrados / propios.length) * 100) : 0,
      estado,
    };
  });

  // Sprint actual desde el campo de iteración del Project.
  let sprint = null;
  let project = null;
  try {
    project = (await gql(Q_TABLERO, vars)).repository.projectsV2.nodes.find(Boolean) || null;
    if (project) {
      const campo = project.fields.nodes.find((f) => f && f.configuration);
      const iteraciones = campo
        ? [...campo.configuration.iterations, ...campo.configuration.completedIterations]
        : [];
      const actual = iteraciones.find((it) => {
        const inicio = new Date(it.startDate);
        return inicio <= hoy && hoy < sumarDias(inicio, it.duration);
      });
      if (actual) {
        const items = await paginar(Q_ITEMS, { id: project.id }, (d) => d.node.items);
        const tareas = items
          .filter((it) => it.fieldValues.nodes.some((v) => v?.iterationId === actual.id) && !numerosCierre.has(it.content?.number))
          .map((it) => {
            const estado = it.fieldValues.nodes.find((v) => v?.field?.name === 'Status')?.name || 'Sin estado';
            return { titulo: it.content?.title || '(sin título)', numero: it.content?.number || null, url: it.content?.url || null, responsables: [...new Set((it.content?.assignees?.nodes || []).map((a) => quien(a.login)))], estado, hecha: estado === 'Done' || ['CLOSED', 'MERGED'].includes(it.content?.state) };
          });
        const hechas = tareas.filter((t) => t.hecha).length;
        sprint = {
          titulo: actual.title,
          inicio: actual.startDate,
          fin: fechaISO(sumarDias(actual.startDate, actual.duration - 1)),
          total: tareas.length,
          hechas,
          progreso: tareas.length ? Math.round((hechas / tareas.length) * 100) : 0,
          tareas,
        };
      }
    }
    if (!project) avisos.push('El repositorio no tiene un tablero vinculado, por eso no se muestra el sprint.');
  } catch (e) {
    console.warn(`::warning::No se pudo leer el tablero de ${repo.name}. Revisá que el token tenga read:project. ${e.message.replace(/\s+/g, ' ')}`);
    avisos.push('No se pudo leer el tablero, por eso no se muestra el sprint.');
  }

  // Contribuciones por persona (sin ranking: se ordena alfabéticamente en la página).
  const equipo = {};
  const persona = (login) => (equipo[login] ??= { issuesCerrados: 0, prsFusionados: 0, revisiones: 0 });
  for (const i of issues) if (i.state === 'CLOSED') for (const a of i.assignees.nodes) persona(quien(a.login)).issuesCerrados++;
  for (const p of prs) {
    if (p.state === 'MERGED' && p.author) persona(quien(p.author.login)).prsFusionados++;
    const revisores = new Set(p.reviews.nodes.map((r) => r.author && quien(r.author.login)).filter((l) => l && l !== (p.author && quien(p.author.login))));
    for (const l of revisores) persona(l).revisiones++;
  }

  // Actividad de las últimas 8 semanas.
  const semanaActual = lunesDe(hoy);
  const actividad = Array.from({ length: 8 }, (_, k) => {
    const inicio = sumarDias(semanaActual, -7 * (7 - k));
    const fin = sumarDias(inicio, 7);
    const enRango = (f) => f && new Date(f) >= inicio && new Date(f) < fin;
    return {
      semana: fechaISO(inicio),
      issuesCerrados: issues.filter((i) => enRango(i.closedAt)).length,
      prsFusionados: prs.filter((p) => enRango(p.mergedAt)).length,
    };
  });

  const fusionados = prs.filter((p) => p.mergedAt);
  const horasMerge = fusionados.length
    ? Math.round(fusionados.reduce((s, p) => s + (new Date(p.mergedAt) - new Date(p.createdAt)), 0) / fusionados.length / 36e5)
    : null;

  const abiertas = milestones.filter((m) => m.estado !== 'completo');
  const fechasPlan = milestones.map((m) => m.planificado).filter(Boolean).sort();
  const fechasProy = milestones.map((m) => m.proyectado).filter(Boolean).sort();
  const totalMs = milestones.reduce((s, m) => s + m.total, 0);
  const cerradosMs = milestones.reduce((s, m) => s + m.cerrados, 0);

  if (!milestones.length) avisos.push('Falta crear los milestones para medir el avance de las versiones.');
  else if (!totalMs) avisos.push('Los milestones todavía no tienen tareas asignadas.');

  let estado = 'sin-datos';
  if (milestones.length && abiertas.length === 0) estado = 'completo';
  else if (abiertas.some((m) => m.estado === 'atrasado')) estado = 'atrasado';
  else if (abiertas.some((m) => m.estado === 'en-tiempo')) estado = 'en-tiempo';

  return {
    repo: repo.name,
    nombre: config.nombre || repo.name,
    descripcion: config.descripcion || repo.description || '',
    equipoDeclarado: config.equipo || [],
    url: repo.url,
    project: project ? { titulo: project.title, url: project.url } : null,
    inicio: config.fechaInicio || fechaISO(repo.createdAt),
    finPlanificado: fechasPlan.at(-1) || null,
    finProyectado: fechasProy.at(-1) || null,
    estado,
    avisos,
    progreso: totalMs ? Math.round((cerradosMs / totalMs) * 100) : 0,
    resumen: {
      issuesAbiertos: issues.filter((i) => i.state === 'OPEN').length,
      issuesCerrados: issues.filter((i) => i.state === 'CLOSED').length,
      prsAbiertos: prs.filter((p) => p.state === 'OPEN').length,
      prsFusionados: fusionados.length,
      horasPromedioMerge: horasMerge,
      velocidadSemanal: Math.round(velocidad * 10) / 10,
    },
    milestones,
    sprint,
    equipo,
    actividad,
  };
}

async function guardarHistorial(proyecto, hoy) {
  const ruta = `data/historial/${proyecto.repo}.json`;
  let historial = [];
  try { historial = JSON.parse(await readFile(ruta, 'utf8')); } catch {}
  const fecha = fechaISO(hoy);
  historial = historial.filter((h) => h.fecha !== fecha);
  historial.push({
    fecha,
    progreso: proyecto.progreso,
    issuesAbiertos: proyecto.resumen.issuesAbiertos,
    issuesCerrados: proyecto.resumen.issuesCerrados,
  });
  await writeFile(ruta, JSON.stringify(historial, null, 2));
  return historial;
}

async function main() {
  const hoy = new Date();
  await mkdir('data/proyectos', { recursive: true });
  await mkdir('data/historial', { recursive: true });

  // Un repo se incluye si tiene el topic o si figura en config-proyectos.json.
  const config = JSON.parse(await readFile('config-proyectos.json', 'utf8'));
  const repos = (await paginar(Q_REPOS, { org: ORG }, (d) => d.organization.repositories))
    .filter((r) => !r.isArchived && (Object.hasOwn(config, r.name) || r.repositoryTopics.nodes.some((t) => t.topic.name === TOPIC)));
  console.log(`Proyectos: ${repos.map((r) => r.name).join(', ') || 'ninguno'}`);

  const indice = [];
  for (const repo of repos) {
    const ruta = `data/proyectos/${repo.name}.json`;
    let proyecto;
    try {
      proyecto = await recolectarRepo(repo, hoy, config[repo.name]);
      proyecto.actualizado = hoy.toISOString();
      proyecto.historial = await guardarHistorial(proyecto, hoy);
    } catch (e) {
      // Si un proyecto falla, se conservan sus últimos datos y los demás siguen.
      console.warn(`::warning::No se pudo actualizar ${repo.name}. ${e.message.replace(/\s+/g, ' ')}`);
      try { proyecto = JSON.parse(await readFile(ruta, 'utf8')); } catch { continue; }
      proyecto.desactualizado = true;
    }
    await writeFile(ruta, JSON.stringify(proyecto, null, 2));
    const { repo: r, nombre, descripcion, url, inicio, finPlanificado, finProyectado, estado, progreso, desactualizado } = proyecto;
    const s = proyecto.sprint;
    indice.push({
      repo: r, nombre, descripcion, url, inicio, finPlanificado, finProyectado, estado, progreso, desactualizado,
      conVersiones: proyecto.milestones.some((m) => m.total),
      sprint: s && { titulo: s.titulo, fin: s.fin, total: s.total, hechas: s.hechas, progreso: s.progreso },
    });
  }

  await writeFile('data/proyectos.json', JSON.stringify({ org: ORG, actualizado: hoy.toISOString(), proyectos: indice }, null, 2));
  console.log(`Listo: ${indice.length} proyecto(s) actualizados.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
