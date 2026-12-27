import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { TerminalState } from '../../services/api'
import { remainingMoves, yardUsed } from '../command-center/selectors'

export type ViewMode = '2D' | '3D'

export interface SceneLayers {
  labels: boolean
  cargo: boolean
  traffic: boolean
  routes: boolean
}

const colors = {
  water: '#668D9A',
  stone: '#D5D1C6',
  slate: '#3F626E',
  restricted: '#B84A39',
  available: '#A1A1AA',
  risk: '#A16207',
  rail: '#929790',
  buildings: '#DDDAD1',
}

const clamp = (value: number) =>
  Math.max(0, Math.min(1, value))

function material(color: string) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.86,
    metalness: 0.04,
  })
}

function box(
  parent: THREE.Object3D,
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  color: string,
) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    material(color),
  )

  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}

function beam(
  parent: THREE.Object3D,
  start: THREE.Vector3,
  end: THREE.Vector3,
  color: string,
  thickness = 0.09,
) {
  const direction = end.clone().sub(start)

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(thickness, direction.length(), thickness),
    material(color),
  )

  mesh.position.copy(start.clone().add(end).multiplyScalar(0.5))
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize(),
  )

  parent.add(mesh)
  return mesh
}

function createCrane() {
  const group = new THREE.Group()

  for (const x of [-0.75, 0.75]) {
    for (const z of [-0.65, 0.65]) {
      box(group, 0.12, 2.8, 0.12, x, 1.4, z, colors.slate)
    }

    beam(
      group,
      new THREE.Vector3(x, 0, -0.65),
      new THREE.Vector3(x, 2.8, 0.65),
      colors.slate,
    )

    beam(
      group,
      new THREE.Vector3(x, 2.8, -0.65),
      new THREE.Vector3(x, 0, 0.65),
      colors.slate,
    )
  }

  box(group, 1.75, 0.16, 0.16, 0, 2.8, -0.65, colors.slate)
  box(group, 1.75, 0.16, 0.16, 0, 2.8, 0.65, colors.slate)

  for (const x of [-0.68, 0.68]) {
    box(group, 0.12, 0.16, 3.8, x, 3.02, 0.8, colors.slate)
  }

  beam(
    group,
    new THREE.Vector3(0, 3.65, -0.7),
    new THREE.Vector3(0, 3.02, 2.5),
    colors.slate,
  )

  box(group, 0.15, 0.8, 0.15, 0, 3.2, -0.7, colors.slate)

  const trolley = box(
    group, 0.55, 0.2, 0.42,
    0, 2.85, 1.3, '#666F6D',
  )

  const hook = box(
    group, 0.035, 1.05, 0.035,
    0, 2.25, 1.3, '#646863',
  )

  group.userData.trolley = trolley
  group.userData.hook = hook

  return group
}

function createVessel() {
  const group = new THREE.Group()

  const hullShape = new THREE.Shape()

  hullShape.moveTo(-2.1, -0.65)
  hullShape.lineTo(1.45, -0.65)
  hullShape.lineTo(2.2, 0)
  hullShape.lineTo(1.45, 0.65)
  hullShape.lineTo(-2.1, 0.65)
  hullShape.closePath()

  const hull = new THREE.Mesh(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.38,
      bevelEnabled: false,
    }),
    material('#294C5B'),
  )

  const lowerHull = hull.clone()
  lowerHull.material = material('#A34F3D')
  lowerHull.position.y = -0.09
  lowerHull.scale.z = 0.35
  lowerHull.rotation.x = -Math.PI / 2
  group.add(lowerHull)

  hull.rotation.x = -Math.PI / 2
  group.add(hull)

  box(group, 3.1, 0.07, 1.16, -0.1, 0.43, 0, '#E5E5DF')
  box(group, 0.68, 0.65, 1.03, -1.55, 0.65, 0, '#F0EEE7')
  box(group, 0.7, 0.08, 0.8, -1.55, 1.01, 0, '#CFD4D0')

  box(group, 0.06, 0.5, 0.06, -1.55, 1.22, 0, '#929B97')

  for (const z of [-0.52, 0.52]) {
    for (let i = 0; i < 3; i++) {
      box(
        group, 0.11, 0.12, 0.025,
        -1.75 + i * 0.18, 0.84, z,
        '#30464D',
      )
    }
  }

  const cargo: THREE.Mesh[] = []

  for (let i = 0; i < 8; i++) {
    cargo.push(
      box(
        group,
        0.58, 0.28, 0.43,
        -0.75 + (i % 4) * 0.66,
        0.62,
        i < 4 ? -0.26 : 0.26,
        ['#597D83', '#B88B52', '#A85D49', '#A4AAA1'][i % 4],
      )
    )
  }

  group.userData.hull = hull
  group.userData.cargo = cargo

  return group
}

function createTrain() {
  const group = new THREE.Group()

  box(group, 1.35, 0.48, 0.65, 0, 0.28, 0, '#70818A')

  for (let i = 1; i < 6; i++) {
    box(
      group, 1.45, 0.38, 0.66,
      -i * 1.6, 0.26, 0, '#C4C8BD',
    )
  }

  return group
}

function createTruck() {
  const group = new THREE.Group()

  box(group, 0.5, 0.4, 0.36, 0.55, 0.22, 0, '#ECEBE5')
  box(group, 0.9, 0.15, 0.36, -0.15, 0.18, 0, '#617982')
  group.userData.payload = box(
    group, 0.85, 0.32, 0.36,
    -0.15, 0.4, 0, '#A66E46'
  )

  box(
    group, 0.025, 0.15, 0.26,
    0.81, 0.31, 0, '#35474E'
  )

  for (const x of [-0.45, 0.18, 0.55]) {
    for (const z of [-0.19, 0.19]) {
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 0.07, 10),
        material('#4B514F'),
      )

      wheel.rotation.x = Math.PI / 2
      wheel.position.set(x, 0.12, z)
      group.add(wheel)
    }
  }

  return group
}

interface SceneAsset {
  group: THREE.Group
  target: THREE.Vector3
}

export function createTerminalScene(
  host: HTMLDivElement,
  onSelect: (id: string) => void,
  onHover: (id: string | null) => void,
) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#EFECE6')

  const camera = new THREE.OrthographicCamera(
    -16, 16, 10, -10, 0.1, 200,
  )

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
  })

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setClearColor('#EFECE6')
  renderer.outputColorSpace = THREE.SRGBColorSpace

  host.appendChild(renderer.domElement)

  scene.add(new THREE.AmbientLight('#FFFFFF', 0.85))

  const sunlight = new THREE.DirectionalLight('#FFF8E8', 2.0)
  sunlight.position.set(-12, 25, 18)
  scene.add(sunlight)

  const fill = new THREE.DirectionalLight('#DFE6E9', 0.45)
  fill.position.set(14, 10, -12)
  scene.add(fill)

  const controls = new OrbitControls(camera, renderer.domElement)

  controls.enableDamping = true
  controls.dampingFactor = 0.12
  controls.minZoom = 0.65
  controls.maxZoom = 3
  controls.maxPolarAngle = Math.PI / 2.25

  let currentMode: ViewMode = '3D'

  function resetView(mode = currentMode) {
    currentMode = mode

    controls.target.set(0, 0, 0)

    camera.position.set(
      mode === '3D' ? -20 : 0,
      mode === '3D' ? 22 : 32,
      mode === '3D' ? 25 : 0.001,
    )

    controls.enableRotate = mode === '3D'
    controls.minPolarAngle = 0
    camera.zoom = 1
    camera.updateProjectionMatrix()
    controls.update()
  }

  resetView()

  const infrastructure = new THREE.Group()
  scene.add(infrastructure)

  box(infrastructure, 29, 0.55, 19, 0, -0.65, 2.8, colors.water)
  box(infrastructure, 25, 0.72, 11.4, 0, -0.35, -2.7, colors.stone)

  box(infrastructure, 25, 0.1, 0.24, 0, 0.05, 3, '#B9B7AE')
  box(infrastructure, 25, 0.025, 1.5, 0, 0.02, 0.1, '#C6C8C2')

  for (let i = 0; i < 30; i++) {
    box(
      infrastructure, 0.42, 0.025, 0.045,
      -12 + i * 0.82, 0.045, 0.1, '#EAE9E1',
    )
  }

  const railGroup = new THREE.Group()
  scene.add(railGroup)

  for (const z of [-7.25, -6.05]) {
    for (const offset of [-0.18, 0.18]) {
      box(railGroup, 24, 0.045, 0.045, 0, 0.06, z + offset, colors.rail)
    }

    for (let i = 0; i < 64; i++) {
      box(
        railGroup, 0.075, 0.035, 0.65,
        -11.8 + i * 0.37, 0.035, z, '#AAA99E',
      )
    }
  }

  for (let i = 0; i < 3; i++) {
    box(
      infrastructure, 1.15, 0.85, 1.35,
      -11.3 + i * 1.5, 0.45, -4.9, colors.buildings,
    )
  }

  for (let i = 0; i < 28; i++) {
    box(
      infrastructure, 0.09, 0.22, 0.09,
      -12.15 + i * 0.9, 0.13, 2.88, '#969C96',
    )
  }

  const routePoints = [
    new THREE.Vector3(-11.5, 0.075, 0.1),
    new THREE.Vector3(11.5, 0.075, 0.1),
  ]

  const route = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(routePoints),
    new THREE.LineDashedMaterial({
      color: '#64748B',
      dashSize: 0.4,
      gapSize: 0.28,
    }),
  )

  route.computeLineDistances()
  scene.add(route)

  const assets = new Map<string, SceneAsset>()

  let running = false
  let wasReplaying = false
  let playbackSpeed = 10
  let snapPositions = true
  let previousState: TerminalState | null = null

  const departures = new Map<string, {
    x: number
    time: number
  }>()

  interface CargoFlight {
    mesh: THREE.Mesh
    path: THREE.Vector3[]
    elapsed: number
    duration: number
  }

  const flights: CargoFlight[] = []

  function removeFlight(flight: CargoFlight) {
    scene.remove(flight.mesh)
    flight.mesh.geometry.dispose()

    if (flight.mesh.material instanceof THREE.Material) {
      flight.mesh.material.dispose()
    }
  }

  function clearFlights() {
    flights.forEach(removeFlight)
    flights.length = 0
  }

  function ensureAsset(
    id: string,
    build: () => THREE.Group,
  ) {
    const existing = assets.get(id)
    if (existing) return existing

    const group = build()
    group.userData.assetId = id
    scene.add(group)

    const asset = {
      group,
      target: new THREE.Vector3(),
    }

    assets.set(id, asset)
    return asset
  }

  function setPosition(
    asset: SceneAsset,
    x: number,
    y: number,
    z: number,
  ) {
    asset.target.set(x, y, z)

    if (snapPositions || !asset.group.userData.initialized) {
      asset.group.position.copy(asset.target)
      asset.group.userData.initialized = true
    }
  }

  function berthX(id: string | null | undefined, state: TerminalState) {
    const index = (state.berths ?? []).findIndex(b => b.id === id)
    return -9 + Math.max(0, index) * 6
  }

  function sync(
    state: TerminalState,
    layers: SceneLayers,
    playing = true,
    speed = 10,
    replaying = false,
  ) {
    running = playing
    playbackSpeed = Math.max(1, speed)

    const now = state.time_s ?? 0
    const before = previousState
    const playbackModeChanged = wasReplaying !== replaying
    wasReplaying = replaying

    const changedScenario =
      before !== null && (
        before.scenario_id !== state.scenario_id ||
        now < before.time_s ||
        (state.revision ?? 0) < (before.revision ?? 0)
      )

    const advanced =
      before !== null &&
      now > before.time_s &&
      !changedScenario &&
      !replaying &&
      !playbackModeChanged

    snapPositions = !before ||
      changedScenario ||
      replaying ||
      playbackModeChanged || (
      !playing && advanced
    )

    if (changedScenario || playbackModeChanged || replaying) {
      clearFlights()
      departures.clear()
    }

    if (!layers.cargo || snapPositions) {
      clearFlights()
    }
    const visible = new Set<string>()

    for (const berth of state.berths ?? []) {
      const asset = ensureAsset(
        berth.id,
        () => {
          const group = new THREE.Group()
          box(group, 4.7, 0.025, 0.18, 0, 0.02, 0, '#BFC4BC')
          return group
        },
      )

      visible.add(berth.id)
      setPosition(asset, berthX(berth.id, state), 0.08, 2.6)
    }

    for (const crane of state.cranes ?? []) {
      const asset = ensureAsset(crane.id, createCrane)

      visible.add(crane.id)
      setPosition(asset, berthX(crane.berth_id, state), 0.06, 1.5)

      const failed = crane.status === 'out_of_service'

      asset.group.traverse(object => {
        if (object instanceof THREE.Mesh &&
            object.material instanceof THREE.MeshStandardMaterial) {
          object.material.color.set(
            failed
              ? colors.restricted
              : crane.status === 'operating'
                ? '#B58A45'
                : '#687F83'
          )
        }
      })

      const trolley = asset.group.userData.trolley as THREE.Mesh
      const hook = asset.group.userData.hook as THREE.Mesh

      asset.group.userData.operating =
        crane.status === 'operating'

      if (snapPositions || crane.status !== 'operating') {
        trolley.position.z = 1.3
        hook.position.z = 1.3
        hook.position.y = 2.25
      }

    }

    const incoming = (state.vessels ?? [])
      .filter(v =>
        !v.assigned_berth_id &&
        v.status !== 'departed' &&
        (
          v.status === 'waiting' ||
          v.arrival_time_s <= now + 240
        )
      )
      .sort((a, b) => a.arrival_time_s - b.arrival_time_s)

    for (const vessel of state.vessels ?? []) {
      if (vessel.status === 'departed') {
        const previousVessel = before?.vessels?.find(
          v => v.id === vessel.id
        )

        if (advanced && previousVessel?.assigned_berth_id &&
            previousVessel.status !== 'departed') {
          departures.set(vessel.id, {
            x: berthX(previousVessel.assigned_berth_id, state),
            time: now,
          })
        }

        const departure = departures.get(vessel.id)

        if (departure && now - departure.time < 90) {
          const asset = ensureAsset(vessel.id, createVessel)
          const progress = clamp((now - departure.time) / 90)

          visible.add(vessel.id)

          setPosition(
            asset,
            departure.x + progress * 10,
            0,
            4.1 + progress * 7,
          )
        }

        continue
      }

      if (!vessel.assigned_berth_id &&
          !incoming.some(v => v.id === vessel.id)) {
        continue
      }

      const asset = ensureAsset(vessel.id, createVessel)

      visible.add(vessel.id)

      let x = berthX(vessel.assigned_berth_id, state)
      let z = 4.1

      if (vessel.status === 'reberthing') {
        const target = berthX(vessel.reberth_target_id, state)
        const progress = clamp(
          1 - ((vessel.reberth_due_s ?? now) - now) / 90
        )

        x += (target - x) * progress
        z += Math.sin(progress * Math.PI) * 2.3
      } else if (!vessel.assigned_berth_id) {
        const index = incoming.findIndex(v => v.id === vessel.id)
        x = -9 + (index % 4) * 6

        const distance = clamp(
          (vessel.arrival_time_s - now) / 240
        )

        z = 7.3 +
          Math.floor(index / 4) * 1.8 +
          distance * 3
      }

      setPosition(asset, x, 0, z)

      const failed = (state.cranes ?? []).some(c =>
        c.berth_id === vessel.assigned_berth_id &&
        c.status === 'out_of_service'
      )

      const hull = asset.group.userData.hull as THREE.Mesh

      if (hull.material instanceof THREE.MeshStandardMaterial) {
        hull.material.color.set(
          failed ? '#B84A39' : '#294C5B'
        )
      }

      const cargo = asset.group.userData.cargo as THREE.Mesh[]
      const moves = remainingMoves(state, vessel.id)

      cargo.forEach((block, index) => {
        block.visible = layers.cargo && index < moves
      })

    }

    for (const [index, yard] of (state.yards ?? []).entries()) {
      const asset = ensureAsset(
        yard.id,
        () => {
          const group = new THREE.Group()

          box(group, 5, 0.03, 3.2, 0, 0, 0, '#CECDC4')

          const blocks: THREE.Mesh[] = []

          for (let i = 0; i < yard.capacity_teu; i++) {
            const column = i % 6
            const row = Math.floor(i / 6)

            blocks.push(
              box(
                group, 0.65, 0.28, 0.65,
                -1.95 + column * 0.75,
                0.18 + Math.floor(row / 4) * 0.29,
                -1.05 + (row % 4) * 0.72,
                '#B7C0BB',
              )
            )
          }

          group.userData.blocks = blocks
          return group
        },
      )

      visible.add(yard.id)
      setPosition(asset, -9 + index * 6, 0.04, -3.3)

      const used = yardUsed(state, yard.id)
      const risk = used / yard.capacity_teu >= 0.8

      const blocks = asset.group.userData.blocks as THREE.Mesh[]

      blocks.forEach((block, i) => {
        block.visible = layers.cargo && i < used

        if (block.material instanceof THREE.MeshStandardMaterial) {
          block.material.color.set(
            risk
              ? '#BC9557'
              : ['#6F9399', '#B1B5A8', '#8196A1', '#AD7560'][i % 4]
          )
        }
      })

    }

    for (const [i, truck] of (state.trucks ?? []).entries()) {
      const asset = ensureAsset(truck.id, createTruck)

      visible.add(truck.id)

      let x = -11 + i * 1.2

      if (
        truck.task_due_s != null &&
        (
          truck.location === 'outbound' ||
          truck.location === 'returning'
        )
      ) {
        const start = truck.task_started_s ?? now

        const progress = clamp(
          (now - start) /
          Math.max(1, truck.task_due_s - start)
        )

        x = -11 + (
          truck.location === 'returning'
            ? 1 - progress
            : progress
        ) * 22
      }

      const payload = asset.group.userData.payload as THREE.Mesh
      payload.visible = layers.cargo && !!truck.active_container_id

      if (truck.status === 'out_of_service' &&
          asset.group.userData.initialized) {
        x = asset.group.position.x
      }

      asset.group.rotation.y =
        truck.location === 'returning' ? Math.PI : 0

      setPosition(
        asset, x, 0.06,
        truck.location === 'returning' ? 0.65 : 0.05
      )
    }

    const activeTrains = (state.trains ?? [])
      .filter(t =>
        t.arrived_at_s == null &&
        (
          t.departed_at_s != null ||
          t.departure_time_s <= now + 300
        )
      )
      .sort((a, b) => a.departure_time_s - b.departure_time_s)

    for (const [i, train] of activeTrains.entries()) {
      if (i >= 2) continue

      const asset = ensureAsset(train.id, createTrain)

      visible.add(train.id)

      const departed = train.departed_at_s != null

      const progress = departed
        ? clamp(
            (now - (train.departed_at_s ?? now)) /
            Math.max(1, 180 + Number(train.delay_s ?? 0))
          )
        : 0

      setPosition(
        asset,
        9 + progress * 10,
        0.08,
        -7.25 + (i % 2) * 1.2,
      )

    }

    assets.forEach((asset, id) => {
      const isTruck = (state.trucks ?? []).some(t => t.id === id)
      const isTrain = (state.trains ?? []).some(t => t.id === id)

      asset.group.visible =
        visible.has(id) &&
        (!isTruck && !isTrain || layers.traffic)

    })

    route.visible = layers.routes

    if (before && advanced && running && layers.cargo) {
      const oldCargo = new Map(
        (before.containers ?? []).map(c => [c.id, c])
      )

      for (const cargo of state.containers ?? []) {
        const old = oldCargo.get(cargo.id)

        if (
          !old ||
          old.location_type !== 'vessel' ||
          cargo.location_type !== 'yard' ||
          !cargo.location_id
        ) continue

        const ship = assets.get(old.vessel_id)
        const yard = assets.get(cargo.location_id)

        if (!ship || !yard || flights.length >= 16) continue

        const start = ship.group.position.clone()
        start.y = 0.85

        const destination = yard.target.clone()
        destination.y = 0.45

        const lifted = start.clone()
        lifted.y = 2.65

        const across = destination.clone()
        across.y = 2.65

        const mesh = box(
          scene, 0.58, 0.28, 0.43,
          start.x, start.y, start.z,
          '#B88B52'
        )

        flights.push({
          mesh,
          path: [start, lifted, across, destination],
          elapsed: 0,
          duration: THREE.MathUtils.clamp(
            24 / playbackSpeed, 0.45, 4
          ),
        })
      }
    }

    previousState = state
  }

  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()

  function pick(event: PointerEvent) {
    const rect = renderer.domElement.getBoundingClientRect()

    pointer.set(
      (event.clientX - rect.left) / rect.width * 2 - 1,
      -(event.clientY - rect.top) / rect.height * 2 + 1,
    )

    raycaster.setFromCamera(pointer, camera)

    const groups = Array.from(assets.values())
      .filter(asset => asset.group.visible)
      .map(asset => asset.group)

    const hits = raycaster.intersectObjects(groups, true)

    for (const hit of hits) {
      let object: THREE.Object3D | null = hit.object

      let visible = true

      for (
        let parent: THREE.Object3D | null = object;
        parent;
        parent = parent.parent
      ) {
        if (!parent.visible) {
          visible = false
          break
        }
      }

      if (!visible) continue

      while (object) {
        if (object.userData.assetId) {
          return object.userData.assetId as string
        }

        object = object.parent
      }
    }

    return null
  }

  let startX = 0
  let startY = 0

  let hoverPoint: PointerEvent | null = null
  let currentHover: string | null = null
  let lastHoverCheck = 0

  function publishHover(id: string | null) {
    renderer.domElement.style.cursor = id ? 'pointer' : 'grab'

    if (currentHover !== id) {
      currentHover = id
      onHover(id)
    }
  }

  function pointerDown(event: PointerEvent) {
    startX = event.clientX
    startY = event.clientY
    hoverPoint = null
    publishHover(null)
  }

  function pointerUp(event: PointerEvent) {
    if (
      Math.hypot(
        event.clientX - startX,
        event.clientY - startY
      ) > 5
    ) return

    const id = pick(event)

    if (id) onSelect(id)
  }

  function pointerMove(event: PointerEvent) {
    if (event.buttons !== 0 || event.pointerType === 'touch') {
      hoverPoint = null
      publishHover(null)
      return
    }

    if (
      !hoverPoint &&
      event.movementX === 0 &&
      event.movementY === 0
    ) return

    hoverPoint = event
    publishHover(pick(event))
  }

  function pointerLeave() {
    hoverPoint = null
    publishHover(null)
  }

  renderer.domElement.addEventListener('pointerdown', pointerDown)
  renderer.domElement.addEventListener('pointerup', pointerUp)
  renderer.domElement.addEventListener('pointermove', pointerMove)
  renderer.domElement.addEventListener('pointerleave', pointerLeave)
  renderer.domElement.addEventListener('pointercancel', pointerLeave)

  function resize() {
    const width = Math.max(host.clientWidth, 1)
    const height = Math.max(host.clientHeight, 1)

    const aspect = width / height
    const halfHeight = Math.max(9.8, 15.5 / aspect)

    camera.left = -halfHeight * aspect
    camera.right = halfHeight * aspect
    camera.top = halfHeight
    camera.bottom = -halfHeight

    camera.updateProjectionMatrix()

    renderer.setSize(width, height)
  }

  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()

  let animationFrame = 0
  let previous = performance.now()

  function render(now: number) {
    const dt = Math.min((now - previous) / 1000, 0.05)
    previous = now

    if (running) {
      const smoothing = 1 - Math.exp(
        -dt * playbackSpeed / 8
      )

      assets.forEach(asset => {
        asset.group.position.lerp(asset.target, smoothing)
      })

      for (let i = flights.length - 1; i >= 0; i--) {
        const flight = flights[i]

        flight.elapsed += dt

        const progress = clamp(
          flight.elapsed / flight.duration
        )

        const position = progress * (flight.path.length - 1)

        const index = Math.min(
          flight.path.length - 2,
          Math.floor(position)
        )

        const local = position - index
        const eased = local * local * (3 - 2 * local)

        flight.mesh.position.lerpVectors(
          flight.path[index],
          flight.path[index + 1],
          eased
        )

        if (progress >= 1) {
          removeFlight(flight)
          flights.splice(i, 1)
        }
      }

      assets.forEach(asset => {
        if (!asset.group.userData.operating) return

        const trolley = asset.group.userData.trolley as THREE.Mesh
        const hook = asset.group.userData.hook as THREE.Mesh

        if (!trolley || !hook) return

        const cargo = flights.find(flight =>
          Math.abs(
            flight.path[0].x - asset.group.position.x
          ) < 2.5
        )

        const target = cargo
          ? THREE.MathUtils.clamp(
              cargo.mesh.position.z - asset.group.position.z,
              -0.6,
              2.4
            )
          : 1.3

        trolley.position.z = THREE.MathUtils.lerp(
          trolley.position.z, target, smoothing
        )

        hook.position.z = trolley.position.z
      })
    }

    controls.update()
    renderer.render(scene, camera)

    if (hoverPoint && now - lastHoverCheck >= 75) {
      lastHoverCheck = now
      publishHover(pick(hoverPoint))
    }

    animationFrame = requestAnimationFrame(render)
  }

  animationFrame = requestAnimationFrame(render)

  return {
    sync,

    setView(mode: ViewMode) {
      resetView(mode)
    },

    zoom(amount: number) {
      camera.zoom = THREE.MathUtils.clamp(
        camera.zoom * amount, 0.65, 3,
      )

      camera.updateProjectionMatrix()
    },

    reset() {
      resetView()
    },

    fit() {
      resetView()
      resize()
    },

    dispose() {
      cancelAnimationFrame(animationFrame)

      clearFlights()
      observer.disconnect()
      controls.dispose()

      renderer.domElement.removeEventListener('pointerdown', pointerDown)
      renderer.domElement.removeEventListener('pointerup', pointerUp)
      renderer.domElement.removeEventListener('pointermove', pointerMove)
      renderer.domElement.removeEventListener('pointerleave', pointerLeave)
      renderer.domElement.removeEventListener('pointercancel', pointerLeave)

      scene.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          object.geometry.dispose()

          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material]

          materials.forEach(m => m.dispose())
        }
      })

      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
