//--------------------------------------------------------------------------------------------------
// Project: Lander Test Environment
// Version: 1.2
// Date:    2026-12-23
// Author:  Rohin Gosling
// Description: Reversible, independent motion on the actual LOD0 animation tracks.
//--------------------------------------------------------------------------------------------------

export function createMechanisms ( model )
{
    const motions = [];

    // Bind only the channels owned by each control. At an endpoint leave the transform alone.
    // Reversing partway through a clip retraces the same path, including its discrete scale keys.

    function bind ( name, prefix = '' )
    {
        const clip     = model.animations.find ( candidate => candidate.name === name );
        const channels = [];
        for ( const track of clip.tracks )
        {
            if ( !track.name.startsWith ( prefix ) ) continue;
            const [ object, property ] = track.name.split ( '.' );
            const node               = model.scene.getObjectByName ( object );
            const target             = node [ property ];
            channels.push ( { node, target, curve: track.createInterpolant () } );
        }
        if ( !channels.length ) throw Error ( `No tracks found for ${name} ${prefix}` );

        return seconds =>
        {
            for ( const { node, target, curve } of channels )
            {
                target.fromArray ( curve.evaluate ( seconds ) );

                // Zero scale alone leaves the roof and floodlight sources active in Three.js.

                if ( target === node.scale ) node.visible = target.x !== 0;
            }
        };
    }

    function register ( length, sample )
    {
        const control =
        {
            target: 0,
            value:  0,
            apply:  () => sample ( control.value * length, control.target ),
            ready:  () => true
        };
        motions.push ( { control, length } );
        return control;
    }

    function motion ( name, prefix, duration )
    {
        const length = duration || model.animations.find ( clip => clip.name === name ).duration;
        return register ( length, bind ( name, prefix ) );
    }

    const crew    = motion ( 'Crew_Hatch_Open' );
    const cargo   = motion ( 'Cargo_Hatch_Open' );
    const nose    = motion ( 'Nose_Open' );
    const docking = motion ( 'Docking_Hatch_Open' );
    const toilet  = motion ( 'Toilet_Open' );
    const unload  = motion ( 'Cargo_Unload' );
    const crane   = motion ( 'Crane_Deploy' );
    const hoist   = motion ( 'Crane_Lower' );
    const shell   = motion ( 'Aeroshell_Remove', '', 3.25 );

    // Read just the selected ladder's STEP track. Sampling the entire landed pose
    // would also move the opposite hatch, landing gear, seats and parachute covers.

    function ladder ( name, hatch, winch )
    {
        const sample = bind ( 'Pose_Landed_Open', name + '_descent_ladder.' );
        const end    = model.animations.find ( clip => clip.name === 'Pose_Landed_Open' ).duration;
        const control =
        {
            target: 0,
            set ( enabled )
            {
                control.target = Number ( enabled );
                if ( enabled ) hatch.target = 1;
                if ( enabled && winch ) winch.target = 0;
                control.update ();
            },
            update ()
            {
                if ( !hatch.target ) control.target = 0;
                const clear = hatch.value === 1 && ( !winch || winch.value === 0 );
                sample ( control.target && clear ? end : 0 );
            }
        };
        return control;
    }

    const crewLadder  = ladder ( 'Crew', crew );
    const cargoLadder = ladder ( 'Cargo', cargo, hoist );

    // Negative time runs towards Ground and positive time towards Orbit from the powered
    // Entry stop. Sample the return clips explicitly to preserve the STEP switch instants.

    const seatTime = model.animations.find ( clip => clip.name === 'Seats_Ground' ).duration;
    function seatMotion ( prefix )
    {
        const ground  = bind ( 'Seats_Ground', prefix );
        const recline = bind ( 'Seats_Recline', prefix );
        const orbit   = bind ( 'Seats_Orbit', prefix );
        const entry   = bind ( 'Seats_Entry', prefix );
        return register ( seatTime, ( time, target ) =>
        {
            if ( time < 0 && target !== -1 ) recline ( seatTime + time );
            else if ( time > 0 && target !== 1 ) entry ( seatTime - time );
            else if ( time < 0 ) ground ( -time );
            else orbit ( time );
        } );
    }

    const seats = Array.from ( { length: 10 }, ( _, index ) =>
    {
        const name = 'Couch_' + String ( index + 1 ).padStart ( 2, '0' );
        return seatMotion ( name );
    } );
    const senior  = seats.slice ( 1, 4 );
    const display = seatMotion ( 'Flight_console_' );
    const power   = model.scene.getObjectByName ( 'Flight_console_power' );

    // Keep each bay's cover, pilot and bag individually accessible, with their original timing.

    const bays = [ 'D1', 'D2', 'M1', 'M2', 'M3' ].map ( name =>
    {
        const drogue = name.startsWith ( 'D' );
        const clip   = drogue ? 'Drogues_Release' : 'Mains_Release';
        const parts  = drogue ? [ 'Panel', 'Drogue' ] : [ 'Panel', 'Pilot', 'Main' ];
        return { name, parts: parts.map ( part => ( { name: part, control: motion ( clip, part + '_' + name ) } ) ) };
    } );

    // The nose clears the pressure hatch before opening. On the return trip the hatch goes first.

    nose.ready    = () => nose.target || docking.value === 0;
    docking.ready = () => !docking.target || nose.value === 1;

    // A transfer already in the doorway finishes before the arms unfold. Redeploying
    // during folding cancels a queued transfer that has not yet started.

    crane.set = enabled =>
    {
        crane.target = Number ( enabled );
        if ( !enabled ) hoist.target = 0;
        else
        {
            cargo.target = 1;
            if ( crane.value > 0 ) unload.target = unload.value;
        }
    };
    unload.set = enabled =>
    {
        crane.set ( false );
        cargo.target  = 1;
        unload.target = Number ( enabled );
    };

    // The folded crane clears the case stack. The ladder clears the arms but crosses
    // the vertical cable path, so it can only appear once the line is fully in.

    unload.ready = () => cargo.value === 1 && crane.value === 0;
    crane.ready  = () => cargo.value === 1 && hoist.value === 0 && ( !crane.target || unload.value === unload.target );
    hoist.ready  = () => crane.value === 1 && ( !hoist.target || !cargoLadder.target );
    cargo.ready  = () => cargo.target || ( crane.value === 0 && unload.value === unload.target );

    function reset ()
    {
        for ( const { control } of motions )
        {
            control.target = control.value = 0;
            control.apply ();
        }
        crewLadder.set ( false );
        cargoLadder.set ( false );
    }

    function advance ( seconds )
    {
        if ( seconds <= 0 ) return false;

        if ( !cargo.target ) crane.set ( false );

        // The minimum target and equal rates keep the console at or behind the least
        // reclined of 02–04, even when two of them reverse in opposite directions.

        const destination = Math.min ( ...senior.map ( seat => seat.target ) );
        let   changed     = display.target !== destination;
        display.target = destination;
        for ( const { control, length } of motions )
        {
            if ( control.value === control.target || !control.ready () ) continue;
            control.value = approach ( control.value, control.target, seconds / length );
            control.apply ();
            changed = true;
        }

        // Follow the clip's power track through Entry, including direct Ground–Orbit trips.
        // Only mixed stations override it. Restore power when a couch rejoins a stationary panel.

        if ( changed )
        {
            crewLadder.update ();
            cargoLadder.update ();
            const aligned = senior.every ( seat => seat.value === display.value && seat.target === display.target );
            if ( !aligned )
            {
                power.scale.setScalar ( 0 );
                power.visible = false;
            }
            else if ( !power.visible && display.value === display.target && display.value >= 0 ) display.apply ();
        }
        return changed;
    }

    return { crew, cargo, crewLadder, cargoLadder, nose, docking, toilet, unload, crane, hoist, shell, seats, display, bays, reset, advance };
}

//--------------------------------------------------------------------------------------------------
// The landing linkage must finish deploying before its jaws open. Capture before stowing.
//--------------------------------------------------------------------------------------------------

function approach ( current, target, step )
{
    return current < target ? Math.min ( target, current + step ) : Math.max ( target, current - step );
}

export function advanceGear ( settings, seconds )
{
    let changed = false;
    for ( let i = 0; i < 4; i++ )
    {
        const deployment = settings.deployment [ i ];
        const hooks      = settings.unlock [ i ];
        let moving       = false;
        for ( let j = 0; j < hooks.length; ++j )
        {
            const open = settings.extended [ i ] && settings.released [ i ] [ j ] && deployment === 1;
            if ( hooks [ j ] === Number ( open ) ) continue;
            hooks [ j ] = approach ( hooks [ j ], Number ( open ), seconds / ( 2 / 3 ) );
            moving = changed = true;
        }
        if ( !moving && deployment !== Number ( settings.extended [ i ] ) )
        {
            settings.deployment [ i ] = approach ( deployment, Number ( settings.extended [ i ] ), seconds / 4 );
            changed = true;
        }
    }
    return changed;
}
