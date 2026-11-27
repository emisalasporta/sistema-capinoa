/// <reference path="../pb_data/types.d.ts" />

/**
 * Historial de cambios.
 *
 * Todo lo que alguien da de alta, cambia o borra desde el sistema, y cada vez
 * que alguien entra, queda anotado en la collection `historial`. Lo ve solo el
 * administrador (pantalla /historial/).
 *
 * Se engancha a los pedidos que llegan desde el sistema ("Request"), no a los
 * guardados internos: así cada línea tiene un autor. La lógica vive en
 * lib_historial.js. Si anotar falla, el cambio del usuario igual se hace: el
 * historial nunca puede trabar el trabajo del consultorio.
 */
const SECCIONES_CON_HISTORIAL = [
  "pacientes", "historias", "evaluaciones", "fotos",
  "marcados", "turnos", "movimientos", "equipo",
];

onRecordCreateRequest((e) => {
  e.next();
  try {
    require(`${__hooks}/lib_historial.js`).anotar(e, "crear", null);
  } catch (err) {
    console.log("[historial] no se pudo anotar un alta — " + err);
  }
}, ...SECCIONES_CON_HISTORIAL);

onRecordUpdateRequest((e) => {
  // Antes de guardar: qué había y qué queda (el registro ya trae lo nuevo).
  let cambios = null;
  try {
    cambios = require(`${__hooks}/lib_historial.js`).diferencias(e.record);
  } catch (err) {
    console.log("[historial] no se pudieron calcular los cambios — " + err);
  }
  e.next();
  try {
    if (cambios === null || Object.keys(cambios).length) {
      require(`${__hooks}/lib_historial.js`).anotar(e, "editar", cambios);
    }
  } catch (err) {
    console.log("[historial] no se pudo anotar un cambio — " + err);
  }
}, ...SECCIONES_CON_HISTORIAL);

onRecordDeleteRequest((e) => {
  // Se arma antes de borrar: después ya no se puede leer el registro.
  let foto = null;
  try {
    foto = require(`${__hooks}/lib_historial.js`).preparar(e, "borrar", null);
  } catch (err) {
    console.log("[historial] no se pudo preparar un borrado — " + err);
  }
  e.next();
  try {
    if (foto) require(`${__hooks}/lib_historial.js`).guardar(e.app, foto);
  } catch (err) {
    console.log("[historial] no se pudo anotar un borrado — " + err);
  }
}, ...SECCIONES_CON_HISTORIAL);

onRecordAuthWithPasswordRequest((e) => {
  e.next();
  try {
    require(`${__hooks}/lib_historial.js`).anotarIngreso(e);
  } catch (err) {
    console.log("[historial] no se pudo anotar un ingreso — " + err);
  }
}, "equipo");
