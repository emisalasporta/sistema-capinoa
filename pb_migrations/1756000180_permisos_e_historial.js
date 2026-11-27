/// <reference path="../pb_data/types.d.ts" />

/**
 * Migración: permisos por persona e historial de cambios.
 *
 * 1) PERMISOS POR PERSONA
 *    Hasta acá lo que veía cada uno salía solo del rol (admin y médico veían
 *    todo; recepción, nada clínico). Ricardo necesita más detalle: una
 *    recepcionista de confianza puede ver más que otra. Ahora cada usuario
 *    tiene cuatro casillas, que el administrador tilda o destilda:
 *
 *      ver_historia  → historia clínica y evaluaciones (ver y cargar)
 *      ver_fotos     → fotos y marcados (ver y cargar)
 *      ver_finanzas  → Finanzas y la cuenta de cada paciente
 *      cobrar        → registrar un cobro a un paciente SIN ver Finanzas
 *
 *    El administrador ve todo siempre, tenga o no las casillas.
 *    A los usuarios que ya existen se les respeta lo que veían: médicos con
 *    todo tildado, recepción con nada.
 *
 * 2) LAS CONTRASEÑAS LAS MANEJA EL ADMINISTRADOR
 *    Pedido de Ricardo: el empleado no cambia su contraseña. Se la da el
 *    administrador y solo él la cambia. Por eso nadie que no sea admin puede
 *    editar ningún usuario, ni el suyo (antes podía, para cambiar la clave).
 *    A los que no son admin se les apaga la marca de "contraseña provisoria".
 *
 * 3) HISTORIAL DE CAMBIOS (`historial`)
 *    Cada alta, cambio y borrado que alguien hace desde el sistema, y cada
 *    ingreso, queda anotado: quién, cuándo, qué y sobre qué paciente. Lo
 *    escribe SOLO el servidor (pb_hooks/historial.pb.js); nadie lo puede
 *    cargar, corregir ni borrar desde el sistema. Lo ve solo el administrador.
 *
 * Es idempotente: se puede volver a correr sin duplicar nada.
 */
const PERMISOS = ["ver_historia", "ver_fotos", "ver_finanzas", "cobrar"];

migrate(
  (app) => {
    // ───────── 1 y 2) Usuarios ─────────
    const equipo = app.findCollectionByNameOrId("equipo");
    for (const nombre of PERMISOS) {
      if (!equipo.fields.getByName(nombre)) {
        equipo.fields.add(new Field({ name: nombre, type: "bool" }));
      }
    }
    equipo.updateRule = "@request.auth.rol = 'admin'";
    app.save(equipo);

    const usuarios = app.findAllRecords("equipo");
    for (const u of usuarios) {
      const rol = u.getString("rol");
      const todo = rol === "admin" || rol === "medico";
      for (const nombre of PERMISOS) u.set(nombre, todo);
      if (rol !== "admin") u.set("debe_cambiar_clave", false);
      app.saveNoValidate(u);
    }

    // ───────── Reglas de cada sección ─────────
    const admin = "@request.auth.rol = 'admin'";
    const conPermiso = (p) => `${admin} || @request.auth.${p} = true`;

    const historia = conPermiso("ver_historia");
    const hc = app.findCollectionByNameOrId("historias");
    hc.listRule = historia;
    hc.viewRule = historia;
    hc.createRule = historia;
    hc.updateRule = historia;
    app.save(hc);

    const ev = app.findCollectionByNameOrId("evaluaciones");
    ev.listRule = historia;
    ev.viewRule = historia;
    ev.createRule = historia;
    ev.updateRule = historia;
    ev.deleteRule = historia;
    app.save(ev);

    const fotos = conPermiso("ver_fotos");
    for (const nombre of ["fotos", "marcados"]) {
      const c = app.findCollectionByNameOrId(nombre);
      c.listRule = fotos;
      c.viewRule = fotos;
      c.createRule = fotos;
      c.updateRule = fotos;
      c.deleteRule = fotos;
      app.save(c);
    }

    const finanzas = conPermiso("ver_finanzas");
    const mov = app.findCollectionByNameOrId("movimientos");
    mov.listRule = finanzas;
    mov.viewRule = finanzas;
    mov.updateRule = finanzas;
    mov.deleteRule = finanzas;
    // Cobrar sin ver: solo puede CREAR un ingreso, a nombre de un paciente y
    // firmado por sí mismo. No puede listar, abrir, corregir ni borrar nada.
    mov.createRule =
      `${finanzas} || (@request.auth.cobrar = true` +
      ` && @request.body.tipo = 'ingreso'` +
      ` && @request.body.paciente != ''` +
      ` && @request.body.creado_por = @request.auth.id)`;
    app.save(mov);

    // ───────── 3) Historial ─────────
    let existe = true;
    try {
      app.findCollectionByNameOrId("historial");
    } catch (_) {
      existe = false;
    }
    if (!existe) {
      const historial = new Collection({
        type: "base",
        name: "historial",
        listRule: admin,
        viewRule: admin,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: "quien",
            type: "relation",
            required: false,
            maxSelect: 1,
            collectionId: equipo.id,
            cascadeDelete: false,
          },
          // El nombre se guarda aparte: si la persona se borra, el historial
          // tiene que seguir diciendo quién fue.
          { name: "quien_nombre", type: "text", required: false, max: 150 },
          {
            name: "accion",
            type: "select",
            required: true,
            maxSelect: 1,
            values: ["crear", "editar", "borrar", "ingreso"],
          },
          { name: "seccion", type: "text", required: false, max: 40 },
          { name: "registro", type: "text", required: false, max: 40 },
          // Paciente como texto (no relación): si el paciente se borra, su
          // rastro en el historial no se pierde.
          { name: "paciente", type: "text", required: false, max: 40 },
          { name: "paciente_nombre", type: "text", required: false, max: 200 },
          { name: "resumen", type: "text", required: false, max: 500 },
          { name: "cambios", type: "json", required: false, maxSize: 200000 },
          { name: "created", type: "autodate", onCreate: true, onUpdate: false },
          { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: [
          "CREATE INDEX idx_historial_fecha ON historial (created)",
          "CREATE INDEX idx_historial_quien ON historial (quien, created)",
          "CREATE INDEX idx_historial_paciente ON historial (paciente, created)",
        ],
      });
      app.save(historial);
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId("historial"));
    } catch (_) {
      /* ya no estaba */
    }

    const medico = "@request.auth.rol = 'admin' || @request.auth.rol = 'medico'";
    for (const nombre of ["historias", "evaluaciones", "fotos", "marcados", "movimientos"]) {
      const c = app.findCollectionByNameOrId(nombre);
      c.listRule = medico;
      c.viewRule = medico;
      c.createRule = medico;
      c.updateRule = medico;
      if (nombre !== "historias") c.deleteRule = medico;
      app.save(c);
    }

    const equipo = app.findCollectionByNameOrId("equipo");
    equipo.updateRule =
      "@request.auth.rol = 'admin' || " +
      "(id = @request.auth.id" +
      " && @request.body.rol:isset = false" +
      " && @request.body.activo:isset = false" +
      " && @request.body.verified:isset = false" +
      " && @request.body.debe_cambiar_clave:isset = false)";
    for (const nombre of PERMISOS) {
      const campo = equipo.fields.getByName(nombre);
      if (campo) equipo.fields.removeById(campo.id);
    }
    app.save(equipo);
  }
);
