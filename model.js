/**
 * 3D Workbench Model — Observatory (RTS)
 * A vintage-modern brass-and-slate statistical telemetry console & observatory
 * dome: curved oscilloscope monitor with an animated 3D time-series wave ribbon,
 * calibration dials, and a slowly scanning brass telescope turret on top.
 */
export default function createModel(THREE, opts = {}) {
  const accent = opts.accent ?? 0x22d3ee;
  const group = new THREE.Group();
  group.name = 'ObservatoryModel';

  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x1b2434,
    metalness: 0.65,
    roughness: 0.34,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9a84e,
    metalness: 0.85,
    roughness: 0.22,
  });
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0x061522,
    emissive: accent,
    emissiveIntensity: 0.22,
    metalness: 0.15,
    roughness: 0.12,
  });
  const waveMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.8,
    metalness: 0.3,
    roughness: 0.08,
  });

  // Main oscilloscope console chassis
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.56, 0.72), chassisMat);
  consoleBox.position.set(0, 0.28, 0);
  group.add(consoleBox);

  // Brass front bezel frame
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.44, 0.06), brassMat);
  bezel.position.set(-0.1, 0.3, 0.35);
  group.add(bezel);

  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 0.068), screenMat);
  screen.position.set(-0.1, 0.3, 0.352);
  group.add(screen);

  // 3D animated time-series waveform bars on screen face
  const waveBars = [];
  const barCount = 14;
  const barGeo = new THREE.BoxGeometry(0.03, 0.04, 0.025);
  for (let i = 0; i < barCount; i++) {
    const bar = new THREE.Mesh(barGeo, waveMat);
    bar.position.set(-0.39 + (i / (barCount - 1)) * 0.58, 0.3, 0.395);
    group.add(bar);
    waveBars.push(bar);
  }

  // Right-side calibration knobs
  const knobs = [];
  for (let i = 0; i < 3; i++) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.06, 16), brassMat);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0.39, 0.44 - i * 0.14, 0.37);
    group.add(knob);
    knobs.push(knob);
  }

  // Observatory dome & scanning telescope turret mounted on top
  const turret = new THREE.Group();
  turret.position.set(0.04, 0.56, -0.02);
  group.add(turret);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.08, 28), brassMat);
  collar.position.y = 0.04;
  turret.add(collar);

  // Slotted dome hemisphere
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
    chassisMat
  );
  dome.position.y = 0.07;
  turret.add(dome);

  // Brass telescope tube emerging from dome
  const scopeGroup = new THREE.Group();
  scopeGroup.position.set(0, 0.22, 0.08);
  scopeGroup.rotation.x = -0.35;
  turret.add(scopeGroup);

  const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.078, 0.48, 18), brassMat);
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.z = 0.16;
  scopeGroup.add(scopeTube);

  const scopeLens = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.03, 18), lensMat);
  scopeLens.rotation.x = Math.PI / 2;
  scopeLens.position.z = 0.4;
  scopeGroup.add(scopeLens);

  return {
    group,
    animate(t, _dt, state = {}) {
      const speed = state.hovered || state.selected ? 2.0 : 0.8;
      turret.rotation.y = Math.sin(t * 0.55 * speed) * 0.85;
      scopeGroup.rotation.x = -0.35 + Math.sin(t * 0.9 * speed) * 0.12;

      for (let i = 0; i < waveBars.length; i++) {
        const x = i * 0.45;
        const y = Math.sin(t * 3.0 * speed + x) * 0.095 + Math.cos(t * 1.7 + x * 1.6) * 0.04;
        waveBars[i].position.y = 0.3 + y;
        waveBars[i].scale.y = 1.0 + Math.abs(y) * 9.0;
      }

      for (let i = 0; i < knobs.length; i++) {
        knobs[i].rotation.y = t * (0.4 + i * 0.25) * speed;
      }
    },
  };
}
