import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { Rhino3dmLoader } from 'three/addons/loaders/3DMLoader.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

/* ============================================================
   Configuración
   ============================================================ */
const RHINO_LIB = 'https://cdn.jsdelivr.net/npm/rhino3dm@8.32.1/';
const COLOR_FONDO = 0xeceae6;
const COLOR_MODELO = '#bdb8af';
const COLOR_MEDIDA = '#111111';

const AYUDAS = {
  ver: 'Arrastra para girar | Scroll o pellizco para zoom | Clic derecho o dos dedos para mover',
  dibujar: 'Dibuja sobre el modelo · arrastra fuera de él para girarlo',
  medir: 'Toca dos puntos del modelo para medir la distancia entre ellos'
};

/* ============================================================
   Estado
   ============================================================ */
const estado = {
  datos: null,          // contenido del JSON del pedido
  modo: 'ver',
  color: '#e5322d',
  grosor: 5,
  comparar: false,
  mostrarMedidas: false,
  historial: [],        // [{ vista, grupo }] para deshacer
  trazo: null,          // trazo de dibujo en curso
  medidaPendiente: null // primer punto de una medición
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

/* ============================================================
   Three.js: renderer, cámara, controles
   ============================================================ */
const lienzo = $('#lienzo');
const visor = $('#visor');

const renderer = new THREE.WebGLRenderer({
  canvas: lienzo,
  antialias: true
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const camara = new THREE.PerspectiveCamera(35, 1, 0.1, 10000);
camara.position.set(150, 120, 250);

const controles = new OrbitControls(camara, lienzo);
controles.enableDamping = true;
controles.dampingFactor = 0.08;

const raycaster = new THREE.Raycaster();
const materialesLinea = new Set();

function crearVista() {
  const escena = new THREE.Scene();
  escena.background = new THREE.Color(COLOR_FONDO);

  escena.add(new THREE.HemisphereLight(0xffffff, 0x8d8a85, 2.0));
  const luz = new THREE.DirectionalLight(0xffffff, 2.2);
  luz.position.set(1, 2, 1.5);
  escena.add(luz);
  const relleno = new THREE.DirectionalLight(0xffffff, 0.8);
  relleno.position.set(-1.5, 0.5, -1);
  escena.add(relleno);

  const raiz = new THREE.Group();
  const anotaciones = new THREE.Group();
  const extras = new THREE.Group(); // cuadrícula, caja y cotas
  escena.add(raiz, anotaciones, extras);

  return {
    escena, raiz, anotaciones, extras,
    indicePrueba: -1,
    caja: new THREE.Box3(),
    radio: 50,
    celda: 10,
    cotas: null
  };
}

const vistas = [crearVista(), crearVista()];

/* ============================================================
   Carga de datos del pedido
   ============================================================ */
async function iniciar() {
  const parametros = new URLSearchParams(location.search);
  const pedido = (parametros.get('p') || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');

  if (!pedido) {
    mostrarError('Este link no tiene un pedido asignado. Revisa que la dirección termine en ?p=nombre');
    return;
  }

  try {
    const respuesta = await fetch(`pedidos/${pedido}.json`, { cache: 'no-store' });
    if (!respuesta.ok) throw new Error('No se encontró');
    estado.datos = await respuesta.json();
  } catch {
    mostrarError('No encontramos los modelos de este link. Pide a tu diseñador que te lo reenvíe.');
    return;
  }

  const { datos } = estado;
  $('#nombre').textContent = datos.pedido || pedido;
  $('#nombre-proyecto').textContent = datos.proyecto || '';
  document.title = `${datos.proyecto || 'Modelos'} · ${datos.pedido || pedido}`;

  $$('.selector-prueba').forEach((sel) => {
    datos.pruebas.forEach((prueba, i) => sel.add(new Option(prueba.nombre, i)));
    sel.addEventListener('change', () => cargarEnVista(Number(sel.dataset.vista), Number(sel.value)));
  });

  if (datos.pruebas.length < 2) $('#btn-comparar').classList.add('oculto');

  await cargarEnVista(0, 0);
}

/* ============================================================
   Carga de modelos
   ============================================================ */
function crearMaterial(color) {
  return new THREE.MeshStandardMaterial({
    color: color || COLOR_MODELO,
    roughness: 0.55,
    metalness: 0.05,
    side: THREE.DoubleSide
  });
}

function aplicarMaterial(objeto, color) {
  const material = crearMaterial(color);
  objeto.traverse((hijo) => {
    if (hijo.isMesh) hijo.material = material;
  });
}

async function leerArchivo(prueba) {
  const url = prueba.archivo;
  const ext = url.split('?')[0].split('.').pop().toLowerCase();
  let objeto;

  switch (ext) {
    case 'stl': {
      const geometria = await new STLLoader().loadAsync(url);
      objeto = new THREE.Mesh(geometria, crearMaterial(prueba.color));
      break;
    }
    case 'glb':
    case 'gltf': {
      const gltf = await new GLTFLoader().loadAsync(url);
      objeto = gltf.scene;
      if (prueba.color) aplicarMaterial(objeto, prueba.color);
      break;
    }
    case 'obj': {
      objeto = await new OBJLoader().loadAsync(url);
      aplicarMaterial(objeto, prueba.color);
      break;
    }
    case '3dm': {
      const cargador = new Rhino3dmLoader();
      cargador.setLibraryPath(RHINO_LIB);
      objeto = await cargador.loadAsync(url);
      aplicarMaterial(objeto, prueba.color);
      break;
    }
    default:
      throw new Error(`Formato .${ext} no soportado. Usa STL, 3DM, GLB u OBJ.`);
  }

  // Rhino, STL y la mayoría de programas CAD usan Z hacia arriba; Three.js usa Y.
  const zArriba = prueba.zArriba ?? ['stl', '3dm'].includes(ext);
  if (zArriba) objeto.rotation.x = -Math.PI / 2;

  return objeto;
}

async function cargarEnVista(indiceVista, indicePrueba) {
  const vista = vistas[indiceVista];
  const prueba = estado.datos.pruebas[indicePrueba];
  const etiqueta = $(`.etiqueta-vista[data-vista="${indiceVista}"]`);

  etiqueta.querySelector('select').value = indicePrueba;
  etiqueta.querySelector('.nota-prueba').textContent = prueba.nota || '';

  $('#cargando').classList.remove('oculto');
  $('#mensaje-error').classList.add('oculto');

  try {
    const objeto = await leerArchivo(prueba);

    // Limpiar lo anterior de esta vista (modelo y anotaciones)
    vaciarGrupo(vista.raiz);
    vaciarGrupo(vista.anotaciones);
    estado.historial = estado.historial.filter((h) => h.vista !== vista);
    if (estado.medidaPendiente?.vista === vista) estado.medidaPendiente = null;

    // Centrar en X/Z y apoyar sobre el piso (Y = 0)
    const envoltura = new THREE.Group();
    envoltura.add(objeto);
    envoltura.updateMatrixWorld(true);
    const caja = new THREE.Box3().setFromObject(envoltura);
    const centro = caja.getCenter(new THREE.Vector3());
    envoltura.position.set(-centro.x, -caja.min.y, -centro.z);
    vista.raiz.add(envoltura);
    vista.raiz.updateMatrixWorld(true);

    vista.caja.setFromObject(vista.raiz);
    vista.radio = vista.caja.getBoundingSphere(new THREE.Sphere()).radius || 50;
    vista.indicePrueba = indicePrueba;

    construirExtras(vista);
    actualizarPanelMedidas();
    encuadrar();
  } catch (error) {
    console.error(error);
    mostrarError(`No se pudo cargar "${prueba.nombre}". ${error.message || ''}`);
  } finally {
    $('#cargando').classList.add('oculto');
  }
}

function vaciarGrupo(grupo) {
  while (grupo.children.length) {
    const hijo = grupo.children[0];
    grupo.remove(hijo);
    liberar(hijo);
  }
}

function liberar(objeto) {
  objeto.traverse((o) => {
    o.geometry?.dispose();
    if (o.material) {
      materialesLinea.delete(o.material);
      o.material.map?.dispose();
      o.material.dispose();
    }
  });
}

/* ============================================================
   Cuadrícula, caja y cotas generales
   ============================================================ */
function numeroRedondo(valor) {
  const exp = Math.pow(10, Math.floor(Math.log10(valor)));
  const f = valor / exp;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * exp;
}

function construirExtras(vista) {
  vaciarGrupo(vista.extras);
  const tam = vista.caja.getSize(new THREE.Vector3());
  const maximo = Math.max(tam.x, tam.y, tam.z);

  // Cuadrícula: cada celda es un número "redondo" (1, 2, 5, 10…)
  vista.celda = numeroRedondo(maximo / 5);
  const divisiones = 20;
  const grilla = new THREE.GridHelper(vista.celda * divisiones, divisiones, 0xb9b4ac, 0xd3cfc8);
  vista.extras.add(grilla);

  // Caja + cotas (se muestran con el botón "Medidas")
  const cotas = new THREE.Group();
  cotas.add(new THREE.Box3Helper(vista.caja, new THREE.Color(0x77736c)));

  const { min, max } = vista.caja;
  const unidad = estado.datos.unidad || 'mm';
  const sep = maximo * 0.06;

  const alto = crearEtiqueta(`Alto ${formatear(tam.y)} ${unidad}`);
  alto.position.set(max.x + sep, (min.y + max.y) / 2, max.z);
  const ancho = crearEtiqueta(`Ancho ${formatear(tam.x)} ${unidad}`);
  ancho.position.set((min.x + max.x) / 2, min.y, max.z + sep);
  const prof = crearEtiqueta(`Prof. ${formatear(tam.z)} ${unidad}`);
  prof.position.set(max.x + sep, min.y, (min.z + max.z) / 2);
  cotas.add(alto, ancho, prof);

  cotas.visible = estado.mostrarMedidas;
  vista.cotas = cotas;
  vista.extras.add(cotas);
}

function formatear(n) {
  return n.toLocaleString('es-CL', { maximumFractionDigits: 1 });
}

function crearEtiqueta(texto, { fondo = '#1d1d1b', colorTexto = '#ffffff' } = {}) {
  const escala = 2;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const fuente = `600 ${13 * escala}px Inter, system-ui, sans-serif`;
  ctx.font = fuente;
  const ancho = ctx.measureText(texto).width + 16 * escala;
  const alto = 24 * escala;
  c.width = Math.ceil(ancho);
  c.height = alto;

  ctx.font = fuente;
  ctx.fillStyle = fondo;
  ctx.beginPath();
  ctx.roundRect(0, 0, c.width, c.height, 6 * escala);
  ctx.fill();
  ctx.fillStyle = colorTexto;
  ctx.textBaseline = 'middle';
  ctx.fillText(texto, 8 * escala, alto / 2 + 1);

  const textura = new THREE.CanvasTexture(c);
  textura.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: textura, depthTest: false, sizeAttenuation: false });
  const sprite = new THREE.Sprite(material);
  const h = 0.03;
  sprite.scale.set(h * (c.width / c.height), h, 1);
  sprite.renderOrder = 999;
  return sprite;
}

/* ============================================================
   Cámara
   ============================================================ */
function vistasVisibles() {
  return estado.comparar ? vistas : [vistas[0]];
}

function encuadrar() {
  const visibles = vistasVisibles().filter((v) => v.indicePrueba >= 0);
  if (!visibles.length) return;

  const radio = Math.max(...visibles.map((v) => v.radio));
  const altura = Math.max(...visibles.map((v) => v.caja.max.y));
  const objetivo = new THREE.Vector3(0, altura / 2, 0);

  const distancia = (radio / Math.sin(THREE.MathUtils.degToRad(camara.fov / 2))) * 1.15;
  const direccion = new THREE.Vector3(1, 0.55, 1.6).normalize();

  camara.position.copy(objetivo).addScaledVector(direccion, distancia);
  camara.near = distancia / 100;
  camara.far = distancia * 100;
  camara.updateProjectionMatrix();
  controles.target.copy(objetivo);
  controles.update();
}

/* ============================================================
   Render y tamaño
   ============================================================ */
function tamanoVista() {
  const w = lienzo.clientWidth;
  const h = lienzo.clientHeight;
  return { w: estado.comparar ? w / 2 : w, h, total: w };
}

function ajustarTamano() {
  const { w, h, total } = tamanoVista();
  if (!total || !h) return;
  renderer.setSize(total, h, false);
  camara.aspect = w / h;
  camara.updateProjectionMatrix();
  materialesLinea.forEach((m) => m.resolution.set(w, h));
}

function renderizar() {
  const { w, h } = tamanoVista();
  renderer.setScissorTest(true);
  vistasVisibles().forEach((vista, i) => {
    renderer.setViewport(i * w, 0, w, h);
    renderer.setScissor(i * w, 0, w, h);
    renderer.render(vista.escena, camara);
  });
}

function bucle() {
  controles.update();
  renderizar();
  requestAnimationFrame(bucle);
}

new ResizeObserver(ajustarTamano).observe(visor);

/* ============================================================
   Detectar el punto del modelo bajo el puntero
   ============================================================ */
function puntoBajoPuntero(evento, soloVista = null) {
  const rect = lienzo.getBoundingClientRect();
  const x = evento.clientX - rect.left;
  const y = evento.clientY - rect.top;
  const anchoVista = estado.comparar ? rect.width / 2 : rect.width;
  const indice = estado.comparar && x > rect.width / 2 ? 1 : 0;
  const vista = vistas[indice];

  if (soloVista && soloVista !== vista) return null;

  const ndc = new THREE.Vector2(
    ((x - indice * anchoVista) / anchoVista) * 2 - 1,
    -(y / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(ndc, camara);
  const choque = raycaster.intersectObject(vista.raiz, true).find((c) => c.face);
  if (!choque) return null;

  const normal = choque.face.normal.clone().transformDirection(choque.object.matrixWorld);
  if (normal.dot(raycaster.ray.direction) > 0) normal.negate();

  return { vista, punto: choque.point.clone(), normal };
}

/* ============================================================
   Dibujo sobre el modelo
   ============================================================ */
function crearMaterialLinea(color, grosor) {
  const material = new LineMaterial({ color, linewidth: grosor });
  const { w, h } = tamanoVista();
  material.resolution.set(w, h);
  materialesLinea.add(material);
  return material;
}

function iniciarTrazo(choque) {
  const grupo = new THREE.Group();
  choque.vista.anotaciones.add(grupo);
  estado.historial.push({ vista: choque.vista, grupo });
  estado.trazo = { vista: choque.vista, grupo, linea: null, puntos: [] };
  agregarPuntoTrazo(choque);
}

function agregarPuntoTrazo(choque) {
  const trazo = estado.trazo;
  const radio = trazo.vista.radio;
  const p = choque.punto.clone().addScaledVector(choque.normal, radio * 0.004);

  if (!trazo.linea) {
    // Punto inicial visible aunque solo se toque
    const punta = new THREE.Mesh(
      new THREE.SphereGeometry(radio * 0.006 * (estado.grosor / 5), 12, 12),
      new THREE.MeshBasicMaterial({ color: estado.color })
    );
    punta.position.copy(p);
    trazo.grupo.add(punta);

    trazo.linea = new Line2(new LineGeometry(), crearMaterialLinea(estado.color, estado.grosor));
    trazo.grupo.add(trazo.linea);
    trazo.puntos = [p];
    return;
  }

  const ultimo = trazo.puntos[trazo.puntos.length - 1];
  if (ultimo.distanceTo(p) < radio * 0.004) return;
  trazo.puntos.push(p);

  const posiciones = trazo.puntos.flatMap((v) => [v.x, v.y, v.z]);
  trazo.linea.geometry.dispose();
  trazo.linea.geometry = new LineGeometry().setPositions(posiciones);
  trazo.linea.computeLineDistances();
}

/* ============================================================
   Medición entre dos puntos
   ============================================================ */
function crearMarcador(vista, punto) {
  const marcador = new THREE.Mesh(
    new THREE.SphereGeometry(vista.radio * 0.012, 16, 16),
    new THREE.MeshBasicMaterial({ color: COLOR_MEDIDA })
  );
  marcador.position.copy(punto);
  return marcador;
}

function registrarPuntoMedida(choque) {
  const pendiente = estado.medidaPendiente;

  if (!pendiente || pendiente.vista !== choque.vista) {
    if (pendiente) pendiente.vista.anotaciones.remove(pendiente.marcador);
    const marcador = crearMarcador(choque.vista, choque.punto);
    choque.vista.anotaciones.add(marcador);
    estado.medidaPendiente = { vista: choque.vista, punto: choque.punto, marcador };
    return;
  }

  const { vista, punto: a, marcador } = pendiente;
  const b = choque.punto;
  vista.anotaciones.remove(marcador);

  const grupo = new THREE.Group();
  grupo.add(marcador, crearMarcador(vista, b));

  const linea = new Line2(
    new LineGeometry().setPositions([a.x, a.y, a.z, b.x, b.y, b.z]),
    crearMaterialLinea(COLOR_MEDIDA, 2.5)
  );
  linea.material.depthTest = false;
  linea.renderOrder = 998;
  grupo.add(linea);

  const unidad = estado.datos.unidad || 'mm';
  const etiqueta = crearEtiqueta(`${formatear(a.distanceTo(b))} ${unidad}`, { fondo: '#e5322d' });
  etiqueta.position.copy(a).add(b).multiplyScalar(0.5);
  grupo.add(etiqueta);

  vista.anotaciones.add(grupo);
  estado.historial.push({ vista, grupo });
  estado.medidaPendiente = null;
}

/* ============================================================
   Eventos del puntero
   ============================================================ */
let inicioToque = null;

// Se escucha en fase de captura para correr ANTES que OrbitControls:
// en modo dibujar, si el puntero cae sobre el modelo se dibuja y se bloquea
// el giro; si cae fuera del modelo, OrbitControls lo recibe y gira la cámara.
lienzo.addEventListener('pointerdown', (e) => {
  if (estado.modo === 'dibujar' && estado.trazo) {
    e.stopImmediatePropagation(); // un segundo dedo no gira mientras se dibuja
    return;
  }
  if (e.button !== 0) return;
  inicioToque = { x: e.clientX, y: e.clientY };

  if (estado.modo === 'dibujar') {
    const choque = puntoBajoPuntero(e);
    if (!choque) return; // fuera del modelo: deja que la cámara gire
    e.stopImmediatePropagation();
    lienzo.setPointerCapture(e.pointerId);
    iniciarTrazo(choque);
  }
}, { capture: true });

lienzo.addEventListener('pointermove', (e) => {
  const trazo = estado.trazo;

  // Cursor: lápiz sobre el modelo, mano fuera de él
  if (estado.modo === 'dibujar' && !trazo && e.buttons === 0) {
    visor.classList.toggle('sobre-modelo', !!puntoBajoPuntero(e));
  }

  if (!trazo) return;
  const choque = puntoBajoPuntero(e, trazo.vista);
  if (!choque) {
    trazo.linea = null; // salió del modelo: corta la línea
    return;
  }
  agregarPuntoTrazo(choque);
});

lienzo.addEventListener('pointerup', (e) => {
  estado.trazo = null;

  if (estado.modo === 'medir' && inicioToque) {
    const movido = Math.hypot(e.clientX - inicioToque.x, e.clientY - inicioToque.y);
    if (movido < 6) {
      const choque = puntoBajoPuntero(e);
      if (choque) registrarPuntoMedida(choque);
    }
  }
  inicioToque = null;
});

lienzo.addEventListener('pointercancel', () => {
  estado.trazo = null;
  inicioToque = null;
});

/* ============================================================
   Barra de herramientas
   ============================================================ */
function cambiarModo(modo) {
  estado.modo = modo;
  $$('.modo').forEach((b) => b.classList.toggle('activo', b.dataset.modo === modo));
  visor.classList.toggle('modo-dibujar', modo === 'dibujar');
  visor.classList.toggle('modo-medir', modo === 'medir');
  $('#opciones-dibujo').hidden = modo !== 'dibujar';
  $('#ayuda').textContent = AYUDAS[modo];
  visor.classList.remove('sobre-modelo');

  if (modo !== 'medir' && estado.medidaPendiente) {
    const p = estado.medidaPendiente;
    p.vista.anotaciones.remove(p.marcador);
    liberar(p.marcador);
    estado.medidaPendiente = null;
  }
}

$$('.modo').forEach((b) => b.addEventListener('click', () => cambiarModo(b.dataset.modo)));

$$('.color').forEach((b) =>
  b.addEventListener('click', () => {
    estado.color = b.dataset.color;
    $$('.color').forEach((c) => c.classList.toggle('activo', c === b));
  })
);

$('#grosor').addEventListener('input', (e) => {
  estado.grosor = Number(e.target.value);
});

$('#btn-deshacer').addEventListener('click', () => {
  if (estado.medidaPendiente) {
    const p = estado.medidaPendiente;
    p.vista.anotaciones.remove(p.marcador);
    liberar(p.marcador);
    estado.medidaPendiente = null;
    return;
  }
  const ultimo = estado.historial.pop();
  if (!ultimo) return;
  ultimo.vista.anotaciones.remove(ultimo.grupo);
  liberar(ultimo.grupo);
});

$('#btn-borrar').addEventListener('click', () => {
  vistas.forEach((v) => vaciarGrupo(v.anotaciones));
  estado.historial = [];
  estado.medidaPendiente = null;
});

$('#btn-comparar').addEventListener('click', async (e) => {
  estado.comparar = !estado.comparar;
  e.currentTarget.classList.toggle('activo', estado.comparar);
  $('.etiqueta-vista[data-vista="1"]').classList.toggle('oculto', !estado.comparar);
  $('#divisor').classList.toggle('oculto', !estado.comparar);
  ajustarTamano();

  if (estado.comparar && vistas[1].indicePrueba < 0) {
    const siguiente = (vistas[0].indicePrueba + 1) % estado.datos.pruebas.length;
    await cargarEnVista(1, siguiente);
  } else {
    actualizarPanelMedidas();
    encuadrar();
  }
});

$('#btn-medidas').addEventListener('click', (e) => {
  estado.mostrarMedidas = !estado.mostrarMedidas;
  e.currentTarget.classList.toggle('activo', estado.mostrarMedidas);
  vistas.forEach((v) => { if (v.cotas) v.cotas.visible = estado.mostrarMedidas; });
  actualizarPanelMedidas();
});

function actualizarPanelMedidas() {
  const panel = $('#panel-medidas');
  panel.classList.toggle('oculto', !estado.mostrarMedidas);
  if (!estado.datos) return;

  const unidad = estado.datos.unidad || 'mm';
  $('#lista-medidas').replaceChildren(
    ...vistasVisibles()
      .filter((v) => v.indicePrueba >= 0)
      .map((v) => {
        const tam = v.caja.getSize(new THREE.Vector3());
        const fila = document.createElement('div');
        fila.className = 'fila-medida';
        const titulo = document.createElement('strong');
        titulo.textContent = estado.datos.pruebas[v.indicePrueba].nombre;
        const dims = document.createElement('span');
        dims.textContent = `Alto ${formatear(tam.y)} · Ancho ${formatear(tam.x)} · Prof. ${formatear(tam.z)} ${unidad}`;
        const grilla = document.createElement('span');
        grilla.textContent = `Cada cuadro del piso: ${formatear(v.celda)} ${unidad}`;
        fila.append(titulo, dims, grilla);
        return fila;
      })
  );
}

/* ============================================================
   Utilidades
   ============================================================ */
function mostrarError(texto) {
  const caja = $('#mensaje-error');
  caja.textContent = texto;
  caja.classList.remove('oculto');
  $('#cargando').classList.add('oculto');
}

/* ============================================================
   Arranque
   ============================================================ */
ajustarTamano();
bucle();
iniciar();
