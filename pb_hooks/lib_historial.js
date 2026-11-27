/// <reference path="../pb_data/types.d.ts" />

/**
 * Lógica del historial de cambios (la usa historial.pb.js).
 *
 * Cada línea del historial dice: quién, qué hizo (crear / editar / borrar /
 * ingreso), en qué sección, sobre qué paciente, una frase para leer rápido y,
 * en los cambios, el detalle campo por campo (antes → después).
 *
 * Nunca se anotan contraseñas ni nada del mecanismo de ingreso: solo que la
 * contraseña se cambió.
 */

// Campos que no se anotan nunca.
const OCULTOS = {
  id: 1, password: 1, tokenKey: 1, created: 1, updated: 1,
  emailVisibility: 1, verified: 1, debe_cambiar_clave: 1,
};

const MAX_TEXTO = 300;
const MAX_CAMPOS = 60;

function recortar(v) {
  if (v === null || v === undefined) return "";
  let t = typeof v === "string" ? v : JSON.stringify(v);
  if (t === undefined || t === null) t = "";
  return t.length > MAX_TEXTO ? t.slice(0, MAX_TEXTO) + "…" : t;
}

/** Lee un campo json como objeto de JavaScript. */
function leerJson(registro, nombre) {
  try {
    const crudo = toString(registro.get(nombre));
    if (!crudo) return null;
    return JSON.parse(crudo);
  } catch (_) {
    return null;
  }
}

/** Valor de un campo, listo para comparar y mostrar. */
function valor(app, registro, campo) {
  const nombre = campo.name;
  const tipo = campo.type();
  if (tipo === "json") return leerJson(registro, nombre);
  if (tipo === "relation") return nombreDeRelacion(app, campo, registro.getString(nombre));
  if (tipo === "file") return registro.getString(nombre);
  if (tipo === "bool") return registro.getBool(nombre) ? "Sí" : "No";
  return registro.getString(nombre);
}

/** Para una relación, el nombre de lo apuntado en vez del código interno. */
function nombreDeRelacion(app, campo, id) {
  if (!id) return "";
  try {
    const destino = app.findRecordById(campo.collectionId, id);
    const coleccion = destino.collection().name;
    if (coleccion === "pacientes") {
      return `${destino.getString("apellido")}, ${destino.getString("nombre")}`;
    }
    if (coleccion === "equipo") return destino.getString("nombre");
    return id;
  } catch (_) {
    return id;
  }
}

function iguales(a, b) {
  return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
}

/**
 * Qué cambió entre lo que había y lo que queda. Los campos json (historia,
 * evaluación) se comparan pregunta por pregunta: "respuestas.motivo".
 */
function diferencias(registro) {
  const app = $app;
  const antes = registro.original();
  const cambios = {};
  let cuenta = 0;

  const anotar = (clave, a, d) => {
    if (cuenta >= MAX_CAMPOS) return;
    cambios[clave] = { antes: recortar(a), despues: recortar(d) };
    cuenta++;
  };

  for (const campo of registro.collection().fields) {
    const nombre = campo.name;
    if (OCULTOS[nombre] || campo.hidden) continue;

    const a = valor(app, antes, campo);
    const d = valor(app, registro, campo);
    if (iguales(a, d)) continue;

    if (campo.type() === "json" && a && d && typeof a === "object" && typeof d === "object"
        && !Array.isArray(a) && !Array.isArray(d)) {
      const claves = {};
      for (const k in a) claves[k] = 1;
      for (const k in d) claves[k] = 1;
      for (const k in claves) {
        if (!iguales(a[k], d[k])) anotar(`${nombre}.${k}`, a[k], d[k]);
      }
    } else {
      anotar(nombre, a, d);
    }
  }
  return cambios;
}

/* ───────── Frases ───────── */

function pesos(n) {
  const entero = Math.round(Number(n) || 0);
  return "$ " + String(entero).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** "2026-11-28 15:00:00.000Z" → "28/11 15:00" (hora del consultorio, tal cual). */
function diaHora(v) {
  const t = String(v || "");
  if (t.length < 16) return "";
  return `${t.slice(8, 10)}/${t.slice(5, 7)} ${t.slice(11, 16)}`;
}

const TOMAS = {
  frontal: "Frontal", superior: "Superior", vertex: "Vertex",
  temporal_derecha: "Temporal derecha", temporal_izquierda: "Temporal izquierda",
  occipital: "Occipital", donante: "Zona donante", detalle: "Detalle", otra: "Otra",
};

function resumen(seccion, accion, r, cuerpo) {
  const verbo = { crear: 0, editar: 1, borrar: 2 }[accion];
  const elegir = (tres) => tres[verbo] || "";

  switch (seccion) {
    case "pacientes":
      return elegir(["Dio de alta al paciente", "Editó los datos del paciente", "Borró al paciente"]);
    case "historias":
      return elegir(["Empezó la historia clínica", "Editó la historia clínica", "Borró la historia clínica"]);
    case "evaluaciones": {
      const tipo = r.getString("tipo").replace(/_/g, " ");
      const que = tipo ? ` (${tipo})` : "";
      return elegir([`Cargó una evaluación${que}`, `Editó una evaluación${que}`, `Borró una evaluación${que}`]);
    }
    case "fotos": {
      const toma = r.getString("toma") === "otra" && r.getString("toma_otra")
        ? r.getString("toma_otra")
        : TOMAS[r.getString("toma")] || "";
      const que = toma ? ` (${toma})` : "";
      return elegir([`Subió una foto${que}`, `Cambió los datos de una foto${que}`, `Borró una foto${que}`]);
    }
    case "marcados":
      return elegir(["Hizo un marcado sobre una foto", "Editó un marcado", "Borró un marcado"]);
    case "turnos": {
      const cuando = diaHora(r.getString("inicio"));
      const que = cuando ? ` del ${cuando}` : "";
      return elegir([`Dio un turno para el ${cuando}`.trim(), `Cambió el turno${que}`, `Borró el turno${que}`]);
    }
    case "movimientos": {
      const ingreso = r.getString("tipo") === "ingreso";
      const que = `${ingreso ? "cobro" : "gasto"} de ${pesos(r.getFloat("monto"))}`;
      const concepto = r.getString("concepto") ? ` — ${r.getString("concepto")}` : "";
      return elegir([`Registró un ${que}${concepto}`, `Editó un ${que}${concepto}`, `Borró un ${que}${concepto}`]);
    }
    case "equipo": {
      const nombre = r.getString("nombre");
      if (accion === "editar" && cuerpo && cuerpo.password) {
        return `Cambió el usuario de ${nombre} (con contraseña nueva)`;
      }
      return elegir([`Creó el usuario de ${nombre}`, `Cambió el usuario de ${nombre}`, `Borró el usuario de ${nombre}`]);
    }
  }
  return elegir(["Creó un registro", "Editó un registro", "Borró un registro"]);
}

/* ───────── Armar y guardar ───────── */

function autor(e) {
  const a = e.auth;
  if (!a) return { id: "", nombre: "Sin sesión" };
  if (a.collection().name !== "equipo") return { id: "", nombre: "Soporte (panel técnico)" };
  return { id: a.id, nombre: a.getString("nombre") };
}

function pacienteDe(app, seccion, r) {
  if (seccion === "pacientes") {
    return { id: r.id, nombre: `${r.getString("apellido")}, ${r.getString("nombre")}` };
  }
  let id = "";
  try {
    id = r.getString("paciente");
  } catch (_) {
    id = "";
  }
  if (!id) {
    // Turno dado a alguien que todavía no es paciente.
    let libre = "";
    try {
      libre = r.getString("nombre_libre");
    } catch (_) {
      libre = "";
    }
    return { id: "", nombre: libre };
  }
  try {
    const p = app.findRecordById("pacientes", id);
    return { id, nombre: `${p.getString("apellido")}, ${p.getString("nombre")}` };
  } catch (_) {
    return { id, nombre: "" };
  }
}

function cuerpoDe(e) {
  try {
    return e.requestInfo().body || {};
  } catch (_) {
    return {};
  }
}

/** Arma la línea (sin guardarla). */
function preparar(e, accion, cambios) {
  const r = e.record;
  const seccion = r.collection().name;
  const cuerpo = cuerpoDe(e);
  const quien = autor(e);
  const paciente = pacienteDe(e.app, seccion, r);

  let detalle = cambios;
  if (seccion === "equipo" && accion === "editar" && cuerpo.password) {
    detalle = detalle || {};
    detalle.contraseña = { antes: "", despues: "(se cambió)" };
  }

  return {
    quien: quien.id,
    quien_nombre: quien.nombre,
    accion,
    seccion,
    registro: r.id,
    paciente: paciente.id,
    paciente_nombre: paciente.nombre,
    resumen: resumen(seccion, accion, r, cuerpo),
    cambios: detalle || null,
  };
}

function guardar(app, datos) {
  const coleccion = app.findCollectionByNameOrId("historial");
  const linea = new Record(coleccion);
  for (const k in datos) {
    if (datos[k] === null || datos[k] === undefined) continue;
    linea.set(k, datos[k]);
  }
  app.save(linea);
}

function anotar(e, accion, cambios) {
  guardar(e.app, preparar(e, accion, cambios));
}

function anotarIngreso(e) {
  const r = e.record;
  if (!r) return;
  guardar(e.app, {
    quien: r.id,
    quien_nombre: r.getString("nombre"),
    accion: "ingreso",
    seccion: "equipo",
    registro: r.id,
    resumen: "Entró al sistema",
  });
}

module.exports = { diferencias, preparar, guardar, anotar, anotarIngreso };
