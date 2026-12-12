# Visor 3D de pedidos

Página para que cada pedido se pueda revisar en 3D: ver las pruebas, compararlas, medirlas y dibujar correcciones encima. Puede enviarme una captura de pantalla con sus comentarios.

La persona que hace el pedido puede abrirlo en su navegador, sin instalar nada.

## Agregar un pedido nuevo

1. Crear la carpeta `modelos/nombre_persona/` y poner ahí sus archivos (`version1.stl`, `version2.stl`…).
2. Copia `pedidos/ejemplo.json` como `pedidos/nombre_persona.json` y edítalo:

```json
{
  "pedido": "Pieza nombre_persona",
  "proyecto": "Pieza 1",
  "unidad": "mm",
  "pruebas": [
    { "nombre": "Versión 1", "archivo": "modelos/nombre_persona/version1.stl", "nota": "Versión base" },
    { "nombre": "Versión 2", "archivo": "modelos/nombre_persona/version2.stl"}
  ]
}
```

3. Sube los cambios y manda el link: `https://TU-USUARIO.github.io/visor3d/?p=nombre_persona`

## Formatos

- **STL** (recomendado, liviano y universal)
- **3DM** (Rhino, se lee directo)
- **GLB / GLTF** (mantiene colores y materiales)
- **OBJ**
- **STP/STEP**: no se lee en el navegador.