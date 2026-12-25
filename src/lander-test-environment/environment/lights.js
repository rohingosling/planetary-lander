//--------------------------------------------------------------------------------------------------
// Project: Planetary Lander
// Version: 1.1
// Date:    2026-12-21
// Author:  Rohin Gosling
//
// Description:
//   Switch individual lenses and their glTF lights. Sample the two rendezvous flashes on one clock.
//--------------------------------------------------------------------------------------------------

import { MathUtils, Vector3 } from 'three';

export const DEFAULT_BRIGHTNESS = .28;

// Planetfall's lighting slider gives fine control at the dark end of the range.

export function spotlightBrightness ( position )
{
    return Math.round ( 2 * position * position * 10000 ) / 10000;
}

export function createLights ( model )
{
    const nodes       = new Map ();
    const strobes     = [];
    const spots       = [];
    const floodlights = [];
    const hatches     = { aspect: 1.3 };
    const landing     = { aspect: 1.0 };
    const clip        = model.animations.find ( animation => animation.name === 'Rendezvous_Strobe' );
    let phase         = 0;
    let gain          = DEFAULT_BRIGHTNESS;

    // Three.js sanitises animation targets. Keep the original node names for matching fixtures.

    model.scene.traverse ( node => nodes.set ( node.userData.name || node.name, node ) );

    // Read the installed aim, full cone width and penumbra from one lamp of each type.
    // The angle is relative to the capsule even when it sits on a slope.

    function initialiseBeam ( beam, light )
    {
        light.updateWorldMatrix ( true, false );
        const down = new Vector3 ( 0, -1, 0 ).transformDirection ( nodes.get ( 'Capsule' ).matrixWorld );
        const axis = new Vector3 ( 0, 0, -1 ).transformDirection ( light.matrixWorld );
        beam.defaults =
        {
            angle:     Math.round ( MathUtils.radToDeg ( axis.angleTo ( down ) ) ),
            width:     Math.round ( MathUtils.radToDeg ( 2 * light.angle ) ),
            diffusion: Math.round ( 100 * light.penumbra )
        };
        Object.assign ( beam, beam.defaults );
    }

    function resetBeams ()
    {
        for ( const beam of [ hatches, landing ] ) Object.assign ( beam, beam.defaults );
    }

    function fixture ( name, source, beam = null )
    {
        const mount = nodes.get ( source );
        const cabin = source.startsWith ( 'Cabin ' );
        const lens  = cabin ? mount?.children.find ( part => part.material?.name === 'Cabin cool white diffuser' ) : mount;
        const light = nodes.get ( source + ( cabin ? ' light' : ' beam' ) );

        if ( !lens?.isMesh || ( cabin && !light?.isPointLight ) || ( source.includes ( 'floodlight' ) && !light?.isSpotLight ) )
        {
            throw new Error ( `Missing light or lens for ${source}` );
        }

        // Identical fixtures share materials in the GLB. Leave the bezel and reflector untouched.
        // Keeping all punctual lights in the scene avoids a shader rebuild with every switch.

        const original  = lens.material;
        const intensity = light?.intensity;
        const track     = clip.tracks.find ( candidate => candidate.name === lens.name + '.scale' );
        const flash     = track?.createInterpolant ();
        const spotlight = Boolean ( light?.isSpotLight );
        lens.material   = original.clone ();

        // Keep the glTF transforms but replace the inverse-square spot contribution
        // with Planetfall's surface falloff. Docking floods retain their own controls.

        if ( beam ) light.layers.disableAll ();
        if ( spotlight ) lens.material.emissive.setRGB ( 1, 1, 1 );

        const control =
        {
            name, spotlight,
            enabled: true,
            set ( enabled )
            {
                const level = spotlight ? gain : original.emissiveIntensity;
                control.enabled                 = enabled;
                lens.material.emissiveIntensity = enabled ? level : 0;
                lens.material.color.copy ( original.color ).multiplyScalar ( enabled && level ? 1 : 0.08 );
                if ( light )
                {
                    let strength = intensity;
                    if ( beam ) strength = 2 * gain;
                    else if ( spotlight ) strength *= gain / DEFAULT_BRIGHTNESS;
                    light.intensity = enabled ? strength : 0;
                }
                if ( flash )
                {
                    updateFlash ();
                }
            }
        };

        // The STEP track parks the flash layer inside its fixed smoked window at time zero.

        function updateFlash ()
        {
            const scale = flash.evaluate ( control.enabled ? phase : 0 );
            if ( lens.scale.x === scale [ 0 ] )
            {
                return false;
            }
            lens.scale.fromArray ( scale );
            return true;
        }

        if ( flash )
        {
            strobes.push ( updateFlash );
        }
        if ( spotlight )
        {
            floodlights.push ( control );
            if ( beam )
            {
                if ( !beam.defaults ) initialiseBeam ( beam, light );
                spots.push ( { light, control, beam } );
            }
            control.set ( false );
        }
        return control;
    }

    function setBrightness ( brightness )
    {
        gain = brightness;
        for ( const control of floodlights ) control.set ( control.enabled );
    }

    function setNight ( night )
    {
        for ( const control of floodlights ) control.set ( night );
    }

    function pulse ( seconds )
    {
        // Match glTF's single precision at the exact start and end of a flash.

        phase = Math.fround ( seconds % clip.duration );
        let changed = false;
        for ( const updateFlash of strobes )
        {
            changed = updateFlash () || changed;
        }
        return changed;
    }

    //----------------------------------------------------------------------------------------------
    // Control panel order and labels
    //----------------------------------------------------------------------------------------------

    function numbered ( prefix, count, beam = null )
    {
        return Array.from ( { length: count }, ( _, index ) =>
        {
            const number = String ( index + 1 ).padStart ( 2, '0' );
            return fixture ( 'Lamp ' + number, prefix + ( prefix.startsWith ( 'Cabin ' ) ? number : index + 1 ), beam );
        } );
    }

    const sides  = [ 'Port', 'Starboard' ];
    const axes   = [ ...sides, 'Dorsal', 'Ventral' ];
    const groups =
    [
        { name: 'Navigation',   fixtures: axes.map ( side => fixture ( side, side + ' navigation light' ) ) },
        { name: 'Rendezvous',   fixtures: sides.map ( side => fixture ( side, side + ' rendezvous strobe' ) ) },
        { name: 'Docking',      fixtures: sides.map ( side => fixture ( side, side + ' docking floodlight' ) ) },
        {
            name: 'Hatches',
            beam: hatches,
            fixtures: [ fixture ( 'Crew', 'Hatch floodlight -Z', hatches ), fixture ( 'Cargo', 'Hatch floodlight +Z', hatches ) ]
        },
        { name: 'Landing',      fixtures: numbered ( 'Landing floodlight ', 6, landing ), beam: landing },
        {
            name: 'Cargo deck',
            fixtures:
            [
                fixture ( 'Entrance',           'Cabin 01 entrance' ),
                fixture ( 'Transfer port',      'Cabin 01 transfer port' ),
                fixture ( 'Transfer starboard', 'Cabin 01 transfer starboard' ),
                fixture ( 'Locker port',        'Cabin 01 locker port' ),
                fixture ( 'Locker starboard',   'Cabin 01 locker starboard' )
            ]
        },
        { name: 'Crew deck',    fixtures: numbered ( 'Cabin 02 crew ', 6 ) },
        { name: 'Docking deck', fixtures: numbered ( 'Cabin 03 docking ', 4 ) }
    ];

    return { groups, pulse, setBrightness, setNight, resetBeams, spots, floodlights };
}
