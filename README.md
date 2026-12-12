# Visor 3D para clientes

Página para que tus clientes vean sus modelos 3D, los comparen, los midan y dibujen correcciones encima.

## Estructura

```
index.html          → la página
css/style.css       → estilos
js/app.js           → visor (Three.js)
clientes/*.json     → un archivo por cliente con sus pruebas
modelos/<cliente>/  → los archivos 3D de cada cliente
```

## Agregar un cliente nuevo

1. Crea la carpeta `modelos/juan/` y pon ahí sus archivos (`prueba1.stl`, `prueba2.stl`…).
2. Copia `clientes/ejemplo.json` como `clientes/juan.json` y edítalo:

```json
{
  "cliente": "Juan Pérez",
  "proyecto": "Figura para trofeo",
  "unidad": "mm",
  "pruebas": [
    { "nombre": "Prueba 1", "archivo": "modelos/juan/prueba1.stl", "nota": "Versión base" },
    { "nombre": "Prueba 2", "archivo": "modelos/juan/prueba2.stl", "nota": "Cabeza más chica", "color": "#c9a46b" }
  ]
}
```

3. Sube los cambios y manda el link: `https://TU-USUARIO.github.io/visor3d/?c=juan`

### Opciones de cada prueba

| Campo     | Obligatorio | Qué hace |
|-----------|-------------|----------|
| `nombre`  | sí | Lo que ve el cliente en el selector |
| `archivo` | sí | Ruta al modelo |
| `nota`    | no | Texto corto bajo el selector |
| `color`   | no | Color del modelo (hex) |
| `zArriba` | no | `true`/`false` para corregir si el modelo sale acostado. Por defecto `true` en STL y 3DM |

## Formatos

- **STL** (recomendado, liviano y universal)
- **3DM** (Rhino, se lee directo)
- **GLB / GLTF** (mantiene colores y materiales)
- **OBJ**
- **STP/STEP**: no se lee en el navegador. Expórtalo a STL o GLB desde Rhino o Fusion.

Tip: exporta los STL en **mm** para que las medidas salgan correctas, y en binario (pesa mucho menos que ASCII).

## Publicar en GitHub Pages

1. Crea un repositorio nuevo en GitHub (por ejemplo `visor3d`), público.
2. Sube todo el contenido de esta carpeta (arrastrando los archivos en la web de GitHub o con GitHub Desktop).
3. En el repo: **Settings → Pages → Branch: `main` / `(root)` → Save**.
4. En uno o dos minutos queda en `https://TU-USUARIO.github.io/visor3d/`.

GitHub acepta archivos de hasta 100 MB, pero sobre 25 MB no se pueden subir arrastrando en la web. Si un modelo pesa mucho, bájale la resolución al exportar.

## Probar en tu computador

Abrir `index.html` con doble clic no funciona (el navegador bloquea la carga de archivos). Usa un servidor local:

```
cd visor3d
python -m http.server 8000
```

y abre `http://localhost:8000/?c=ejemplo`. También sirve la extensión *Live Server* de VS Code.
