/// <reference path="../pb_data/types.d.ts" />

/**
 * Contraseñas.
 *
 * Regla (pedido de Ricardo, 27/11/2026): las contraseñas del equipo las
 * maneja el administrador. Él se la da a cada persona y es el único que la
 * cambia; el empleado no puede cambiarla (la regla de `equipo` ni siquiera le
 * deja editar su propio usuario).
 *
 * La marca `debe_cambiar_clave` (contraseña provisoria, obliga a elegir una
 * propia al entrar) queda solo para ADMINISTRADORES a los que la contraseña
 * se la puso otro (por ejemplo, el soporte desde el panel técnico). Para el
 * resto del equipo la contraseña que pone el administrador es la definitiva.
 *
 * La marca se decide acá, en el servidor. Nadie se la puede bajar a mano.
 */

onRecordCreateRequest((e) => {
  e.record.set("debe_cambiar_clave", e.record.getString("rol") === "admin");
  e.next();
}, "equipo");

onRecordUpdateRequest((e) => {
  let cuerpo = {};
  try {
    cuerpo = e.requestInfo().body || {};
  } catch (_) {
    cuerpo = {};
  }

  const esAdmin = e.record.getString("rol") === "admin";
  if (cuerpo.password) {
    const quien = e.auth;
    const esPropia =
      !!quien && quien.collection().name === "equipo" && quien.id === e.record.id;
    e.record.set("debe_cambiar_clave", esAdmin && !esPropia);
  } else if (!esAdmin) {
    // Si alguien deja de ser administrador, ya no tiene nada que cambiar.
    e.record.set("debe_cambiar_clave", false);
  }

  e.next();
}, "equipo");
