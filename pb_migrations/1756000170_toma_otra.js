/// <reference path="../pb_data/types.d.ts" />

/**
 * Migración: cuando la toma de una foto es "Otra", Ricardo escribe cuál es.
 *
 * Suma a "fotos" el campo de texto `toma_otra`. Las fotos que ya están
 * cargadas quedan igual: el campo arranca vacío y nadie pierde nada.
 */
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId("fotos");

    if (!collection.fields.getByName("toma_otra")) {
      collection.fields.add(
        new Field({
          name: "toma_otra",
          type: "text",
          required: false,
          max: 80,
        })
      );
      app.save(collection);
    }
  },
  (app) => {
    const collection = app.findCollectionByNameOrId("fotos");
    const campo = collection.fields.getByName("toma_otra");
    if (campo) {
      collection.fields.removeById(campo.id);
      app.save(collection);
    }
  }
);
