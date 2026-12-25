//--------------------------------------------------------------------------------------------------
// Project: Lander Test Environment
// Version: 1.4
// Date:    2026-12-24
// Author:  Rohin Gosling
// Description: Load the two embedded assets and update only the systems that have changed.
//--------------------------------------------------------------------------------------------------

import { createCapture }                    from './capture/capture.js';
import { createControls }                   from './controls/controls.js';
import { explorerDefaults }                 from './crew/explorers.js';
import { createGear }                       from './simulation/gear.js';
import { createLadderFit }                  from './mechanisms/ladders.js';
import { createLights, DEFAULT_BRIGHTNESS } from './environment/lights.js';
import { advanceGear, createMechanisms }    from './mechanisms/mechanisms.js';
import { createScene, loadModel }           from './rendering/scene.js';
import { createTerrain, DEFAULT_BOULDERS }  from './environment/terrain.js';

function defaults ()
{
    const settings =
    {
        landing:     true,
        altitude:    0,
        dim:         false,
        cutaway:     'None',
        brightness:  DEFAULT_BRIGHTNESS,
        explorers:   explorerDefaults (),
        roughness:   .24,
        boulders:    true,
        count:       DEFAULT_BOULDERS,
        minimum:     .18,
        maximum:     1.10,
        seed:        37,
        automatic:   true,
        extended:    Array ( 4 ).fill ( true ),
        deployment:  Array ( 4 ).fill ( 1 ),
        released:    Array.from ( { length: 4 }, () => Array ( 4 ).fill ( true ) ),
        unlock:      Array.from ( { length: 4 }, () => Array ( 4 ).fill ( 1 ) ),
        compression: Array ( 4 ).fill ( 0 ),
        tilt:        Array ( 4 ).fill ( 0 ),
        crossTilt:   Array ( 4 ).fill ( 0 )
    };
    return settings;
}

async function start ()
{
    const [ model, explorer ] = await Promise.all ( [ loadModel ( 'lander' ), loadModel ( 'explorer' ) ] );
    const settings   = defaults ();
    const terrain    = createTerrain ();
    const lights     = createLights ( model );
    const scene      = createScene ( model, explorer, terrain, lights );
    const mechanisms = createMechanisms ( model );
    const fitLadders = createLadderFit ( model, terrain );
    const updateGear = createGear ( model );

    function pose ()
    {
        const contacts = updateGear ( scene.vehicle, terrain, settings );
        fitLadders ( settings );
        controls.report ( contacts );
        scene.follow ();
    }

    function environment ()
    {
        scene.environment ( settings );
    }

    function rebuild ()
    {
        terrain.update ( settings );
        environment ();
        pose ();
    }

    function reset ()
    {
        Object.assign ( settings, defaults () );
        lights.setBrightness ( settings.brightness );
        lights.resetBeams ();
        mechanisms.reset ();
        rebuild ();
    }

    const controls = createControls ( settings, mechanisms, lights,
    {
        frame: scene.frame, fieldOfView: scene.fieldOfView, invalidate: scene.invalidate, environment, pose, rebuild, reset
    } );
    controls.reset ();
    if ( location.hash === '#console' ) controls.inspectConsole ();
    if ( location.hash === '#toilet' ) controls.inspectToilet ();
    if ( location.hash === '#crane' ) controls.inspectCrane ();
    if ( location.hash === '#lights' ) controls.inspectLights ();
    scene.render ( settings.cutaway );
    const capture = createCapture ( scene, settings );
    document.getElementById ( 'loading' ).hidden = true;

    let previous = performance.now ();
    function animate ( time )
    {
        const seconds    = Math.max ( 0, Math.min ( .25, ( time - previous ) / 1000 ) );
        const descending = controls.advanceDescent ( time );
        previous = time;
        if ( advanceGear ( settings, seconds ) || descending ) pose ();
        if ( mechanisms.advance ( seconds ) ) scene.invalidate ( true );
        if ( lights.pulse ( time / 1000 ) ) scene.invalidate ();
        scene.render ( settings.cutaway, time );
        capture ( time );
        requestAnimationFrame ( animate );
    }
    requestAnimationFrame ( animate );
}

start ().catch ( error =>
{
    document.getElementById ( 'loading' ).textContent = 'Unable to open Lander Test Environment. ' + error.message;
    console.error ( error );
} );
