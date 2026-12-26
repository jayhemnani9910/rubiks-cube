/**
 * Three.js Rubik's Cube Implementation
 * Supports dynamic cube sizes (2x2 to 7x7) with smooth animations
 */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
let scene, camera, renderer, cubeGroup;
let pieces = [];
let isAnimating = false;
let animationQueue = [];
let currentSize = 3;
let currentFaceConfig = null;
let renderFrameId = null;
let viewAnimationFrameId = null;
// Reusable Matrix4 instances to avoid per-frame allocations
let reusableMatrix1 = null;
let reusableMatrix2 = null;
// Shared material pool
let sharedMaterials = null;
// Shared geometry to avoid O(n³) allocations
let sharedGeometry = null;

// Configuration
const CONFIG = {
  pieceSize: 0.96,       // Slightly smaller than its cell, so the gaps show
  cornerRadius: 0.11,    // Rounded like a real speedcube
  animationDuration: 180, // Crisp animations
  fieldOfView: 40,
};

// Top, front and right face in view, like holding the cube to read a scramble
const DEFAULT_VIEW = { x: 0.5, y: -0.6 };

// Face colors (saturated, classic Rubik's cube palette)
const COLORS = {
  right: 0xdc2626,   // Red (classic)
  left: 0xff7a1a,    // Orange (light enough to tell from red)
  up: 0xfafafa,      // White (slightly off-white)
  down: 0xfbbf24,    // Yellow (golden)
  front: 0x16a34a,   // Green (rich)
  back: 0x2563eb,    // Blue (vivid)
  inner: 0x0a0a0a,   // Near-black (like real cube plastic)
};

/**
 * Draw the next frame. Nothing runs while the cube stands still.
 */
const requestRender = () => {
  renderFrameId ??= requestAnimationFrame(() => {
    renderFrameId = null;
    renderer?.render(scene, camera);
  });
};

/**
 * Get face configuration for a given cube size
 */
const getFaceConfig = (size) => {
  const half = (size - 1) / 2;
  return {
    r: { axis: 'x', layer: half, direction: -1 },
    l: { axis: 'x', layer: -half, direction: 1 },
    u: { axis: 'y', layer: half, direction: -1 },
    d: { axis: 'y', layer: -half, direction: 1 },
    f: { axis: 'z', layer: half, direction: -1 },
    b: { axis: 'z', layer: -half, direction: 1 },
  };
};

/**
 * Create or retrieve the shared material pool
 */
const getSharedMaterials = () => {
  if (sharedMaterials) return sharedMaterials;

  const createMaterial = (color, isSticker = true) => new THREE.MeshStandardMaterial({
    color: color,
    roughness: isSticker ? 0.25 : 0.5,
    metalness: 0.0,
    flatShading: false,
    envMapIntensity: 0.3,
  });

  sharedMaterials = {
    right: createMaterial(COLORS.right, true),
    left: createMaterial(COLORS.left, true),
    up: createMaterial(COLORS.up, true),
    down: createMaterial(COLORS.down, true),
    front: createMaterial(COLORS.front, true),
    back: createMaterial(COLORS.back, true),
    inner: createMaterial(COLORS.inner, false),
  };

  return sharedMaterials;
};

const getSharedGeometry = () => {
  sharedGeometry ??= new RoundedBoxGeometry(
    CONFIG.pieceSize,
    CONFIG.pieceSize,
    CONFIG.pieceSize,
    3,
    CONFIG.cornerRadius
  );
  return sharedGeometry;
};

/**
 * Create a single cubie with colored faces
 */
const createCubie = (x, y, z, size) => {
  const half = (size - 1) / 2;

  const isRightFace = Math.abs(x - half) < 0.01;
  const isLeftFace = Math.abs(x + half) < 0.01;
  const isUpFace = Math.abs(y - half) < 0.01;
  const isDownFace = Math.abs(y + half) < 0.01;
  const isFrontFace = Math.abs(z - half) < 0.01;
  const isBackFace = Math.abs(z + half) < 0.01;

  const mats = getSharedMaterials();

  const materials = [
    isRightFace ? mats.right : mats.inner,
    isLeftFace ? mats.left : mats.inner,
    isUpFace ? mats.up : mats.inner,
    isDownFace ? mats.down : mats.inner,
    isFrontFace ? mats.front : mats.inner,
    isBackFace ? mats.back : mats.inner,
  ];

  const cubie = new THREE.Mesh(getSharedGeometry(), materials);
  cubie.position.set(x, y, z);

  // Store logical position for rotation tracking
  cubie.userData = {
    cubePos: { x, y, z },
    originalPos: { x, y, z }
  };

  return cubie;
};

/**
 * Create the full NxN cube
 */
const createCube = (size = 3) => {
  currentSize = size;
  currentFaceConfig = getFaceConfig(size);

  cubeGroup = new THREE.Group();
  pieces = [];

  const half = (size - 1) / 2;

  for (let xi = 0; xi < size; xi++) {
    for (let yi = 0; yi < size; yi++) {
      for (let zi = 0; zi < size; zi++) {
        // Only create visible pieces (those with at least one external face)
        const isExternal = xi === 0 || xi === size - 1 ||
                          yi === 0 || yi === size - 1 ||
                          zi === 0 || zi === size - 1;

        if (!isExternal) continue;

        // Convert grid index to centered position
        const x = xi - half;
        const y = yi - half;
        const z = zi - half;

        const cubie = createCubie(x, y, z, size);
        pieces.push(cubie);
        cubeGroup.add(cubie);
      }
    }
  }

  scene.add(cubeGroup);

  // Adjust camera for cube size
  updateCameraForSize(size);

  return cubeGroup;
};

/**
 * Update camera position based on cube size
 */
const updateCameraForSize = (size) => {
  if (!camera) return;

  // Far enough that no corner is cut off, whichever way the cube is turned
  const radius = (size * Math.sqrt(3)) / 2;
  const halfAngle = THREE.MathUtils.degToRad(CONFIG.fieldOfView / 2);
  camera.position.set(0, 0, radius / Math.sin(halfAngle));
  camera.lookAt(0, 0, 0);
};

/**
 * Get pieces belonging to a face, plus the inner layers for wide moves (depth > 1)
 */
const getPiecesForFace = (face, depth = 1) => {
  if (!currentFaceConfig) return [];
  const config = currentFaceConfig[face.toLowerCase()];
  if (!config) return [];

  const tolerance = 0.01;
  return pieces.filter(piece => {
    const pos = piece.userData.cubePos;
    return Math.abs(pos[config.axis] - config.layer) < depth - 1 + tolerance;
  });
};

/**
 * Animate a face rotation
 */
const animateFace = (face, clockwise = true) => {
  return new Promise((resolve) => {
    if (isAnimating) {
      animationQueue.push({ face, clockwise, resolve });
      return;
    }

    isAnimating = true;
    requestRender();
    if (!currentFaceConfig) {
      isAnimating = false;
      resolve();
      return;
    }

    const config = currentFaceConfig[face.toLowerCase()];
    if (!config) {
      isAnimating = false;
      resolve();
      return;
    }

    const facePieces = getPiecesForFace(face);
    if (facePieces.length === 0) {
      isAnimating = false;
      resolve();
      return;
    }

    // Create rotation group as child of cubeGroup
    const rotationGroup = new THREE.Group();
    cubeGroup.add(rotationGroup);

    // Move pieces to rotation group
    facePieces.forEach(piece => {
      cubeGroup.remove(piece);
      rotationGroup.add(piece);
    });

    // Animation parameters
    const targetAngle = (clockwise ? 1 : -1) * config.direction * Math.PI / 2;
    const duration = CONFIG.animationDuration;
    const startTime = performance.now();

    const easeOutExpo = (t) => t === 1 ? 1 : 1 - Math.pow(2, -10 * t);

    const animate = (currentTime) => {
      // resetCube/rebuildCube replaced cubeGroup mid-turn: drop this stale turn
      if (rotationGroup.parent !== cubeGroup) {
        resolve();
        return;
      }

      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const easedProgress = easeOutExpo(progress);
      const currentAngle = targetAngle * easedProgress;

      // Apply rotation based on axis
      rotationGroup.rotation[config.axis] = currentAngle;
      requestRender();

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        // Animation complete - finalize positions
        finishRotation(rotationGroup, facePieces, config, clockwise);
        isAnimating = false;
        requestRender();
        resolve();

        // Process queue
        if (animationQueue.length > 0) {
          const next = animationQueue.shift();
          animateFace(next.face, next.clockwise).then(next.resolve);
        }
      }
    };

    requestAnimationFrame(animate);
  });
};

/**
 * Finalize rotation - update piece positions and return to main group
 */
const finishRotation = (rotationGroup, facePieces, config, clockwise) => {
  rotationGroup.updateMatrix();

  facePieces.forEach(piece => {
    // Compute new position by applying rotationGroup's rotation
    const newPos = piece.position.clone().applyMatrix4(rotationGroup.matrix);

    // Round to nearest grid position (handles floating point errors)
    const half = (currentSize - 1) / 2;
    const roundToGrid = (val) => {
      // Round to nearest valid grid position
      const gridVal = Math.round(val * 2) / 2;
      return Math.max(-half, Math.min(half, gridVal));
    };

    const newX = roundToGrid(newPos.x);
    const newY = roundToGrid(newPos.y);
    const newZ = roundToGrid(newPos.z);

    // Update logical position
    piece.userData.cubePos = { x: newX, y: newY, z: newZ };

    // Remove from rotation group
    rotationGroup.remove(piece);
    piece.position.set(newX, newY, newZ);

    // Apply rotation to piece orientation using reusable matrices
    const targetAngle = (clockwise ? 1 : -1) * config.direction * Math.PI / 2;

    if (config.axis === 'x') {
      reusableMatrix1.makeRotationX(targetAngle);
    } else if (config.axis === 'y') {
      reusableMatrix1.makeRotationY(targetAngle);
    } else {
      reusableMatrix1.makeRotationZ(targetAngle);
    }

    reusableMatrix2.makeRotationFromEuler(piece.rotation);
    reusableMatrix1.multiply(reusableMatrix2);
    piece.rotation.setFromRotationMatrix(reusableMatrix1);

    cubeGroup.add(piece);
  });

  cubeGroup.remove(rotationGroup);
};

/**
 * Reset cube to solved state
 */
const resetCube = () => {
  cancelViewAnimation();
  if (cubeGroup) {
    scene.remove(cubeGroup);
  }
  pieces = [];
  animationQueue = [];
  isAnimating = false;
  requestRender();
  createCube(currentSize);

  setView(DEFAULT_VIEW.x, DEFAULT_VIEW.y);
};

/**
 * Show a solved cube with these moves done, seen from where it is seen now
 */
export const showMoves = (sequence) => {
  if (!cubeGroup) return;
  const { x, y } = cubeGroup.rotation;
  resetCube();
  setView(x, y);
  applyScramble(sequence);
};

/**
 * Rebuild cube with a new size
 */
export const rebuildCube = (newSize) => {
  currentSize = newSize;
  resetCube();
};

const MAX_TILT = Math.PI / 2;

/**
 * Turn the whole cube: y spins it, x tilts it at most to straight above or below
 */
const setView = (x, y) => {
  cubeGroup.rotation.x = THREE.MathUtils.clamp(x, -MAX_TILT, MAX_TILT);
  cubeGroup.rotation.y = y;
  requestRender();
};

const cancelViewAnimation = () => {
  if (viewAnimationFrameId) {
    cancelAnimationFrame(viewAnimationFrameId);
    viewAnimationFrameId = null;
  }
};

/**
 * Turn the view by hand, right away
 */
export const dragCubeView = (deltaX, deltaY) => {
  if (!cubeGroup) return;
  cancelViewAnimation();
  setView(cubeGroup.rotation.x + deltaX, cubeGroup.rotation.y + deltaY);
};

/**
 * Rotate entire cube view
 */
const rotateCubeView = (axis, angle) => {
  if (!cubeGroup) return;

  cancelViewAnimation();

  const duration = 150;
  const startTime = performance.now();
  const startRotation = cubeGroup.rotation[axis];
  const targetRotation =
    axis === 'x'
      ? THREE.MathUtils.clamp(startRotation + angle, -MAX_TILT, MAX_TILT)
      : startRotation + angle;

  requestRender();

  const animate = (currentTime) => {
    requestRender();
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);

    cubeGroup.rotation[axis] = startRotation + (targetRotation - startRotation) * eased;

    if (progress < 1) {
      viewAnimationFrameId = requestAnimationFrame(animate);
    } else {
      viewAnimationFrameId = null;
    }
  };

  viewAnimationFrameId = requestAnimationFrame(animate);
};

/**
 * Initialize the Three.js scene
 */
export const initThreeCube = async (container, size = 3) => {
  currentSize = size;

  // Initialize reusable matrix instances
  reusableMatrix1 = new THREE.Matrix4();
  reusableMatrix2 = new THREE.Matrix4();

  // Scene setup
  scene = new THREE.Scene();
  scene.background = null;

  // Camera
  const aspect = container.clientWidth / container.clientHeight;
  camera = new THREE.PerspectiveCamera(CONFIG.fieldOfView, aspect, 0.1, 1000);

  // Renderer with better quality
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
  });
  renderer.setSize(container.clientWidth, container.clientHeight);
  const matchScreen = () => renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  matchScreen();
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  // Phones take the drawing memory of a page in the background; three.js sets itself up
  // again when it comes back, but the picture is gone
  renderer.domElement.addEventListener("webglcontextrestored", requestRender);

  // Enhanced lighting for better visuals
  const ambientLight = new THREE.AmbientLight(0xffffff, 1.7);
  scene.add(ambientLight);

  // Key light (main)
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
  keyLight.position.set(2, 6, 8);
  scene.add(keyLight);

  // Fill light (softer, from opposite side)
  const fillLight = new THREE.DirectionalLight(0xffffff, 0.4);
  fillLight.position.set(-4, 4, -4);
  scene.add(fillLight);

  // Rim light (back light for edge definition)
  const rimLight = new THREE.DirectionalLight(0xffffff, 0.3);
  rimLight.position.set(0, -5, -8);
  scene.add(rimLight);

  // Create cube with specified size
  createCube(size);

  setView(DEFAULT_VIEW.x, DEFAULT_VIEW.y);

  requestRender();

  // Handle resize
  const handleResize = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    matchScreen();
    renderer.setSize(width, height);
    // Resizing clears the canvas; draw now so it does not blink
    renderer.render(scene, camera);
  };
  // Also catches layout changes that are not window resizes
  new ResizeObserver(handleResize).observe(container);
  // Zooming, or another screen, changes the dots per pixel but not always the size
  const watchScreen = () =>
    window
      .matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      .addEventListener("change", () => {
        handleResize();
        watchScreen();
      }, { once: true });
  watchScreen();

  return {
    rotateFace: animateFace,
    reset: resetCube,
    rotateCubeView,
    rebuildCube,
  };
};

/**
 * Apply a move instantly (for scrambles)
 */
const applyMoveInstant = (face, clockwise = true, depth = 1) => {
  if (!currentFaceConfig) return;
  const config = currentFaceConfig[face.toLowerCase()];
  if (!config) return;

  const facePieces = getPiecesForFace(face, depth);
  if (facePieces.length === 0) return;

  const targetAngle = (clockwise ? 1 : -1) * config.direction * Math.PI / 2;
  const sign = (clockwise ? 1 : -1) * config.direction;
  const half = (currentSize - 1) / 2;

  const roundToGrid = (val) => {
    const gridVal = Math.round(val * 2) / 2;
    return Math.max(-half, Math.min(half, gridVal));
  };

  facePieces.forEach(piece => {
    const pos = piece.userData.cubePos;
    let newX = pos.x, newY = pos.y, newZ = pos.z;

    // Rotate position around axis
    if (config.axis === 'x') {
      newY = -pos.z * sign;
      newZ = pos.y * sign;
    } else if (config.axis === 'y') {
      newX = pos.z * sign;
      newZ = -pos.x * sign;
    } else {
      newX = -pos.y * sign;
      newY = pos.x * sign;
    }

    piece.userData.cubePos = {
      x: roundToGrid(newX),
      y: roundToGrid(newY),
      z: roundToGrid(newZ)
    };
    piece.position.set(roundToGrid(newX), roundToGrid(newY), roundToGrid(newZ));

    // Apply rotation to piece orientation using reusable matrices
    if (config.axis === 'x') {
      reusableMatrix1.makeRotationX(targetAngle);
    } else if (config.axis === 'y') {
      reusableMatrix1.makeRotationY(targetAngle);
    } else {
      reusableMatrix1.makeRotationZ(targetAngle);
    }

    reusableMatrix2.makeRotationFromEuler(piece.rotation);
    reusableMatrix1.multiply(reusableMatrix2);
    piece.rotation.setFromRotationMatrix(reusableMatrix1);
  });
};

/**
 * Apply a full scramble sequence instantly
 */
export const applyScramble = (sequence) => {
  if (!cubeGroup) return;
  requestRender();

  sequence.forEach(token => {
    // Same token grammar as applyMoveToState: R, R', R2, Rw, 3Rw'
    const match = token.match(/^(\d)?([RLUDFB])(w)?([2'])?$/i);
    if (!match) return;
    const [, depthStr, face, wide, modifier] = match;
    const depth = wide ? parseInt(depthStr, 10) || 2 : 1;
    const turns = modifier === "2" ? 2 : 1;

    for (let i = 0; i < turns; i++) {
      applyMoveInstant(face.toLowerCase(), modifier !== "'", depth);
    }
  });
};

// Export functions
export const rotateFace = (face, prime = false) => {
  return animateFace(face, !prime);
};

export { resetCube, rotateCubeView };
