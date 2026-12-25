//--------------------------------------------------------------------------------------------------
// Project: Lander Test Environment
// Version: 1.5
// Date:    2026-12-24
// Author:  Rohin Gosling
// Description: Studio, scale reference, orbital sky and tracking inspection cameras.
//--------------------------------------------------------------------------------------------------

import * as THREE                                                                 from 'three';
import { GLTFLoader }                                                             from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls }                                                          from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment }                                                        from 'three/addons/environments/RoomEnvironment.js';
import { createExplorers }                                                        from '../crew/explorers.js';
import { createFieldOfView, DEFAULT_FOV, installKeyboardTravel, installRightDrag } from '../camera/navigation.js';
import { commanderView }                                                          from '../crew/seated.js';
import { createSpotlightRenderer }                                                from '../environment/spotlights.js';
import { TERRAIN_SIZE }                                                           from '../environment/terrain.js';

const CUTAWAY_LAYER = 1;

export async function loadModel ( id )
{
    const data   = document.getElementById ( id );
    const bytes  = Uint8Array.fromBase64 ? Uint8Array.fromBase64 ( data.textContent ) :
                   Uint8Array.from ( atob ( data.textContent ), character => character.charCodeAt ( 0 ) );
    const stream = new Blob ( [ bytes ] ).stream ().pipeThrough ( new DecompressionStream ( 'gzip' ) );
    data.remove ();
    return new GLTFLoader ().parseAsync ( await new Response ( stream ).arrayBuffer (), '' );
}

function starField ()
{
    const points  = [];
    const colours = [];
    const random  = THREE.MathUtils.seededRandom;
    random ( 149 );
    for ( let i = 0; i < 7400; i++ )
    {
        const angle = random () * 2 * Math.PI;
        const y     = 2 * random () - 1;
        const scale = Math.sqrt ( 1 - y * y );
        const light = 0.10 + 1.2 * random () ** 8;
        points.push ( Math.cos ( angle ) * scale * 160, y * 160, Math.sin ( angle ) * scale * 160 );
        colours.push ( light * ( 0.6 + 0.5 * random () ), light * .9, light );
    }
    const geometry = new THREE.BufferGeometry ();
    geometry.setAttribute ( 'position', new THREE.Float32BufferAttribute ( points, 3 ) );
    geometry.setAttribute ( 'color', new THREE.Float32BufferAttribute ( colours, 3 ) );
    const material = new THREE.PointsMaterial ( { size: 1.35, vertexColors: true, sizeAttenuation: false } );
    return new THREE.Points ( geometry, material );
}

export function createAeroshellCutaway ( model, renderer )
{
    const capsule    = model.scene.getObjectByName ( 'Capsule' );
    const skin       = capsule.getObjectByName ( 'Aeroshell' );
    const cargoLiner = capsule.getObjectByName ( '01_Cargo_pressure_liner_and_hatch_passages' );
    const upperLiner = capsule.getObjectByName ( '02_Crew_and_03_docking_pressure_liner' );
    const insideFace = capsule.getObjectByName ( 'Heat_shield_interior' );
    const rockets    = [ 1, 2, 3, 4 ].map ( number => capsule.getObjectByName ( 'Rocket_module_' + number ) );
    const plane      = new THREE.Plane ();
    const planes     = [ plane ];

    // Both liners share their finish with cabin equipment and external hardware.
    // Give just the two wall meshes a private copy before installing the lighting shaders.

    cargoLiner.material = upperLiner.material = cargoLiner.material.clone ();
    const materials = [ skin.material, cargoLiner.material ];

    // Three.js keeps the positive half of a clipping plane. In Capsule space
    // vehicle Y runs along local -X and vehicle Z runs along local +Z.

    const normals =
    {
        '+xz': new THREE.Vector3 (  1, 0,  0 ),
        '+xy': new THREE.Vector3 (  0, 0, -1 ),
        '-xz': new THREE.Vector3 ( -1, 0,  0 ),
        '-xy': new THREE.Vector3 (  0, 0,  1 )
    };
    return selection =>
    {
        const normal = normals [ selection ];

        // The removal clip hides the liner and reveals the shield with opposite
        // scale keys. A partial cut also needs the face, even during a refit.

        insideFace.visible = Boolean ( normal ) || cargoLiner.scale.x === 0;
        insideFace.scale.setScalar ( Number ( insideFace.visible ) );
        renderer.localClippingEnabled = Boolean ( normal );
        for ( const material of materials )
        {
            material.clipShadows    = Boolean ( normal );
            material.clippingPlanes = normal ? planes : null;
        }

        // Each mount carries the twin nozzles, cowl and plume channel. Its parent
        // lifts along the centreline, so the mount stays on the same side throughout.

        for ( const rocket of rockets ) rocket.visible = !normal || normal.dot ( rocket.position ) >= 0;
        if ( !normal ) return;

        // Anchor to the vehicle even when a landing pad tilts it or the shell
        // is temporarily scaled to zero by the separate removal animation.

        capsule.updateWorldMatrix ( true, false );
        plane.set ( normal, 0 ).applyMatrix4 ( capsule.matrixWorld );
    };
}

export function createScene ( model, crew, terrain, lights )
{
    const world     = document.getElementById ( 'world' );
    const renderer  = new THREE.WebGLRenderer ( { antialias: true, alpha: true } );
    const scene     = new THREE.Scene ();
    const vehicle   = new THREE.Group ();
    const cutaway   = createAeroshellCutaway ( model, renderer );
    const explorers = createExplorers ( model, crew, terrain );
    const stars     = starField ();
    const camera    = new THREE.PerspectiveCamera ( DEFAULT_FOV, 1, .02, 250 );
    const controls  = new OrbitControls ( camera, renderer.domElement );
    const keyboard  = installKeyboardTravel ( controls );
    const key       = new THREE.DirectionalLight ( 0xfff8eb );
    const rim       = new THREE.DirectionalLight ( 0xbdd9ff );
    const fill      = new THREE.HemisphereLight ( 0xe3ecff, 0xf4e2d0 );
    const bounce    = new THREE.DirectionalLight ( 0xebf4ff, 1 );
    const studio    = new RoomEnvironment ();
    const filter    = new THREE.PMREMGenerator ( renderer );
    scene.environment = filter.fromScene ( studio, .04 ).texture;
    filter.dispose ();
    studio.dispose ();

    world.append ( renderer.domElement );
    renderer.toneMapping          = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled    = true;
    renderer.shadowMap.type       = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    key.castShadow                = true;
    key.position.set ( -16, 24, 13 );
    key.target.position.set ( 0, 3, 0 );
    rim.position.set ( 7, 3, -10 );
    bounce.position.set ( 1, -6, 2 );
    const shadowExtent = TERRAIN_SIZE * .75;
    Object.assign ( key.shadow.camera,
    {
        left: -shadowExtent, right: shadowExtent, top: shadowExtent, bottom: -shadowExtent, near: .1, far: 65
    } );
    key.shadow.camera.updateProjectionMatrix ();
    key.shadow.mapSize.set ( 2048, 2048 );
    key.shadow.normalBias = .009;
    key.shadow.bias       = -.00016;
    key.shadow.radius     = 2.5;

    vehicle.add ( model.scene );
    for ( const group of [ vehicle, explorers.ground ] )
    {
        group.traverse ( part =>
        {
            if ( part.isMesh ) part.castShadow = part.receiveShadow = true;
        } );
    }
    scene.add ( key, key.target, rim, fill, bounce, vehicle, terrain.group, stars );
    const renderScene = createSpotlightRenderer ( renderer, scene, camera, terrain, lights );

    // Show the same occupant, hardware and animated lid in isolation. Only the
    // near half of the wall is omitted. No spacecraft visibility flags change.

    const compartment = vehicle.getObjectByName ( 'Port_toilet_compartment' );
    const cover       = vehicle.getObjectByName ( 'Toilet_privacy_cover' );
    const front       = compartment.getObjectByName ( 'Toilet_front_wall' );
    for ( const object of [ compartment, cover, key, rim, fill, bounce ] )
    {
        object.traverse ( part => part.layers.enable ( CUTAWAY_LAYER ) );
    }
    front.layers.disable ( CUTAWAY_LAYER );

    //----------------------------------------------------------------------------------------------
    // Keep the operator's pan and orbit offset while the selected target moves.
    //----------------------------------------------------------------------------------------------

    controls.minDistance    = .08;
    controls.maxDistance    = 130;
    controls.enableDamping  = true;
    controls.dampingFactor  = .18;
    controls.zoomToCursor   = true;
    let dirty               = true;
    let view                = 'overview';
    let landing             = true;
    let dim                 = false;
    let lastAnchor          = new THREE.Vector3 ();
    let lastDistance        = 0;
    const footAnchor        = new THREE.Vector3 ();
    const pads              = [ 1, 2, 3, 4 ].map ( index => vehicle.getObjectByName ( 'Gear_0' + index + '_Pad' ) );
    const local             = ( x, y, z ) => vehicle.localToWorld ( new THREE.Vector3 ( x, y, z ) );
    const station           = () => Number ( view.slice ( -1 ) ) - 1;
    const interior          = () => view.startsWith ( 'deck' ) || view === 'hinge' || view === 'commander';
    const overview          = () => view === 'overview' || view === 'site' || view === 'overhead';

    const fieldOfView = createFieldOfView ( camera );
    const commander   = vehicle.getObjectByName ( 'Couch_03' );
    const cockpit     = () => commanderView ( commander, camera.aspect );
    const cable       = vehicle.getObjectByName ( 'Crane_cable' );
    const parkedLine  = cable.scale.y;
    const payout      = () => cable.scale.y - parkedLine;
    const craneOffset = new THREE.Vector3 ( -1.62, -.99, -1.97 );

    function presetFov ()
    {
        if ( view === 'toilet' )
        {
            // Leave room for the camera controls on phones and for the lid
            // parked beside the opening on narrow portrait displays.

            const usable = Math.max ( .60, 1 - 112 / world.clientHeight );
            const span   = Math.max ( .26 / usable, .24 / camera.aspect );
            return Math.max ( DEFAULT_FOV, THREE.MathUtils.radToDeg ( 2 * Math.atan ( span ) ) );
        }
        if ( view === 'commander' ) return cockpit ().fov;
        if ( view === 'hinge' ) return 72;
        if ( view === 'deck1' || view === 'deck3' ) return 78;
        if ( view !== 'deck2' ) return DEFAULT_FOV;

        // Frame both rows across the aisle. Limit the wide-angle effect on tall screens.

        const aperture = THREE.MathUtils.clamp ( 1.8 / camera.aspect, .9, 2.2 );
        return THREE.MathUtils.radToDeg ( 2 * Math.atan ( aperture ) );
    }

    function anchor ()
    {
        if ( view === 'toilet' ) return local ( -2.05, 2.56, 0 );
        if ( view === 'crane' ) return local ( -.08, 3.24 - payout () / 2, -4.64 - payout () * .16 );
        if ( view.startsWith ( 'foot' ) ) return vehicle.localToWorld ( footAnchor.clone () );
        if ( view === 'port' ) return local ( 0, 9.5, 0 );
        if ( view.endsWith ( 'Ladder' ) ) return local ( 0, .87, view === 'crewLadder' ? 5.1 : -5.1 );
        if ( view === 'crew' || view === 'cargo' ) return local ( 0, 2.2, view === 'crew' ? 4 : -4 );
        if ( view === 'below' ) return local ( 0, -1.1, 0 );
        if ( view === 'hinge' ) return local ( 0, 5.49, 2.38 );
        if ( view === 'commander' ) return cockpit ().target;
        if ( interior () ) return [ local ( 0, 2.47, 0 ), local ( -.3, 4.65, 0 ), local ( 0, 9.1, 0 ) ] [ station () ];
        if ( view === 'site' || view === 'overhead' ) return new THREE.Vector3 ( 0, ( vehicle.position.y + 3.75 ) / 2, 0 );
        if ( !landing ) return local ( 0, 4.75, 0 );
        return new THREE.Vector3 ( 0, ( vehicle.position.y + 9.25 ) / 2, 0 );
    }

    function framingDistance ()
    {
        if ( view === 'crane' )
        {
            // Hold the close-up for short drops. Give the line and end fitting
            // room below the arm as the hoist approaches the surface.

            return Math.max ( 1, .56 + .78 * payout (), 1.06 / camera.aspect );
        }
        if ( view === 'overhead' )
        {
            const span = TERRAIN_SIZE * 1.15 / Math.min ( 1, camera.aspect );
            return span / ( 2 * Math.tan ( THREE.MathUtils.degToRad ( DEFAULT_FOV / 2 ) ) );
        }
        const width   = view === 'site' ? TERRAIN_SIZE * 1.7 : landing ? 14 : 19;
        const height  = view === 'site' ? TERRAIN_SIZE * 1.45 : landing ? 18 : 15;
        const ascent  = landing ? Math.max ( 0, vehicle.position.y - 2.25 ) : 0;
        return Math.max ( height + ascent, width / camera.aspect ) / ( 2 * Math.tan ( THREE.MathUtils.degToRad ( DEFAULT_FOV / 2 ) ) );
    }

    function illuminate ()
    {
        const cabin  = interior ();
        const dimmed = dim && view !== 'toilet';
        const scale  = cabin ? 0 : dimmed ? .055 : 1;
        key.intensity              = 2.60 * scale;
        rim.intensity              = 1.40 * scale;
        fill.intensity             = ( landing ? .56 : .32 ) * scale;
        bounce.intensity           = landing && view !== 'below' ? 0 : scale;
        scene.environmentIntensity = cabin ? .085 : dimmed ? .045 : .38;
        renderer.toneMappingExposure = cabin ? 1 : .69;
        terrain.group.visible = landing && view !== 'below';
        renderer.shadowMap.needsUpdate = dirty = true;
    }

    function frame ( name )
    {
        keyboard.reset ();
        view = name;
        camera.layers.set ( view === 'toilet' ? CUTAWAY_LAYER : 0 );

        // Frame the selected pad once. Keep the camera fixed relative to the capsule
        // while the gear moves, so the body also stays still in the close-up.

        if ( view.startsWith ( 'foot' ) )
        {
            vehicle.worldToLocal ( pads [ station () ].getWorldPosition ( footAnchor ) );
        }
        lastAnchor = anchor ();
        camera.up.set ( 0, 1, 0 );
        if ( !landing && [ 'crew', 'cargo', 'crane', 'crewLadder', 'cargoLadder', 'deck1', 'deck2', 'hinge', 'commander', 'toilet' ].includes ( view ) )
        {
            // Keep the nose as the vertical reference when aiming along Z or following the couches.

            camera.up.applyQuaternion ( vehicle.quaternion );
        }
        controls.enableDamping = false;
        controls.update ();
        controls.target.copy ( lastAnchor );
        if ( view === 'commander' )
        {
            camera.position.copy ( cockpit ().eye );
        }
        else if ( view === 'hinge' )
        {
            camera.position.copy ( local ( 2.48, 5.44, 1.35 ) );
        }
        else if ( interior () )
        {
            // Keep the cargo camera inside the doorway explorer's position.

            const positions = [ local ( 0, 2.04, 3.70 ), local ( 2.61, 6.39, 0 ), local ( 0, 6.93, 0 ) ];
            camera.position.copy ( positions [ station () ] );
            if ( landing && view === 'deck3' ) camera.up.set ( 0, 0, 1 );
        }
        else
        {
            const offsets =
            {
                crew:        [ 1.6, .26, 8.3 ],
                cargo:       [ -1.6, .26, -8.3 ],
                crewLadder:  [ 5.7, 1.2, 13.5 ],
                cargoLadder: [ -5.7, 1.2, -13.5 ],
                toilet:      [ -2.65, .65, 4.25 ],
                port:        [ -1.3, 5.7, 2.2 ],
                below:       [ 0, -19, .1 ]
            };
            const offset = new THREE.Vector3 ();
            if ( overview () )
            {
                lastDistance = framingDistance ();
                // Hold the port marker at the top as OrbitControls approaches its vertical limit.

                if ( view === 'overhead' ) offset.set ( .0001, 1, 0 );
                else if ( landing ) offset.set ( .47, view === 'site' ? .85 : .26, 1 );
                else offset.set ( .14, .72, 1 );
                offset.setLength ( lastDistance );
            }
            else if ( view === 'crane' )
            {
                lastDistance = framingDistance ();
                offset.copy ( craneOffset ).multiplyScalar ( lastDistance );
                offset.y = craneOffset.y;
            }
            else if ( view.startsWith ( 'foot' ) )
            {
                const x = station () < 2 ? -1 : 1;
                const z = [ 0, 3 ].includes ( station () ) ? -1 : 1;
                offset.set ( 2.25 * x, .47, 1.55 * z );
                controls.target.addScaledVector ( camera.up, .08 );
            }
            else offset.set ( ...offsets [ view ] );
            if ( !landing && !overview () ) offset.applyQuaternion ( vehicle.quaternion );
            camera.position.copy ( controls.target ).add ( offset );
        }
        fieldOfView.select ( view, presetFov () );
        controls.update ();
        controls.enableDamping = true;
        illuminate ();
    }

    function adjustDistance ()
    {
        if ( ( !overview () && view !== 'crane' ) || !lastDistance ) return;
        const distance = framingDistance ();
        const centre   = controls.target.clone ();
        if ( view === 'crane' ) centre.addScaledVector ( camera.up, craneOffset.y );
        camera.position.sub ( centre ).multiplyScalar ( distance / lastDistance ).add ( centre );
        lastDistance = distance;
    }

    function follow ()
    {
        const next = anchor ();
        adjustDistance ();
        const shift = next.clone ().sub ( lastAnchor );
        camera.position.add ( shift );
        controls.target.add ( shift );
        lastAnchor = next;
        renderer.shadowMap.needsUpdate = dirty = true;
    }

    function environment ( settings )
    {
        landing = settings.landing;
        dim     = settings.dim;
        world.classList.toggle ( 'space', !landing );
        stars.visible = !landing;
        explorers.update ( settings );
        illuminate ();
    }

    //----------------------------------------------------------------------------------------------
    // Render one frame for both the viewport and the capture. Both use the same vertical field of
    // view and take a centred crop of the wider projection. Only the backing buffer changes size.
    //----------------------------------------------------------------------------------------------

    const canvas = renderer.domElement;
    let capture  = null;

    function displaySize ()
    {
        capture = null;
        canvas.style.objectFit = '';
        renderer.setDrawingBufferSize ( world.clientWidth, world.clientHeight, Math.min ( window.devicePixelRatio, 2 ) );
    }

    function drawScene ( selection )
    {
        cutaway ( selection );
        stars.position.copy ( camera.position );
        if ( !capture ) return renderScene ();

        // Restore the live camera before any input, framing or tracking calculations.

        const aspect   = camera.aspect;
        const starSize = stars.material.size;
        try
        {
            camera.aspect = canvas.width / canvas.height;
            camera.updateProjectionMatrix ();
            stars.material.size = starSize * canvas.height / world.clientHeight;
            renderScene ();
        }
        finally
        {
            stars.material.size = starSize;
            camera.aspect = aspect;
            camera.updateProjectionMatrix ();
        }

        // The WebGL buffer can be reused synchronously before the browser presents it.

        const frame = capture;
        frame.ready = true;
        queueMicrotask ( () => frame.ready = false );
    }

    function endCapture ()
    {
        if ( !capture ) return;
        displaySize ();
        renderScene ();
    }

    function drawCapture ( context, selection )
    {
        const { width, height } = context.canvas;
        if ( capture?.width !== width || capture.height !== height )
        {
            const pixelRatio   = Math.min ( window.devicePixelRatio, 2 );
            const screenHeight = Math.floor ( world.clientHeight * pixelRatio );
            const bufferHeight = Math.max ( height, screenHeight );
            const bufferWidth  = Math.ceil ( bufferHeight * Math.max ( camera.aspect, width / height ) );
            if ( Math.max ( width, height ) > renderer.capabilities.maxTextureSize )
            {
                throw new Error ( 'Capture resolution exceeds the graphics device limit.' );
            }

            // Extreme portrait and panorama combinations can make the shared buffer much larger
            // than either view. In that case draw just the requested frame, then restore the view.

            const screenPixels = screenHeight * world.clientWidth * pixelRatio;
            const separate     = bufferWidth > renderer.capabilities.maxTextureSize ||
                                 bufferWidth * bufferHeight > 2 * Math.max ( screenPixels, width * height );
            capture = { width, height, separate, ready: false };
            canvas.style.objectFit = 'cover';
            renderer.setDrawingBufferSize ( separate ? width : bufferWidth, separate ? height : bufferHeight, 1 );
            const graphics = renderer.getContext ();
            if ( graphics.drawingBufferWidth !== canvas.width || graphics.drawingBufferHeight !== canvas.height )
            {
                endCapture ();
                throw new Error ( 'Unable to allocate the capture buffer. Try a smaller resolution.' );
            }
        }
        try
        {
            if ( !capture.ready || dirty ) drawScene ( selection );
            const sourceWidth = canvas.height * width / height;
            drawBackground ( context, landing );
            context.drawImage ( canvas, ( canvas.width - sourceWidth ) / 2, 0, sourceWidth, canvas.height,
                                0, 0, width, height );
        }
        finally
        {
            if ( capture.separate ) endCapture ();
        }
    }

    function resize ()
    {
        if ( !world.clientWidth || !world.clientHeight ) return;
        camera.aspect = world.clientWidth / world.clientHeight;
        fieldOfView.select ( view, presetFov () );
        displaySize ();
        adjustDistance ();
        dirty = true;
    }

    function invalidate ( shadows = false )
    {
        if ( shadows ) renderer.shadowMap.needsUpdate = true;
        dirty = true;
    }

    function render ( selection, time = performance.now () )
    {
        // Follow the reclining seat without resetting the operator's translation or momentum.

        if ( view === 'commander' )
        {
            const { eye, target, fov } = cockpit ();
            if ( lastAnchor.distanceToSquared ( target ) > 1e-12 )
            {
                const offset = controls.target.clone ().sub ( lastAnchor );
                camera.position.copy ( eye ).add ( offset );
                controls.target.copy ( target ).add ( offset );
                lastAnchor = target;
                fieldOfView.select ( view, fov );
                dirty = true;
            }
        }
        if ( view === 'crane' && dirty && lastAnchor.distanceToSquared ( anchor () ) > 1e-12 ) follow ();
        if ( keyboard.advance ( time ) ) dirty = true;
        controls.update ();
        if ( !dirty ) return;

        // Keep the outer skin and its fittings distinct at full-site distances.
        // Close inspection still needs the original 20 mm clipping plane.

        const distance = camera.position.distanceTo ( vehicle.position );
        const near     = Math.max ( .02, ( distance - TERRAIN_SIZE ) * .03 );
        if ( camera.near !== near )
        {
            camera.near = near;
            camera.updateProjectionMatrix ();
        }
        drawScene ( selection );
        drawAxes ( camera );
        dirty = false;
    }

    installRightDrag ( controls );
    controls.addEventListener ( 'change', () => invalidate () );
    new ResizeObserver ( resize ).observe ( world );
    resize ();
    return { vehicle, frame, fieldOfView, follow, environment, render, invalidate, drawCapture, endCapture };
}

//--------------------------------------------------------------------------------------------------
// Reproduce the CSS farthest-corner ellipse behind the transparent WebGL layer.
//--------------------------------------------------------------------------------------------------

function drawBackground ( context, landing )
{
    const { width, height } = context.canvas;
    const x = landing ? .46 : .20;
    const y = landing ? .44 : 1.10;
    context.save ();
    context.translate ( x * width, y * height );
    context.scale ( Math.SQRT2 * ( 1 - x ) * width, Math.SQRT2 * Math.max ( y, 1 - y ) * height );
    const sky = context.createRadialGradient ( 0, 0, 0, 0, 0, 1 );
    sky.addColorStop ( 0, landing ? '#3d4650' : '#22344b' );
    sky.addColorStop ( landing ? .55 : .43, landing ? '#242c35' : '#0b1422' );
    sky.addColorStop ( landing ? 1 : .85, landing ? '#14191f' : '#03060c' );
    context.fillStyle = sky;
    context.fillRect ( -1, -1, 2, 2 );
    context.restore ();
}

//--------------------------------------------------------------------------------------------------
// Draw the three world axes in camera space, rear first.
//--------------------------------------------------------------------------------------------------

function drawAxes ( camera )
{
    const context = document.getElementById ( 'axes' ).getContext ( '2d' );
    const axes    = [ new THREE.Vector3 ( 1, 0, 0 ), new THREE.Vector3 ( 0, 1, 0 ), new THREE.Vector3 ( 0, 0, 1 ) ];
    const inverse = camera.quaternion.clone ().invert ();
    const colours = [ '#ff9183', '#81dfb6', '#79baff' ];
    axes.forEach ( axis => axis.applyQuaternion ( inverse ) );
    context.clearRect ( 0, 0, 168, 168 );
    context.lineWidth = 3;
    context.textAlign = 'center';
    context.font = 'bold 23px Segoe UI, sans-serif';
    for ( const i of [ 0, 1, 2 ].sort ( ( first, second ) => axes [ first ].z - axes [ second ].z ) )
    {
        const { x, y } = axes [ i ];
        context.beginPath ();
        context.moveTo ( 84, 84 );
        context.lineTo ( 84 + 50 * x, 84 - 50 * y );
        context.strokeStyle = context.fillStyle = colours [ i ];
        context.stroke ();
        context.fillText ( 'XYZ' [ i ], 84 + 65 * x, 92 - 65 * y );
    }
}
