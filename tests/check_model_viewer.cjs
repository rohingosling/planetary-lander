//--------------------------------------------------------------------------------------------------
// Name:        Lander Test Environment checks
// Version:     1.4
// Date:        2026-12-24
// Author:      Rohin Gosling
// Description: Compare the offline viewer controls and contact solver against the actual LOD0 mesh.
// Usage:       node tests/check_model_viewer.cjs with three and esbuild installed under .build.
//--------------------------------------------------------------------------------------------------

const assert            = require ( 'node:assert/strict' );
const { readFile }      = require ( 'node:fs/promises' );
const { resolve }       = require ( 'node:path' );
const { pathToFileURL } = require ( 'node:url' );
const { buildSync }     = require ( '../.build/node_modules/esbuild' );
const THREE             = require ( '../.build/node_modules/three/build/three.module.js' );
const { GLTFLoader }    = require ( '../.build/node_modules/three/examples/jsm/loaders/GLTFLoader.js' );
const { OrbitControls } = require ( '../.build/node_modules/three/examples/jsm/controls/OrbitControls.js' );

const ROOT         = resolve ( __dirname, '..' );
const DEPENDENCIES = resolve ( ROOT, '.build/node_modules' );
const SITE         = { seed: 37, roughness: .24, boulders: true, count: 192, minimum: .18, maximum: 1.1 };
const FLAT         = { ...SITE, roughness: 0, boulders: false };
const LARGE_ROCKS  = { ...SITE, minimum: 2, maximum: 2 };

function near ( actual, expected, label, tolerance = .001 )
{
    assert ( Math.abs ( actual - expected ) <= tolerance, `${label} expected ${expected}, got ${actual}` );
}

// Bundle the controls under test, sharing the loader's Three.js instance.

function loadViewer ()
{
    const modules = [
        'simulation/gear', 'simulation/descent', 'environment/terrain', 'environment/lights',
        'environment/spotlights', 'mechanisms/mechanisms', 'mechanisms/ladders',
        'crew/seated', 'crew/explorers', 'camera/navigation', 'rendering/scene'
    ];
    const source  = modules.map ( name => `export * from './src/lander-test-environment/${name}.js';` ).join ( '\n' );
    const bundle  = buildSync (
    {
        stdin:     { contents: source, resolveDir: ROOT },
        bundle:    true,
        format:    'esm',
        platform:  'node',
        write:     false,
        nodePaths: [ DEPENDENCIES ],
        external:  [ 'file:*' ],
        alias:
        {
            'three/addons': resolve ( DEPENDENCIES, 'three/examples/jsm' ),
            three:          pathToFileURL ( resolve ( DEPENDENCIES, 'three/build/three.module.js' ) ).href
        }
    } );
    return import ( 'data:text/javascript;base64,' + Buffer.from ( bundle.outputFiles [ 0 ].contents ).toString ( 'base64' ) );
}

//--------------------------------------------------------------------------------------------------
// Check the projected angle as well as the saved value for each camera preset.
//--------------------------------------------------------------------------------------------------

function checkFieldOfView ( viewer )
{
    const camera      = new THREE.PerspectiveCamera ();
    const fieldOfView = viewer.createFieldOfView ( camera );
    function checkAngle ( degrees )
    {
        const scale = camera.projectionMatrix.elements [ 5 ];
        near ( THREE.MathUtils.radToDeg ( 2 * Math.atan ( 1 / scale ) ), degrees, 'Vertical field of view' );
        assert ( fieldOfView.maximum >= degrees );
    }

    fieldOfView.select ( 'overview' );
    checkAngle ( 34 );
    assert.equal ( fieldOfView.maximum, 120 );
    fieldOfView.set ( 90 );
    checkAngle ( 90 );
    fieldOfView.select ( 'commander', 132.4 );
    checkAngle ( 132.4 );
    fieldOfView.set ( 130 );
    fieldOfView.select ( 'commander', 85.7 );
    checkAngle ( 130 );
    fieldOfView.set ( 120 );
    assert.equal ( fieldOfView.maximum, 130 );
    checkAngle ( 120 );
    fieldOfView.restore ();
    checkAngle ( 85.7 );
    fieldOfView.select ( 'overview' );
    checkAngle ( 90 );
    fieldOfView.reset ();
    checkAngle ( 34 );
}

//--------------------------------------------------------------------------------------------------
// At 7 m with a 90° field of view, 20 pixels on this canvas correspond to 1 m.
//--------------------------------------------------------------------------------------------------

function checkRightDrag ( viewer )
{
    const camera   = new THREE.PerspectiveCamera ( 90, 1 );
    const start    = new THREE.Vector3 ( 6, 3, 2 );
    const canvas   = new EventTarget ();
    camera.position.copy ( start );
    const controls = new OrbitControls ( camera );
    camera.updateMatrixWorld ();
    const rotation = camera.quaternion.clone ();
    canvas.clientHeight      = 280;
    canvas.setPointerCapture = pointerId => assert.equal ( pointerId, 1 );
    controls.domElement      = canvas;
    viewer.installRightDrag ( controls );

    function pointer ( type, clientX, clientY, ctrlKey = false )
    {
        canvas.dispatchEvent ( Object.assign ( new Event ( type ),
        {
            pointerId: 1, pointerType: 'mouse', clientX, clientY, ctrlKey,
            button: type === 'pointermove' ? -1 : 2, buttons: type === 'pointerup' ? 0 : 2
        } ) );
    }

    function checkShift ( x, y, z, label )
    {
        const shift = new THREE.Vector3 ( x, y, z ).applyQuaternion ( rotation );
        near ( controls.target.distanceTo ( shift ), 0, label + ' target' );
        near ( camera.position.distanceTo ( shift.add ( start ) ), 0, label + ' camera' );
    }

    pointer ( 'pointerdown', 100, 100 );
    pointer ( 'pointermove', 120, 80 );
    checkShift ( -1, -1, 0, 'Right drag' );
    pointer ( 'pointermove', 140, 60, true );
    checkShift ( -2, -1, -1, 'Press Ctrl during drag' );
    pointer ( 'pointermove', 140, 80 );
    checkShift ( -2, 0, -1, 'Release Ctrl during drag' );
    pointer ( 'pointerup', 140, 80 );
    pointer ( 'pointermove', 80, 40, true );
    checkShift ( -2, 0, -1, 'Released right button' );
    pointer ( 'pointerdown', 80, 40, true );
    pointer ( 'pointermove', 80, 60, true );
    checkShift ( -2, 0, 0, 'Ctrl held before drag' );
    pointer ( 'lostpointercapture', 80, 60, true );
    pointer ( 'pointermove', 100, 80, true );
    checkShift ( -2, 0, 0, 'Lost pointer capture' );
    pointer ( 'pointerup', 80, 60, true );
}

//--------------------------------------------------------------------------------------------------
// Test camera-local travel against a tilted, off-axis camera at several rendering rates.
//--------------------------------------------------------------------------------------------------

function checkKeyboardTravel ( viewer )
{
    const camera   = new THREE.PerspectiveCamera ( 60, 1 );
    const start    = new THREE.Vector3 ( 6, 3, 2 );
    const keyboard = new EventTarget ();
    camera.position.copy ( start );
    const controls = new OrbitControls ( camera );
    const rotation = camera.quaternion.clone ();
    const travel   = viewer.installKeyboardTravel ( controls, keyboard );
    const speed    = .035 * start.length ();
    let time       = 0;

    function key ( type, name, ctrlKey = false, shiftKey = true, repeat = false )
    {
        const event = new Event ( type, { cancelable: true } );
        Object.defineProperty ( event, 'timeStamp', { value: time } );
        keyboard.dispatchEvent ( Object.assign ( event, { key: name, ctrlKey, shiftKey, repeat } ) );
        return event.defaultPrevented;
    }

    function advance ( milliseconds )
    {
        const previous = camera.position.clone ();
        time += milliseconds;
        travel.advance ( time );
        controls.update ();
        near ( controls.getDistance (), 7, 'Orbit radius', 1e-9 );
        near ( camera.quaternion.angleTo ( rotation ), 0, 'Camera attitude', 1e-6 );
        near ( camera.position.clone ().sub ( controls.target ).distanceTo ( start ), 0, 'Target follows camera', 1e-9 );
        return camera.position.distanceTo ( previous );
    }

    assert.equal ( key ( 'keydown', 'ArrowUp', false, false ), false );
    assert.equal ( key ( 'keydown', 'ArrowRight', true ), false );
    near ( advance ( 100 ), 0, 'Unbound arrows' );
    for ( const [ name, pedestal, x, y, z ] of [
        [ 'ArrowUp', false, 0, 0, -1 ], [ 'ArrowDown', false, 0, 0, 1 ],
        [ 'ArrowLeft', false, -1, 0, 0 ], [ 'ArrowRight', false, 1, 0, 0 ],
        [ 'ArrowUp', true, 0, 1, 0 ], [ 'ArrowDown', true, 0, -1, 0 ]
    ] )
    {
        const origin = camera.position.clone ();
        const axis   = new THREE.Vector3 ( x, y, z ).applyQuaternion ( rotation );
        assert ( key ( 'keydown', name, pedestal ) );
        const ramp = Array.from ( { length: 5 }, () => advance ( 100 ) );
        for ( let i = 1; i < ramp.length; ++i ) assert ( ramp [ i ] > ramp [ i - 1 ] );
        assert ( key ( 'keydown', name, pedestal, true, true ) );
        near ( advance ( 500 ), speed * .5, 'Cruising speed', 1e-9 );
        key ( 'keyup', name, pedestal );
        for ( const distance of ramp.reverse () ) near ( advance ( 100 ), distance, 'Smooth stop', 1e-9 );
        near ( advance ( 500 ), 0, 'No drift', 1e-9 );
        near ( camera.position.distanceTo ( origin.addScaledVector ( axis, speed ) ), 0, name, 1e-9 );
    }

    for ( const rate of [ 24, 60, 144 ] )
    {
        const origin = camera.position.clone ();
        key ( 'keydown', 'ArrowUp' );
        key ( 'keydown', 'ArrowRight' );
        for ( let i = 0; i < rate; ++i ) advance ( 1000 / rate );
        key ( 'keyup', 'Shift', false, false );
        advance ( 750 );
        near ( camera.position.distanceTo ( origin ), speed, 'Diagonal speed at ' + rate + ' fps', 1e-9 );
    }

    key ( 'keydown', 'ArrowUp' );
    advance ( 500 );
    key ( 'keydown', 'Control', true );
    const origin = camera.position.clone ();
    advance ( 500 );
    const change = new THREE.Vector3 ( 0, 1, -1 ).applyQuaternion ( rotation ).multiplyScalar ( speed * .25 );
    near ( camera.position.distanceTo ( origin.add ( change ) ), 0, 'Dolly to pedestal', 1e-9 );
    keyboard.dispatchEvent ( new Event ( 'blur' ) );
    near ( advance ( 1000 ), 0, 'Window lost focus', 1e-9 );
    key ( 'keydown', 'ArrowLeft' );
    time += 80;
    key ( 'keyup', 'ArrowLeft' );
    assert ( advance ( 200 ) > 0, 'Short key press between frames' );
    travel.reset ();
    near ( advance ( 500 ), 0, 'Preset clears momentum', 1e-9 );
}

//--------------------------------------------------------------------------------------------------
// Sample descent using elapsed milliseconds, including changes between animation frames.
//--------------------------------------------------------------------------------------------------

function checkDescent ( viewer )
{
    const settings = { landing: true, altitude: 0 };
    const descent  = viewer.createDescent ( settings );
    assert.equal ( descent.speed, 1 );
    assert.equal ( descent.playing, false );

    for ( const speed of [ 1, .75, .5, .25 ] )
    {
        descent.reset ();
        descent.setSpeed ( speed, 0 );
        descent.play ( 0 );
        assert.equal ( settings.altitude, 10 );
        descent.advance ( 4000 );
        near ( settings.altitude, 10 - 4 * speed, `Descent at ${speed}x` );
        descent.advance ( Math.ceil ( 10000 / speed ) );
        assert.equal ( settings.altitude, 0 );
        assert.equal ( descent.playing, false );
    }

    descent.play ( 41000 );
    descent.setSpeed ( .5, 43000 );
    descent.pause ( 45000 );
    descent.advance ( 50000 );
    near ( settings.altitude, 8.5, 'Pause after changing speed' );
    descent.play ( 50000 );
    descent.advance ( 51000 );
    near ( settings.altitude, 8, 'Resume at the selected speed' );
    descent.seek ( .2 );
    assert.equal ( descent.playing, false );
    descent.play ( 52000 );
    descent.advance ( 52200 );
    near ( settings.altitude, .1, 'Descent from slider position' );
    descent.advance ( 53000 );
    assert.equal ( settings.altitude, 0 );
    assert.equal ( descent.playing, false );
    descent.play ( 54000 );
    descent.reset ();
    assert.equal ( settings.altitude, 0 );
    assert.equal ( descent.speed, 1 );
    assert.equal ( descent.playing, false );
}

//--------------------------------------------------------------------------------------------------
// Check both ground triangles and the boulder beneath pad 03 using independent ray intersections.
//--------------------------------------------------------------------------------------------------

function checkTerrain ( terrain )
{
    const ray = new THREE.Raycaster ( new THREE.Vector3 (), new THREE.Vector3 ( 0, -1, 0 ) );
    for ( const roughness of [ 0, .24, 1 ] )
    {
        terrain.update ( { ...FLAT, roughness } );
        const bounds = new THREE.Box3 ().setFromBufferAttribute ( terrain.ground.geometry.attributes.position );
        assert.deepEqual ( bounds.min.toArray (), [ -20, 0, -20 ] );
        assert.deepEqual ( [ bounds.max.x, bounds.max.z ], [ 20, 20 ] );
        assert.equal ( terrain.ground.geometry.attributes.position.count, 321 * 321, '125 mm terrain grid' );
        assert.equal ( terrain.height ( 20.01, 0 ), -Infinity );
        assert.equal ( terrain.height ( 0, -20.01 ), -Infinity );
        near ( bounds.max.y, roughness, 'Ground amplitude', 1e-7 );
        assert ( !terrain.rocks.visible );
    }

    terrain.update ( SITE );
    terrain.group.updateMatrixWorld ( true );
    const vertices = terrain.rocks.geometry.attributes.position;
    const rocks    = new THREE.Box3 ().setFromBufferAttribute ( vertices );
    for ( const axis of [ 'x', 'z' ] )
    {
        assert ( rocks.min [ axis ] < -16 && rocks.min [ axis ] >= -20, 'Outer site boulders' );
        assert ( rocks.max [ axis ] >  16 && rocks.max [ axis ] <=  20, 'Outer site boulders' );
    }
    const summit   = new THREE.Vector3 ( 0, -1, 0 );
    const centre   = 4.5 / Math.SQRT2;
    for ( let i = 0; i < vertices.count; ++i )
    {
        if ( Math.hypot ( vertices.getX ( i ) - centre, vertices.getZ ( i ) - centre ) < .5 &&
             vertices.getY ( i ) > summit.y ) summit.fromBufferAttribute ( vertices, i );
    }
    assert ( summit.y > SITE.roughness, 'Expected a boulder under foot 03' );
    const samples = [ [ .02, .03 ], [ .11, .09 ], [ -4, 8 ], [ summit.x, summit.z ], [ summit.x, summit.z + .01 ],
                      [ -19.9, 13.5 ], [ 16.5, -18.3 ], [ 20, 20 ], [ -20, -20 ] ];
    for ( const [ x, z ] of samples )
    {
        ray.ray.origin.set ( x, 4, z );
        const hit = ray.intersectObject ( terrain.group ) [ 0 ];
        near ( terrain.height ( x, z ), hit.point.y, 'Visible surface', 1e-6 );
    }
    return summit;
}

// Use the four marked lights as independent references for the removed sides.

function checkCutaway ( viewer, model )
{
    const renderer = {};
    const update   = viewer.createAeroshellCutaway ( model, renderer );
    const capsule  = model.scene.getObjectByName ( 'Capsule' );
    const skin     = capsule.getObjectByName ( 'Aeroshell' );
    const lower    = capsule.getObjectByName ( '01_Cargo_pressure_liner_and_hatch_passages' );
    const upper    = capsule.getObjectByName ( '02_Crew_and_03_docking_pressure_liner' );
    const inside   = capsule.getObjectByName ( 'Heat_shield_interior' );
    const surfaces = [ skin, lower, upper ];
    const rockets  = [ 1, 2, 3, 4 ].map ( number => capsule.getObjectByName ( 'Rocket_module_' + number ) );
    const centre   = capsule.localToWorld ( new THREE.Vector3 ( 0, 6, 0 ) );
    const lamp     = side => capsule.getObjectByName ( side + '_navigation_light' ).getWorldPosition ( new THREE.Vector3 () );
    function checkFace ( visible )
    {
        assert.equal ( inside.visible, visible, 'Heat shield interior visibility' );
        assert.deepEqual ( inside.scale.toArray (), Array ( 3 ).fill ( Number ( visible ) ), 'Heat shield interior scale' );
    }

    for ( const [ selection, removed, retained, hidden ] of [
        [ '+xz', 'Starboard', 'Port',   [ 3, 4 ] ], [ '-xz', 'Port',   'Starboard', [ 1, 2 ] ],
        [ '+xy', 'Ventral',   'Dorsal', [ 1, 4 ] ], [ '-xy', 'Dorsal', 'Ventral',   [ 2, 3 ] ]
    ] )
    {
        update ( selection );
        checkFace ( true );
        const [ plane ] = skin.material.clippingPlanes;
        assert ( renderer.localClippingEnabled );
        for ( const surface of surfaces )
        {
            const { clippingPlanes, clipShadows } = surface.material;
            assert.equal ( clippingPlanes?.length, 1, surface.name + ' cut plane count' );
            assert.equal ( clippingPlanes [ 0 ], plane, surface.name + ' must follow the aeroshell' );
            assert ( clipShadows, surface.name + ' must clip shadows' );
        }
        near ( plane.distanceToPoint ( centre ), 0, selection + ' centreline' );
        assert ( plane.distanceToPoint ( lamp ( removed ) ) < 0, selection + ' cut side' );
        assert ( plane.distanceToPoint ( lamp ( retained ) ) > 0, selection + ' visible side' );
        rockets.forEach ( ( rocket, index ) =>
        {
            assert.equal ( rocket.visible, !hidden.includes ( index + 1 ), selection + ' ' + rocket.name );
        } );
        capsule.traverse ( part =>
        {
            if ( !part.isMesh || surfaces.includes ( part ) ) return;
            assert ( !part.material.clippingPlanes && !part.material.clipShadows, part.name + ' must remain intact' );
        } );
    }
    update ( 'None' );
    checkFace ( false );
    assert ( rockets.every ( rocket => rocket.visible ), 'Restore all four landing modules' );
    assert ( !renderer.localClippingEnabled );
    for ( const surface of surfaces )
    {
        assert.equal ( surface.material.clippingPlanes, null, surface.name + ' reset' );
        assert ( !surface.material.clipShadows, surface.name + ' shadow reset' );
    }

    // Sample the actual removal clip before and after the liner switch. Clearing
    // the cut must leave the inner face in place until the shell is refitted.

    const { shell } = viewer.createMechanisms ( model );
    for ( const [ value, selection, visible ] of [
        [ 1, 'None', true ], [ .5, '+xz', true ], [ 0, '+xz', true ], [ 0, 'None', false ]
    ] )
    {
        shell.value = value;
        shell.apply ();
        update ( selection );
        checkFace ( visible );
    }
}

function checkGear ( viewer, model )
{
    assert.equal ( viewer.DEFAULT_BOULDERS, SITE.count );
    const terrain    = viewer.createTerrain ();
    const summit     = checkTerrain ( terrain );
    const vehicle    = new THREE.Group ();
    const updateGear = viewer.createGear ( model );
    const all        = value => Array ( 4 ).fill ( value );
    const settings   =
    {
        landing: true, automatic: true, altitude: 0,
        deployment: all ( 1 ), unlock: all ( 1 ).map ( all ), extended: all ( true ), released: all ( true ).map ( all ),
        compression: all ( 0 ), tilt: all ( 0 ), crossTilt: all ( 0 )
    };
    vehicle.add ( model.scene );

    function pose ()
    {
        const readings = updateGear ( vehicle, terrain, settings );
        vehicle.updateMatrixWorld ( true );
        for ( const foot of readings )
        {
            assert ( foot.compression >= 0 && foot.compression <= .2 && foot.tilt <= 8.001 );
            assert ( settings.landing ? foot.gap >= -.001 : foot.gap === null );
        }
        return readings;
    }

    terrain.update ( FLAT );
    for ( const foot of pose () )
    {
        near ( foot.compression, .095, 'Flat stroke' );
        near ( foot.gap, 0, 'Flat contact' );
    }
    near ( vehicle.position.y, 2.25 - .095, 'Loaded height' );
    const pad = vehicle.getObjectByName ( 'Gear_03_Pad' );
    near ( pad.localToWorld ( new THREE.Vector3 ( 0, -.25, 0 ) ).y, 0, 'Pad on flat ground' );

    terrain.update ( SITE );
    const settled = pose ();
    const datum   = vehicle.position.y;
    assert ( vehicle.quaternion.angleTo ( new THREE.Quaternion () ) > .01, 'Expected a tilted vehicle' );
    assert ( settled [ 2 ].compression > settled [ 1 ].compression + .05 );
    near ( settled [ 0 ].compression, settled [ 2 ].compression, 'Balanced load on 01 and 03' );
    near ( settled [ 1 ].compression, settled [ 3 ].compression, 'Balanced load on 02 and 04' );
    near ( settled [ 2 ].tilt, 8, 'Articulation limit' );
    const ray = new THREE.Raycaster ( new THREE.Vector3 ( summit.x, -1, summit.z ), new THREE.Vector3 ( 0, 1, 0 ) );
    near ( ray.intersectObject ( pad ) [ 0 ].point.y, summit.y, 'Pad to rock clearance', .002 );

    // Measure the marked faces in world space, including the GLB root's half turn.

    const capsule     = vehicle.getObjectByName ( 'Capsule' );
    const landingPose = capsule.matrixWorld.clone ();
    checkCutaway ( viewer, model );
    settings.landing = false;
    pose ();
    checkCutaway ( viewer, model );
    const crewNormal = new THREE.Vector3 ( 0, 0, -1 ).transformDirection ( capsule.matrixWorld );
    const heightOf   = name => vehicle.getObjectByName ( name ).getWorldPosition ( new THREE.Vector3 () ).y;
    near ( crewNormal.distanceTo ( new THREE.Vector3 ( 0, 1, 0 ) ), 0, 'Orbital -Z face points up', 1e-9 );
    assert ( heightOf ( 'Crew_hatch_-Z_leaf' ) > heightOf ( 'Capsule' ), 'Crew hatch must face up' );
    assert ( heightOf ( 'Cargo_hatch_+Z_leaf' ) < heightOf ( 'Capsule' ), 'Cargo hatch must face down' );
    settings.landing = true;
    pose ();
    assert ( capsule.matrixWorld.equals ( landingPose ), 'Orbit changed the settled landing pose' );

    settings.altitude = 10;
    for ( const foot of pose () ) assert ( foot.compression === 0 && foot.tilt === 0 && foot.gap > 9 );
    near ( vehicle.position.y, datum + 10, 'Full lift' );
    settings.altitude = 0;
    assert.deepEqual ( pose (), settled, 'Height reversal changed the resting pose' );
    terrain.update ( LARGE_ROCKS );
    const uneven = pose ();
    near ( uneven [ 2 ].compression, .2, 'Stroke limit' );
    assert ( uneven.some ( foot => foot.compression === 0 && foot.gap > .1 ), 'Missing unsupported foot' );

    // Predict first contact from the four free-hanging clearances, independent of the solver's
    // touchdown height. At 1 m/s each millisecond of playback lowers the body by one millimetre.

    const descent = viewer.createDescent ( settings );
    const level   = new THREE.Quaternion ();
    for ( const site of [ FLAT, SITE, { ...FLAT, roughness: 1 }, LARGE_ROCKS ] )
    {
        terrain.update ( site );
        descent.reset ();
        descent.play ( 0 );
        const gaps      = pose ().map ( foot => foot.gap );
        const clearance = Math.min ( ...gaps );
        const first     = gaps.indexOf ( clearance );
        const initial   = vehicle.position.clone ();
        const firstPad  = vehicle.getObjectByName ( 'Gear_0' + ( first + 1 ) + '_Pad' );
        const arm       = firstPad.getWorldPosition ( new THREE.Vector3 () ).sub ( initial );

        function descend ( distance )
        {
            descent.advance ( distance * 1000 );
            const contacts = pose ();
            near ( vehicle.position.x, initial.x, 'Lateral drift on X', 1e-9 );
            near ( vehicle.position.z, initial.z, 'Lateral drift on Z', 1e-9 );
            near ( vehicle.position.y, initial.y - distance, 'Vertical travel', 1e-9 );
            if ( distance < clearance || site === FLAT )
                near ( vehicle.quaternion.angleTo ( level ), 0, 'Level descent', 1e-7 );
            return contacts;
        }

        const airborne = descend ( clearance - .002 );
        assert ( airborne.every ( foot => foot.gap > 0 && foot.compression === 0 && foot.tilt === 0 ) );
        if ( site === SITE )
        {
            descend ( clearance );
            near ( ray.intersectObject ( pad ) [ 0 ].point.y, summit.y, 'First contact on rendered pad 03', .001 );
        }
        const loaded   = descend ( clearance + .020 );
        const altitude = settings.altitude;
        const attitude = vehicle.quaternion.clone ();
        assert ( loaded [ first ].compression > 0 && loaded [ first ].gap <= .001, 'First pad must take load' );
        if ( site !== FLAT )
        {
            assert ( attitude.x && attitude.z, 'A single loaded corner must induce pitch and yaw' );
            near ( attitude.y, 0, 'No rotation about the longitudinal roll axis', 1e-9 );
            assert ( arm.clone ().applyQuaternion ( attitude ).y > arm.y, 'Tilt must lift the loaded corner' );
        }
        descend ( viewer.MAXIMUM_ALTITUDE );
        descent.seek ( altitude );
        assert.deepEqual ( pose (), loaded, 'Seeking changed the suspension response' );
        assert ( vehicle.quaternion.equals ( attitude ), 'Seeking changed the touchdown attitude' );
    }

    // On the default site only pad 03 can reach the boulder at 0.18 m. Check that a
    // retracted or manually shortened leg cannot apply a moment before it touches.

    terrain.update ( SITE );
    settings.deployment [ 2 ] = 0;
    settings.altitude         = .18;
    assert ( pose ().every ( foot => foot.gap > 0 ) );
    assert ( vehicle.quaternion.equals ( level ) );
    settings.altitude = .05;
    assert ( pose () [ 0 ].compression > 0 );
    assert ( vehicle.quaternion.angleTo ( level ) > 0 );
    settings.deployment [ 2 ]  = 1;
    settings.automatic         = false;
    settings.compression [ 2 ] = 1;
    settings.altitude          = .18;
    assert ( pose ().every ( foot => foot.gap > 0 ) );
    assert ( vehicle.quaternion.equals ( level ) );
    settings.automatic         = true;
    settings.compression [ 2 ] = 0;
    settings.unlock [ 2 ] [ 0 ] = 0;
    settings.altitude           = .17;
    const locked = pose () [ 2 ];
    assert ( locked.compression > 0 && locked.tilt === 0 );
    assert ( vehicle.quaternion.angleTo ( level ) > 0 );
    settings.unlock [ 2 ] [ 0 ] = 1;

    // Sample the actual capsule transform throughout each stroke. A forced gear pose can
    // intersect the terrain, but the capsule must hold its original height and attitude.

    for ( const site of [ FLAT, SITE, LARGE_ROCKS ] )
    {
        terrain.update ( site );
        for ( const altitude of [ 0, .05, 10 ] )
        {
            settings.altitude = altitude;
            pose ();
            const initial = capsule.matrixWorld.clone ();
            const sample  = seconds =>
            {
                viewer.advanceGear ( settings, seconds );
                updateGear ( vehicle, terrain, settings );
                vehicle.updateMatrixWorld ( true );
                near ( capsule.matrixWorld.elements [ 13 ], initial.elements [ 13 ], 'Gear changed capsule height', 1e-9 );
                assert ( capsule.matrixWorld.equals ( initial ), 'Gear changed the capsule transform' );
            };

            for ( const released of [ false, true ] )
            {
                settings.released [ 2 ] [ 0 ] = released;
                sample ( 1 / 3 );
                sample ( 1 / 3 );
            }
            for ( const extended of [ false, true ] )
            {
                settings.extended.fill ( extended );
                for ( let i = 0; i < 10; ++i ) sample ( .5 );
                assert.deepEqual ( settings.deployment, all ( Number ( extended ) ) );
                assert.deepEqual ( settings.unlock, all ( Number ( extended ) ).map ( all ) );
            }
            settings.automatic = false;
            sample ( 0 );
            settings.compression [ 2 ] = 1;
            settings.tilt [ 2 ]        = 6;
            settings.crossTilt [ 2 ]   = -4;
            sample ( 0 );
            settings.compression [ 2 ] = 0;
            settings.tilt [ 2 ]        = 0;
            settings.crossTilt [ 2 ]   = 0;
            settings.automatic         = true;
            sample ( 0 );
        }
    }

    // Retract and reverse just one linkage. Its catches must close before motion and open last.

    settings.landing = false;
    settings.extended [ 2 ] = false;
    viewer.advanceGear ( settings, 1 );
    assert.deepEqual ( settings.unlock [ 2 ], all ( 0 ) );
    assert.equal ( settings.deployment [ 2 ], 1 );
    viewer.advanceGear ( settings, 2 );
    pose ();
    const halfway = pad.getWorldPosition ( new THREE.Vector3 () );
    settings.extended [ 2 ] = true;
    viewer.advanceGear ( settings, 2 );
    pose ();
    assert ( halfway.distanceTo ( pad.getWorldPosition ( new THREE.Vector3 () ) ) > .1 );
    assert.deepEqual ( settings.unlock [ 2 ], all ( 0 ) );
    viewer.advanceGear ( settings, 1 );
    assert.deepEqual ( settings.unlock, all ( 1 ).map ( all ) );
    pose ();
    const hook = vehicle.getObjectByName ( 'Gear_03_hook0' );
    const next = vehicle.getObjectByName ( 'Gear_03_hook1' );
    const open = hook.quaternion.clone ();
    const held = next.quaternion.clone ();
    settings.released [ 2 ] [ 0 ] = false;
    viewer.advanceGear ( settings, 1 );
    pose ();
    assert ( hook.quaternion.angleTo ( open ) > .1 );
    assert ( next.quaternion.equals ( held ) );
    settings.released [ 2 ] [ 0 ] = true;
    viewer.advanceGear ( settings, 1 );
    settings.automatic = false;
    settings.compression [ 2 ] = .5;
    settings.tilt [ 2 ]        = 6;
    const manual = pose ();
    near ( manual [ 2 ].compression, .1, 'Manual stroke' );
    near ( manual [ 2 ].tilt, 6, 'Manual tilt' );
    assert.equal ( manual [ 1 ].compression, 0 );
}

//--------------------------------------------------------------------------------------------------
// Reverse the shell and hatches in motion. Check the actual node visibility and transforms.
//--------------------------------------------------------------------------------------------------

function checkMechanisms ( controls, node )
{
    const angle          = name => THREE.MathUtils.radToDeg ( node ( name ).quaternion.angleTo ( new THREE.Quaternion () ) );
    const shieldInterior = node ( 'Heat_shield_interior' );
    controls.reset ();
    assert ( !shieldInterior.visible );
    controls.shell.target = 1;
    controls.advance ( .2 );
    assert ( !shieldInterior.visible, 'Inner face hidden before liner removal' );
    controls.advance ( .2 );
    assert ( shieldInterior.visible, 'Inner face visible during shell lift' );
    controls.shell.target = 0;
    controls.advance ( .2 );
    assert ( !shieldInterior.visible, 'Reversing past the liner key hides the inner face' );
    controls.advance ( .2 );

    controls.crew.target = 1;
    controls.advance ( 1.2 );
    near ( angle ( 'Crew_hatch_-Z_leaf' ), 52, 'Half open crew hatch' );
    controls.crew.target  = 0;
    controls.cargo.target = 1;
    controls.advance ( 1.2 );
    near ( angle ( 'Crew_hatch_-Z_leaf' ), 0, 'Reversed crew hatch' );
    near ( angle ( 'Cargo_hatch_+Z_leaf' ), 52, 'Half open cargo hatch' );

    const cover = controls.bays [ 0 ].parts [ 0 ].control;
    cover.target                 = 1;
    controls.docking.target      = 1;
    controls.seats [ 0 ].target  = 1;
    controls.seats [ 1 ].target  = -1;
    controls.advance ( 5 );
    near ( angle ( 'Docking_pressure_hatch' ), 0, 'Closed nose interlock' );
    near ( angle ( 'Couch_01' ), 25, 'Orbit seat' );
    near ( angle ( 'Couch_02' ), 45, 'Ground seat' );
    near ( angle ( 'Couch_03' ), 0, 'Entry seat' );
    assert.equal ( node ( 'Panel_D1' ).scale.x, 0 );
    assert.equal ( node ( 'Drogue_D1' ).scale.x, 1 );
    controls.nose.target = controls.shell.target = 1;
    controls.advance ( 5 );
    controls.advance ( 5 );
    near ( angle ( 'Docking_pressure_hatch' ), 90, 'Exposed pressure hatch' );
    near ( angle ( 'Cargo_hatch_+Z_leaf' ), 104, 'Held cargo hatch' );
    assert.equal ( node ( 'Aeroshell_assembly' ).scale.x, 0 );
    assert ( shieldInterior.visible, 'Inner face visible with the shell removed' );
    const illumination = () =>
    {
        const sources = [];
        node ( 'Capsule' ).traverseVisible ( part =>
        {
            if ( part.isLight ) sources.push ( part );
        } );
        return sources.length;
    };
    assert.equal ( illumination (), 11, 'Cargo and crew decks stay lit with the shell removed' );
    controls.toilet.target = controls.unload.target = 1;
    controls.advance ( 5 );
    assert.equal ( node ( 'Sixteen_removable_ATV_cases' ).scale.x, 0 );
    assert ( node ( 'Toilet_privacy_cover' ).position.length () > .5 );
    controls.reset ();
    assert.equal ( node ( 'Sixteen_removable_ATV_cases' ).scale.x, 1 );
    assert.equal ( node ( 'Panel_D1' ).scale.x, 1 );
    assert.equal ( node ( 'Aeroshell_assembly' ).scale.x, 1 );
    assert ( !shieldInterior.visible, 'Reset hides the inner face' );
    assert.equal ( illumination (), 25, 'Restored shell lights' );
}

//--------------------------------------------------------------------------------------------------
// Exercise both powered stops, mid-stroke reversals and opposing individual commands.
//--------------------------------------------------------------------------------------------------

function checkInterlock ( controls, node, commanderView )
{
    const senior   = controls.seats.slice ( 1, 4 );
    const power    = node ( 'Flight_console_power' );
    const position = () => node ( 'Flight_console_display' ).getWorldPosition ( new THREE.Vector3 () );
    const entry    = position ();
    const command  = target => senior.forEach ( seat => seat.target = target );
    function checkPower ( expected )
    {
        assert.equal ( power.visible, expected, 'Instrument visibility' );
        assert.equal ( power.scale.x, Number ( expected ), 'Instrument power' );
    }

    // The report widens the lens at Entry. Check the physical viewing distance
    // separately from the apparent size of the fascia in the camera frame.

    function checkView ( distance )
    {
        const display = node ( 'Flight_console_display' );
        const camera  = new THREE.PerspectiveCamera ( 60, 1.6, .01, 30 );
        const cockpit = commanderView ( node ( 'Couch_03' ), camera.aspect );
        const face    = display.localToWorld ( new THREE.Vector3 ( 0, 0, .033 ) );
        near ( cockpit.eye.distanceTo ( face ), distance, 'Commander to instrument face' );
        camera.position.copy ( cockpit.eye );
        camera.lookAt ( cockpit.target );
        camera.fov = cockpit.fov;
        camera.updateProjectionMatrix ();
        camera.updateMatrixWorld ();
        for ( const x of [ -.95, .95 ] )
            for ( const y of [ -.27, .27 ] )
            {
                const corner = display.localToWorld ( new THREE.Vector3 ( x, y, .033 ) ).project ( camera );
                assert ( Math.max ( Math.abs ( corner.x ), Math.abs ( corner.y ), Math.abs ( corner.z ) ) < 1,
                         'Complete fascia in commander view' );
            }
    }

    checkPower ( true );
    checkView ( .401 );
    const independent = controls.seats.filter ( seat => !senior.includes ( seat ) );
    independent.forEach ( ( seat, i ) => seat.target = i % 2 ? 1 : -1 );
    controls.advance ( 3 );
    assert ( independent.every ( seat => seat.value === seat.target ) );
    near ( position ().distanceTo ( entry ), 0, 'Other seven seats leave console in place' );
    checkPower ( true );

    for ( const destination of [ -1, 1 ] )
    {
        command ( destination );
        controls.advance ( 1.5 );
        const halfway = position ();
        assert ( halfway.distanceTo ( entry ) > .01, 'Linkage moves with the seats' );
        assert ( senior.every ( seat => seat.value === destination / 2 ) );
        checkPower ( destination === 1 );
        command ( 0 );
        controls.advance ( .75 );
        checkPower ( destination === 1 );
        command ( destination );
        controls.advance ( .75 );
        checkPower ( destination === 1 );
        near ( position ().distanceTo ( halfway ), 0, 'Retraced linkage path' );
        controls.advance ( 1.5 );
        checkPower ( destination === 1 );
        command ( 0 );
        controls.advance ( .0625 );
        checkPower ( destination === 1 );
        controls.advance ( 2.875 );
        checkPower ( true );
        controls.advance ( .0625 );
        near ( position ().distanceTo ( entry ), 0, 'Return to entry' );
        checkPower ( true );
    }

    // A seat leaving Entry alone blanks the panel without moving it. The last returning
    // seat must restore the instruments even though the console itself is already there.

    for ( const seat of senior )
    {
        seat.target = 1;
        controls.advance ( 3 );
        near ( position ().distanceTo ( entry ), 0, 'Mixed entry and orbit' );
        checkPower ( false );
        seat.target = 0;
        controls.advance ( 3 );
        checkPower ( true );
    }

    command ( 1 );
    controls.advance ( 3 );
    checkView ( .653 );

    // Through trips switch only on the Ground side of Entry.
    command ( -1 );
    controls.advance ( 2.25 );
    checkPower ( true );
    controls.advance ( .75 );
    near ( position ().distanceTo ( entry ), 0, 'Through entry' );
    checkPower ( true );
    controls.advance ( .125 );
    checkPower ( false );
    controls.advance ( 2.875 );
    const parked = position ();
    assert ( parked.distanceTo ( entry ) > .1 );
    command ( 1 );
    controls.advance ( 2.875 );
    checkPower ( false );
    controls.advance ( .125 );
    near ( position ().distanceTo ( entry ), 0, 'Ground to orbit passes lit entry' );
    checkPower ( true );
    controls.advance ( .75 );
    checkPower ( true );
    controls.advance ( 2.25 );
    checkPower ( true );
    command ( -1 );
    controls.advance ( 6 );
    checkPower ( false );
    senior [ 0 ].target = 1;
    controls.advance ( 6 );
    near ( position ().distanceTo ( parked ), 0, 'Mixed ground and orbit' );
    senior [ 0 ].target = -1;
    senior [ 1 ].target = senior [ 2 ].target = 1;
    for ( let i = 0; i < 48; ++i )
    {
        if ( i === 12 ) senior [ 0 ].target = 0;
        if ( i === 27 ) command ( 1 );
        controls.advance ( .125 );
        assert ( senior.every ( seat => controls.display.value <= seat.value ), 'Console outran an occupied couch' );
        checkPower ( false );
    }
    controls.advance ( 6 );
    checkPower ( true );
    controls.reset ();
    near ( position ().distanceTo ( entry ), 0, 'Console reset' );
    checkPower ( true );
}

//--------------------------------------------------------------------------------------------------
// Exercise the thirteen independent selections against the actual cabin and terrain.
//--------------------------------------------------------------------------------------------------

function checkToiletFit ( occupant, node )
{
    const wall   = node ( 'Toilet_front_wall' );
    const inside = new THREE.Box3 ().setFromObject ( wall, true ).getCenter ( new THREE.Vector3 () );
    const point  = new THREE.Vector3 ();
    const soles  = [ Infinity, Infinity ];
    let radius   = 0;
    let height   = 0;

    // The front wall covers half a circle. Its cut edges meet at the Z = 0 plane.

    inside.z = 0;
    occupant.traverse ( mesh =>
    {
        if ( !mesh.isMesh ) return;
        for ( let i = 0; i < mesh.geometry.attributes.position.count; ++i )
        {
            mesh.getVertexPosition ( i, point ).applyMatrix4 ( mesh.matrixWorld );
            const side = Number ( point.x > inside.x );
            soles [ side ] = Math.min ( soles [ side ], point.y );
            radius = Math.max ( radius, Math.hypot ( point.x - inside.x, point.z - inside.z ) );
            height = Math.max ( height, point.y );
        }
    } );
    for ( const sole of soles ) near ( sole, 1.624, 'Sole on toilet footplate' );
    near ( .616 - radius, .134, 'Seated explorer to cylinder wall' );
    const cover = new THREE.Box3 ().setFromObject ( node ( 'Toilet_privacy_cover' ), true );
    assert ( cover.min.y - height > .58, 'Head clears the closed cover and its pull' );
}

function checkExplorers ( viewer, model, crew, controls, node )
{
    const terrain    = viewer.createTerrain ();
    const explorers  = viewer.createExplorers ( model, crew, terrain );
    const settings   = { landing: true, explorers: viewer.explorerDefaults () };
    const selections = settings.explorers;
    const { ground, doorway, toilet, seated } = explorers;

    terrain.update ( FLAT );
    explorers.update ( settings );
    assert.equal ( ground.parent, terrain.group );
    assert.equal ( doorway.parent, node ( '01_Cargo_pressure_liner_and_hatch_passages' ) );
    assert ( ground.visible && !doorway.visible && !toilet.visible );
    assert.equal ( toilet.parent, node ( 'Port_toilet_compartment' ) );
    assert.equal ( seated.length, 10 );
    assert.deepEqual ( seated.filter ( person => person.visible ).map ( person => person.parent.name ),
                       [ 'Couch_02', 'Couch_03', 'Couch_04' ] );

    selections.doorway = true;
    selections.toilet  = true;
    selections.ground  = false;
    explorers.update ( settings );
    assert ( !ground.visible && doorway.visible );
    model.scene.updateMatrixWorld ( true );
    assert ( toilet.visible );
    checkToiletFit ( toilet, node );
    const position = toilet.getWorldPosition ( new THREE.Vector3 () );
    controls.toilet.target = 1;
    const entrance = doorway.getWorldPosition ( new THREE.Vector3 () );
    near ( entrance.y, .598, 'Entrance floor' );
    near ( entrance.z, 4.05, 'Entrance depth' );
    near ( doorway.getWorldDirection ( new THREE.Vector3 () ).z, 1, 'Facing out of hatch' );
    controls.crew.target = 1;
    controls.advance ( 6 );
    near ( doorway.getWorldPosition ( new THREE.Vector3 () ).distanceTo ( entrance ), 0, 'Fixed threshold' );
    controls.shell.target = 1;
    controls.advance ( 6 );
    near ( toilet.getWorldPosition ( new THREE.Vector3 () ).distanceTo ( position ), 0, 'Occupant stays on seat when cover and shell move' );
    assert ( toilet.visible && toilet.parent.visible );
    assert ( !doorway.parent.visible, 'Threshold hidden in cutaway' );
    controls.reset ();
    assert ( doorway.parent.visible, 'Threshold restored' );

    selections.ground = true;
    for ( const site of [ FLAT, SITE, { ...LARGE_ROCKS, seed: 58, roughness: 1 } ] )
    {
        terrain.update ( site );
        explorers.update ( settings );
        terrain.group.updateMatrixWorld ( true );
        const bounds = new THREE.Box3 ().setFromObject ( ground, true );
        const { x, z } = ground.position;
        near ( bounds.max.y - bounds.min.y, 1.80, 'Standing explorer height' );
        near ( bounds.min.y, terrain.height ( x, z ), 'Boots follow the terrain' );
    }

    for ( const [ i, occupant ] of seated.entries () )
    {
        const number = String ( i + 1 ).padStart ( 2, '0' );
        assert.equal ( occupant.parent, node ( 'Couch_' + number ) );
        assert.equal ( occupant.children [ 0 ].geometry, seated [ 0 ].children [ 0 ].geometry );
        selections.seats.fill ( false );
        selections.seats [ i ] = true;
        for ( const landing of [ true, false, true ] )
        {
            settings.landing = landing;
            explorers.update ( settings );
            assert.equal ( ground.visible, landing );
            assert.equal ( doorway.visible, landing );
            assert ( toilet.visible, 'Independent of landing mode and crew couch selection' );
            assert.deepEqual ( seated.map ( person => person.visible ), selections.seats );
        }
    }
    settings.explorers = viewer.explorerDefaults ();
    explorers.update ( settings );
    assert ( !toilet.visible, 'Reset clears the toilet occupant' );
    return seated;
}

//--------------------------------------------------------------------------------------------------
// Sweep the exported curves with the same posed meshes used by the offline viewer.
//--------------------------------------------------------------------------------------------------

function checkClearance ( model, occupants, node )
{
    const display  = node ( 'Flight_console_display' );
    const power    = node ( 'Flight_console_power' );
    const drive    = node ( 'Flight_console_drive' );
    const follower = node ( 'Flight_console_follower' );
    const carrier  = node ( 'Flight_console_carrier' );
    const panel    = new THREE.Box3 ( new THREE.Vector3 ( -.95, -.27, -.034 ), new THREE.Vector3 ( .95, .27, .075 ) );
    const corners  = [];
    const seats    = occupants.map ( person => person.parent );
    const parts    = occupants.flatMap ( person => person.children );
    const point    = new THREE.Vector3 ();
    const matrix   = new THREE.Matrix4 ();
    const inverse  = new THREE.Matrix4 ();
    const bounds   = new THREE.Box3 ();
    const taper    = .69 / 2.10;
    const dwell    = .0625;
    const ground   = { seat: 20, y: 6.305232, z: -2.446223, pitch: -71.810954 };
    const entry    = { seat: 65, y: 5.469855, z: -2.274403, pitch:  42.5 };
    const orbit    = { seat: 90, y: 5.340000, z: -2.350000, pitch:  31.0 };
    const motions  =
    [
        [ 'Seats_Recline', ground, entry ], [ 'Seats_Orbit', entry, orbit ],
        [ 'Seats_Entry', orbit, entry ], [ 'Seats_Ground', entry, ground ]
    ];

    // Include both grab rails and the selector even when the emissive layer is off.

    for ( const part of [ display, power ] )
    {
        part.geometry.computeBoundingBox ();
        assert ( panel.clone ().expandByScalar ( .000001 ).containsBox ( part.geometry.boundingBox ), 'Panel envelope' );
    }
    for ( const x of [ panel.min.x, panel.max.x ] )
        for ( const y of [ panel.min.y, panel.max.y ] )
            for ( const z of [ panel.min.z, panel.max.z ] ) corners.push ( new THREE.Vector3 ( x, y, z ) );

    // Every axis is transverse. Bound the lever arms of all panel corners about P
    // and the drive shaft, and measure each posed vertex relative to its own hip.

    model.scene.updateMatrixWorld ( true );
    const capsuleInverse = node ( 'Capsule' ).matrixWorld.clone ().invert ();
    const radius         = vector => Math.hypot ( vector.y, vector.z );
    const panelTransform = new THREE.Matrix4 ();
    const carrierReach   = radius ( display.position ) + Math.max ( ...corners.map ( radius ) );
    const driveReach     = radius ( carrier.position ) + carrierReach;
    let bodyReach        = 0;
    let headReach        = 0;
    assert.equal ( display.parent, carrier );
    assert.equal ( carrier.parent, drive );
    assert.deepEqual ( seats.map ( seat => seat.name ), [ 'Couch_02', 'Couch_03', 'Couch_04' ] );
    for ( const person of occupants )
    {
        assert ( person.getObjectByName ( 'Head' )?.isMesh );
        inverse.copy ( person.parent.matrixWorld ).invert ();
        for ( const part of person.children )
        {
            matrix.multiplyMatrices ( inverse, part.matrixWorld );
            const vertices = part.geometry.attributes.position;
            for ( let i = 0; i < vertices.count; ++i )
            {
                const reach = radius ( point.fromBufferAttribute ( vertices, i ).applyMatrix4 ( matrix ) );
                bodyReach = Math.max ( bodyReach, reach );
                if ( part.name === 'Head' ) headReach = Math.max ( headReach, reach );
            }
        }
    }

    function checkStop ( stop )
    {
        for ( const seat of seats )
            near ( 65 - THREE.MathUtils.radToDeg ( seat.rotation.x ), stop.seat, 'Couch stop' );
        point.setFromMatrixPosition ( panelTransform );
        near ( point.x, 0, 'Panel centreline' );
        near ( point.y, stop.y, 'Panel elevation' );
        near ( point.z, stop.z, 'Panel station' );
        point.set ( 0, 0, 1 ).transformDirection ( panelTransform );
        near ( THREE.MathUtils.radToDeg ( Math.atan2 ( -point.z, -point.y ) ), stop.pitch, 'Panel pitch' );
    }

    // Rebuild a tight box per body part in the moving panel frame. It encloses all
    // triangles, so box separation is a lower bound on the gap to the actual skin.

    function measure ( housing = display.matrixWorld, bodies = null )
    {
        const gaps = { head: Infinity, body: Infinity, liner: Infinity, ceiling: Infinity };
        panelTransform.multiplyMatrices ( capsuleInverse, housing );
        for ( const corner of corners )
        {
            point.copy ( corner ).applyMatrix4 ( panelTransform );
            const wall   = 3.57 - taper * ( point.y - 3.75 );
            gaps.liner   = Math.min ( gaps.liner, wall - Math.hypot ( point.x, point.z ) );
            gaps.ceiling = Math.min ( gaps.ceiling, 6.75 - point.y );
        }
        inverse.copy ( housing ).invert ();
        for ( const [ i, part ] of parts.entries () )
        {
            const vertices = part.geometry.attributes.position;
            matrix.multiplyMatrices ( inverse, bodies ? bodies [ i ] : part.matrixWorld );
            bounds.makeEmpty ();
            for ( let i = 0; i < vertices.count; ++i )
                bounds.expandByPoint ( point.fromBufferAttribute ( vertices, i ).applyMatrix4 ( matrix ) );
            const gap = Math.hypot (
                Math.max ( 0, panel.min.x - bounds.max.x, bounds.min.x - panel.max.x ),
                Math.max ( 0, panel.min.y - bounds.max.y, bounds.min.y - panel.max.y ),
                Math.max ( 0, panel.min.z - bounds.max.z, bounds.min.z - panel.max.z ) );
            gaps.body = Math.min ( gaps.body, gap );
            if ( part.name === 'Head' ) gaps.head = Math.min ( gaps.head, gap );
        }
        return gaps;
    }

    const sampled     = { head: Infinity, body: Infinity, liner: Infinity, ceiling: Infinity };
    const continuous  = { ...sampled };
    const tip         = new THREE.Vector3 ();
    const stations    = [];
    const lowerBound  = ( before, after, travel ) => ( before + after - travel ) / 2;
    let panelDistance = 0;
    let hipTravel     = 0;
    let driveError    = 0;
    let followerError = 0;
    let samples       = 0;

    for ( const [ name, start, end ] of motions )
    {
        const clip     = model.animations.find ( candidate => candidate.name === name );
        const times    = new Set ();
        const channels = clip.tracks.map ( track =>
        {
            const [ object, property ] = track.name.split ( '.' );
            const part                 = node ( object );
            if ( part === power )
            {
                assert.equal ( property, 'scale' );
                assert.equal ( track.getInterpolation (), THREE.InterpolateDiscrete );
            }
            else
            {
                assert.equal ( property, 'quaternion' );
                assert.equal ( track.getInterpolation (), THREE.InterpolateLinear );
            }
            for ( const time of track.times ) times.add ( time );
            return { part, target: part [ property ], curve: track.createInterpolant () };
        } );
        near ( clip.duration, 3, name );
        for ( const part of [ drive, follower, carrier, power, ...seats ] )
            assert ( channels.some ( channel => channel.part === part ), name + ' missing ' + part.name );

        // The mixed sweep uses forward poses for both directions. Only the
        // discrete power switch is allowed to differ on the return journey.

        if ( start.seat < end.seat )
        {
            const [ reverse ] = motions.find ( ( [ , from, to ] ) => from === end && to === start );
            const returning   = model.animations.find ( candidate => candidate.name === reverse );
            for ( const track of clip.tracks.filter ( item => item.name.endsWith ( '.quaternion' ) ) )
            {
                const back = returning.tracks.find ( item => item.name === track.name );
                assert.equal ( back.times.length, track.times.length );
                for ( let i = 0; i < track.times.length; ++i )
                {
                    const j = track.times.length - 1 - i;
                    near ( track.times [ i ] + back.times [ j ], clip.duration, 'Return key time', 1e-6 );
                    for ( let k = 0; k < 4; ++k )
                        assert.equal ( track.values [ 4 * i + k ], back.values [ 4 * j + k ], 'Return rotation' );
                }
            }
        }

        // Include every key boundary and the midpoint of every interpolation interval.
        // Within each half-interval all angular tracks follow a single monotone arc.

        const keys = [ ...times ].sort ( ( a, b ) => a - b );
        assert.equal ( keys [ 0 ], 0 );
        let previous;
        for ( let i = 0; i < 2 * keys.length - 1; ++i )
        {
            const time = ( keys [ Math.floor ( i / 2 ) ] + keys [ Math.ceil ( i / 2 ) ] ) / 2;
            let panelTravel = 0;
            let hipAngle    = 0;
            for ( const { part, target, curve } of channels )
            {
                const before = target.clone ();
                target.fromArray ( curve.evaluate ( time ) );
                if ( part === power ) continue;
                assert ( !target.y && !target.z, 'Transverse rotation' );
                near ( target.length (), 1, 'Unit rotation', 1e-6 );
                const angle = before.normalize ().angleTo ( target.clone ().normalize () );
                if ( part === drive ) panelTravel += driveReach * angle;
                if ( part === carrier ) panelTravel += carrierReach * angle;
                if ( seats.includes ( part ) ) hipAngle = Math.max ( hipAngle, angle );
            }
            model.scene.updateMatrixWorld ( true );
            const current = measure ();
            if ( time <= dwell ) checkStop ( start );
            if ( time >= clip.duration - dwell ) checkStop ( end );
            const lit = ( start !== ground || time >= clip.duration - dwell ) && ( end !== ground || time < dwell );
            assert ( power.scale.toArray ().every ( value => value === Number ( lit ) ), name + ' instrument power' );

            // Compare both bar tips with their respective P and Q axes on the carrier.

            tip.set ( 0, .2232204534, 0 ).applyMatrix4 ( drive.matrixWorld );
            driveError = Math.max ( driveError, tip.distanceTo ( point.setFromMatrixPosition ( carrier.matrixWorld ) ) );
            tip.set ( 0, .2680309273, 0 ).applyMatrix4 ( follower.matrixWorld );
            point.set ( 0, .014, .091 ).applyMatrix4 ( carrier.matrixWorld );
            followerError = Math.max ( followerError, tip.distanceTo ( point ) );

            // At any intermediate time the two endpoint gaps sum to at most twice
            // the true gap plus the total relative travel. Bound that travel by
            // radius times angular change on each joint. Include the liner slope.

            const travel =
            {
                head:    panelTravel + headReach * hipAngle,
                body:    panelTravel + bodyReach * hipAngle,
                liner:   panelTravel * Math.hypot ( 1, taper ),
                ceiling: panelTravel
            };
            for ( const key of Object.keys ( sampled ) )
            {
                sampled [ key ] = Math.min ( sampled [ key ], current [ key ] );
                if ( previous )
                {
                    const bound = lowerBound ( previous [ key ], current [ key ], travel [ key ] );
                    continuous [ key ] = Math.min ( continuous [ key ], bound );
                }
            }

            // Retain the forward sweep in roughly 100 mm increments of combined
            // travel. Keep every intervening arc in the cumulative path lengths.

            if ( start.seat < end.seat )
            {
                if ( i )
                {
                    panelDistance += panelTravel;
                    hipTravel     += hipAngle;
                }
                const last = stations.at ( -1 );
                if ( !last || time === clip.duration ||
                     panelDistance - last.panelDistance + bodyReach * ( hipTravel - last.hipTravel ) >= .1 )
                {
                    const housing = display.matrixWorld.clone ();
                    const bodies  = parts.map ( part => part.matrixWorld.clone () );
                    stations.push ( { housing, bodies, panelDistance, hipTravel } );
                }
            }
            previous = current;
            ++samples;
        }
    }
    const millimetres = value => ( 1000 * value ).toFixed ( 3 );
    console.log ( `Console · ${samples} samples · sampled / continuous lower bounds in mm` );
    for ( const key of Object.keys ( sampled ) )
        console.log ( `  ${key} · ${millimetres ( sampled [ key ] )} / ${millimetres ( continuous [ key ] )}` );
    console.log ( `  P / Q peak error in mm · ${millimetres ( driveError )} / ${millimetres ( followerError )}` );
    assert ( continuous.head > .25 && continuous.body > 0, 'Insufficient explorer clearance' );
    assert ( continuous.liner > .05 && continuous.ceiling > 0, 'Insufficient cabin clearance' );
    assert ( driveError < .0001 && followerError < .0001, 'Flight console pin mismatch' );

    // A mixed command permits any couch at or ahead of the console. A gap depends
    // only on that pair. Traverse the triangular grid by diagonals. Opposite corners
    // bound each cell even when the two mechanisms move in opposite directions.

    let mixedHead = Infinity;
    let mixedBody = Infinity;
    let pairs     = 0;
    for ( let offset = 0; offset < stations.length; ++offset )
    {
        let previous;
        for ( let i = 0; i + offset < stations.length; ++i )
        {
            const consolePose = stations [ i ];
            const seatPose    = stations [ i + offset ];
            const current     = measure ( consolePose.housing, seatPose.bodies );
            if ( previous )
            {
                const distance = consolePose.panelDistance - stations [ i - 1 ].panelDistance;
                const angle    = seatPose.hipTravel - stations [ i + offset - 1 ].hipTravel;
                mixedHead = Math.min ( mixedHead, lowerBound ( previous.head, current.head, distance + headReach * angle ) );
                mixedBody = Math.min ( mixedBody, lowerBound ( previous.body, current.body, distance + bodyReach * angle ) );
            }
            previous = current;
            ++pairs;
        }
    }
    console.log ( `Mixed · ${pairs} console and couch pairs · lower bounds in mm · ` +
                  `head ${millimetres ( mixedHead )} · body ${millimetres ( mixedBody )}` );
    assert ( Number.isFinite ( mixedHead ) && mixedHead > .25 && mixedBody > 0, 'Mixed couch clearance' );
}

function checkLadders ( viewer, model, controls, node )
{
    const crew   = node ( 'Crew_descent_ladder' );
    const cargo  = node ( 'Cargo_descent_ladder' );
    const rubber = ladder => ladder.children.find ( part => part.material.name === 'Insulated grip and rubber feet' );
    const rest   = rubber ( crew ).geometry.attributes.position;
    const fit    = viewer.createLadderFit ( model, { height: ( x, z ) => .15 + .1 * x + .01 * z } );

    function visible ( ladder, expected )
    {
        assert.equal ( ladder.visible, expected );
        assert.equal ( ladder.scale.x, Number ( expected ) );
    }

    controls.reset ();
    visible ( crew, false );
    visible ( cargo, false );
    controls.crewLadder.set ( true );
    controls.advance ( 1.2 );
    visible ( crew, false );
    near ( controls.crew.value, .5, 'Ladder waits for its hatch' );
    controls.advance ( 1.21 );
    visible ( crew, true );
    visible ( cargo, false );
    near ( controls.cargo.value, 0, 'Crew ladder leaves cargo hatch closed' );
    controls.cargoLadder.set ( true );
    controls.advance ( 2.41 );
    visible ( cargo, true );

    const vehicle = model.scene.parent;
    vehicle.position.set ( 0, 2.25, 0 );
    vehicle.quaternion.identity ();
    fit ( { landing: true, altitude: 0 } );
    for ( const ladder of [ crew, cargo ] )
    {
        const position = rubber ( ladder ).geometry.attributes.position;
        for ( let i = 0; i < rest.count; ++i )
        {
            const x = rest.getX ( i );
            if ( rest.getY ( i ) >= 2.70 ) near ( position.getY ( i ), rest.getY ( i ), 'Fixed ladder grip', 1e-6 );
            if ( rest.getY ( i ) || Math.abs ( x ) < .45 ) continue;
            const foot = ladder.localToWorld ( new THREE.Vector3 ( Math.sign ( x ) * .49, 0, -6.36 ) );
            near ( position.getY ( i ), .15 + .1 * foot.x + .01 * foot.z, 'Individual foot correction', 1e-6 );
        }
    }
    const fitted = rubber ( crew ).geometry.attributes.position.array.slice ();
    vehicle.position.y += 4;
    fit ( { landing: true, altitude: 4 } );
    assert.deepEqual ( rubber ( crew ).geometry.attributes.position.array, fitted, 'Ladder follows ascent' );
    fit ( { landing: false } );
    assert.deepEqual ( rubber ( cargo ).geometry.attributes.position.array, rest.array );
    controls.crew.target = 0;
    controls.advance ( .1 );
    visible ( cargo, true );
    visible ( crew, false );
    controls.cargoLadder.set ( false );
    visible ( cargo, false );
    near ( controls.cargo.value, 1, 'Stowing a ladder leaves its hatch open' );
    controls.crewLadder.set ( true );
    controls.advance ( 3 );
    visible ( crew, true );
    controls.reset ();
    visible ( crew, false );
    visible ( cargo, false );
}

function checkCargoCrane ( controls, node )
{
    const { cargo, cargoLadder, crane, hoist, unload } = controls;
    const ladder = node ( 'Cargo_descent_ladder' );
    const cable  = node ( 'Crane_cable' );
    const turns  = node ( 'Crane_drum' ).children.filter ( child => child.name.startsWith ( 'Crane_winding' ) );
    controls.reset ();
    crane.set ( true );
    cargoLadder.set ( true );
    controls.advance ( 1 );
    assert ( cargo.value > 0 && crane.value === 0, 'Crane waits for hatch' );
    controls.advance ( 1.5 );
    controls.advance ( 4 );
    assert ( ladder.visible && crane.value === 1, 'Arms extend with ladder present' );
    hoist.target = 1;
    controls.advance ( 1 );
    near ( hoist.value, 0, 'Ladder blocks payout' );
    cargoLadder.set ( false );
    controls.advance ( 4 );
    near ( cable.scale.y, 2.547, 'Half payout' );
    cargoLadder.set ( true );
    controls.advance ( 2 );
    assert ( !ladder.visible && hoist.value === .25, 'Rewind before fitting ladder' );
    controls.advance ( 2 );
    assert ( ladder.visible && hoist.value === 0, 'Ladder fitted when clear' );
    crane.set ( false );
    controls.advance ( 2 );
    assert ( ladder.visible && crane.value === .5, 'Fold over fitted ladder' );
    cargoLadder.set ( false );
    crane.set ( true );
    hoist.target = 1;
    controls.advance ( 1 );
    near ( hoist.value, 0, 'Wait for full extension' );
    controls.advance ( 8 );
    near ( cable.scale.y, 5.047, 'Full payout' );
    assert.equal ( turns.filter ( turn => turn.visible ).length, 3, 'Reserve turns at full payout' );

    cargo.target = 0;
    controls.advance ( 8 );
    assert ( crane.value === 1 && cargo.value === 1 && hoist.value === 0, 'Rewind with arms extended' );
    assert.equal ( turns.filter ( turn => turn.visible ).length, 30, 'Both winding layers restored before folding' );
    controls.advance ( 4 );
    assert ( crane.value === 0 && cargo.value === 1, 'Fold before closing hatch' );
    controls.advance ( 3 );
    near ( cargo.value, 0, 'Hatch closed after stow' );

    crane.set ( true );
    controls.advance ( 5 );
    unload.set ( true );
    controls.advance ( 4 );
    assert ( crane.value === 0 && unload.value === 0, 'Fold before bulk unload' );
    controls.advance ( 2 );
    crane.set ( true );
    controls.advance ( 1 );
    assert ( unload.value > .5 && crane.value === 0, 'Wait for cases to clear' );
    controls.advance ( 5 );
    assert ( unload.value === 1 && crane.value === 1, 'Deployment after bulk unload' );
    controls.reset ();
    near ( cable.scale.y, .047, 'Reset cable length' );
}

function checkSpotlights ( viewer, lights, controls, vehicle )
{
    const camera  = new THREE.PerspectiveCamera ( 34, 1, .02, 250 );
    const beams   = viewer.createBeamData ( lights.spots );
    const values  = beams.uniforms;
    const count   = () => beams.update ( camera );
    const hatches = lights.groups.find ( group => group.name === 'Hatches' );
    const landing = lights.groups.find ( group => group.name === 'Landing' );

    function checkProfile ( index, angle, width, diffusion, aspect )
    {
        const axis    = values.directionSpread.value [ index ];
        const profile = values.poolProfile.value [ index ];
        near ( axis.y, -Math.cos ( THREE.MathUtils.degToRad ( angle ) ), 'Beam angle from vertical' );
        near ( axis.w, Math.tan ( THREE.MathUtils.degToRad ( width / 2 ) ), 'Cone spread' );
        near ( profile.x, diffusion / 100, 'Pool diffusion' );
        near ( profile.y, aspect, 'Pool aspect ratio' );
        near ( -axis.y * profile.z, 1, 'Projected beam length per unit drop' );
        near ( Math.hypot ( axis.x, axis.z ) * profile.w, 1, 'Outward projection' );
    }

    // Intersect the packed beam axes with level ground at the loaded suspension height.

    vehicle.position.set ( 0, 2.155, 0 );
    vehicle.quaternion.identity ();
    assert.equal ( lights.floodlights.length, 10 );
    assert.equal ( lights.spots.length, 8 );
    assert.equal ( hatches.fixtures.length, 2 );
    assert.equal ( landing.fixtures.length, 6 );
    assert.equal ( count (), 0, 'Daytime start' );
    lights.spots [ 0 ].control.set ( true );
    assert.equal ( count (), 1, 'Daytime override' );
    lights.setNight ( true );
    camera.layers.set ( 1 );
    assert.equal ( count (), 0, 'Toilet cutaway excludes exterior beams' );
    camera.layers.set ( 0 );
    assert.equal ( count (), 8, 'Two hatch and six landing beams' );
    const bearings = [];
    for ( const [ i, { light } ] of lights.spots.entries () )
    {
        const hatch    = i < 2;
        const source   = values.sourceRange.value [ i ];
        const axis     = values.directionSpread.value [ i ];
        const distance = -source.y / axis.y;
        const x        = source.x + distance * axis.x;
        const z        = source.z + distance * axis.z;
        assert ( !light.layers.test ( camera.layers ), 'Exclude duplicate native spot' );
        near ( source.w, hatch ? 18 : 32, 'Beam range' );
        assert ( distance > 0 && distance < source.w, 'Pool within beam range' );
        near ( Math.hypot ( x, z ), hatch ? 11.16 : 8.99, 'Pool centre from vehicle axis', .01 );
        if ( hatch ) near ( z, i === 0 ? 11.16 : -11.16, 'Pool beyond hatch', .01 );
        else bearings.push ( THREE.MathUtils.radToDeg ( Math.atan2 ( x, z ) ) );
        checkProfile ( i, hatch ? 50 : 55, hatch ? 60 : 75, hatch ? 100 : 90, hatch ? 1.3 : 1 );
        near ( values.tintStrength.value [ i ].w, viewer.DEFAULT_BRIGHTNESS * 2, 'Three LED gain', 1e-6 );
    }
    bearings.sort ( ( a, b ) => a - b );
    bearings.forEach ( ( bearing, i ) => near ( bearing, -150 + 60 * i, 'Landing pool bearing' ) );

    // With only the lower lamps active, the pool plane should still track the
    // vehicle when both the camera and the suspension change attitude.

    for ( const fixture of hatches.fixtures ) fixture.set ( false );
    vehicle.rotation.z = .06;
    camera.rotation.x  = -Math.PI / 2;
    assert.equal ( count (), 6 );
    const down = new THREE.Vector3 ( 0, -1, 0 ).applyQuaternion ( vehicle.quaternion ).transformDirection ( camera.matrixWorldInverse );
    near ( values.vehicleDown.value.distanceTo ( down ), 0, 'Vehicle-relative pool plane' );
    vehicle.quaternion.identity ();
    camera.quaternion.identity ();

    // Skip one hatch in the packed uniforms and tune each group independently.

    hatches.fixtures [ 0 ].set ( true );
    Object.assign ( landing.beam, { angle: 40, width: 50, diffusion: 20 } );
    assert.equal ( count (), 7 );
    checkProfile ( 0, 50, 60, 100, 1.3 );
    for ( let i = 1; i < 7; ++i ) checkProfile ( i, 40, 50, 20, 1 );
    Object.assign ( hatches.beam, { angle: 35, width: 48, diffusion: 90 } );
    lights.setBrightness ( viewer.spotlightBrightness ( .5 ) );
    assert.equal ( count (), 7, 'Slider preserves disabled lamps' );
    checkProfile ( 0, 35, 48, 90, 1.3 );
    checkProfile ( 1, 40, 50, 20, 1 );
    near ( values.tintStrength.value [ 0 ].w, 1, 'Hatch beam at half slider travel' );
    near ( values.tintStrength.value [ 1 ].w, 1, 'Landing beam at half slider travel' );
    controls.shell.target = 1;
    controls.advance ( 4 );
    assert.equal ( count (), 0, 'Removed shell has no shafts or flares' );
    controls.reset ();
    assert.equal ( count (), 7, 'Restored shell retains individual settings' );
    lights.setBrightness ( 0 );
    assert.equal ( count (), 0 );
    lights.setBrightness ( viewer.spotlightBrightness ( 1 ) );
    assert.equal ( count (), 7 );
    near ( values.tintStrength.value [ 1 ].w, 4, 'Maximum landing beam' );
    lights.setNight ( false );
    assert ( lights.floodlights.every ( light => !light.enabled ) );
    lights.setBrightness ( viewer.DEFAULT_BRIGHTNESS );
    lights.setNight ( true );
    assert.equal ( count (), 8 );
    checkProfile ( 1, 35, 48, 90, 1.3 );
    checkProfile ( 2, 40, 50, 20, 1 );
    lights.resetBeams ();
    assert.equal ( count (), 8 );
    checkProfile ( 1, 50, 60, 100, 1.3 );
    checkProfile ( 2, 55, 75, 90, 1 );
}

function checkLights ( lights, scene, node )
{
    const lenses = [];
    const beams  = [];
    scene.traverse ( part =>
    {
        if ( part.material?.emissive?.getHex () ) lenses.push ( part );
        if ( part.isLight ) beams.push ( part );
    } );
    const disabled = new Set ();
    for ( const group of lights.groups )
    {
        for ( const fixture of group.fixtures )
        {
            fixture.set ( false );
            const dark = lenses.filter ( lens => lens.material.emissiveIntensity === 0 );
            assert.equal ( dark.length, 1, group.name + ' ' + fixture.name );
            disabled.add ( dark [ 0 ] );
            const source = beams.find ( light => light.parent === dark [ 0 ] ||
                                                 light.name === dark [ 0 ].parent.name + '_light' );
            assert.equal ( beams.filter ( light => light.intensity === 0 ).length, source ? 1 : 0 );
            if ( source ) assert.equal ( source.intensity, 0 );
            fixture.set ( true );
            assert ( dark [ 0 ].material.emissiveIntensity > 0 && ( !source || source.intensity > 0 ) );
        }
    }
    assert.equal ( disabled.size, 31 );
    assert.equal ( beams.length, 25 );
    const port = lights.groups.find ( group => group.name === 'Rendezvous' ).fixtures [ 0 ];
    port.set ( false );
    lights.pulse ( .2 );
    near ( node ( 'Port_rendezvous_strobe' ).scale.x, .001, 'Disabled strobe' );
    assert.equal ( node ( 'Starboard_rendezvous_strobe' ).scale.x, 1 );
    lights.pulse ( .32 );
    near ( node ( 'Starboard_rendezvous_strobe' ).scale.x, .001, 'End of flash' );
}

async function loadModel ( path )
{
    const bytes  = await readFile ( resolve ( ROOT, path ) );
    const loader = new GLTFLoader ();
    loader.register ( () => ( { name: 'NodeTextures', loadTexture: async () => new THREE.Texture () } ) );
    return loader.parseAsync ( bytes.buffer.slice ( bytes.byteOffset, bytes.byteOffset + bytes.byteLength ), '' );
}

async function main ()
{
    const viewer   = await loadViewer ();
    const model    = await loadModel ( 'assets/models/planetary-lander.glb' );
    const crew     = await loadModel ( 'assets/sources/planetfall/crew-male.lod0.glb' );
    const node     = name => model.scene.getObjectByName ( name );
    const controls = viewer.createMechanisms ( model );
    const seated   = checkExplorers ( viewer, model, crew, controls, node );
    checkClearance ( model, seated.slice ( 1, 4 ), node );
    controls.reset ();
    checkInterlock ( controls, node, viewer.commanderView );
    checkFieldOfView ( viewer );
    checkRightDrag ( viewer );
    checkKeyboardTravel ( viewer );
    checkDescent ( viewer );
    checkGear ( viewer, model );
    checkMechanisms ( controls, node );
    checkLadders ( viewer, model, controls, node );
    checkCargoCrane ( controls, node );
    const lights = viewer.createLights ( model );
    checkSpotlights ( viewer, lights, controls, model.scene.parent );
    checkLights ( lights, model.scene, node );
    console.log ( 'Lander Test Environment checks passed for 13 explorers, toilet fit, camera controls, terrain, descent, contact, gear, mechanisms, both ladders, cargo crane, 31 lights and eight adjustable volumetric beams.' );
}

main ().catch ( error =>
{
    console.error ( error );
    process.exitCode = 1;
} );
