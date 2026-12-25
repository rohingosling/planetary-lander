//--------------------------------------------------------------------------------------------------
// Project: Lander Test Environment
// Version: 1.5
// Date:    2026-12-24
// Author:  Rohin Gosling
// Description: Shared controls, live instrument readings and mode selection.
//--------------------------------------------------------------------------------------------------

import { createDescent, MAXIMUM_ALTITUDE } from '../simulation/descent.js';
import { spotlightBrightness }             from '../environment/lights.js';
import { DEFAULT_FOV }                     from '../camera/navigation.js';
import { MAXIMUM_BOULDERS, TERRAIN_SIZE }  from '../environment/terrain.js';

const ICONS =
{
    play:       'M7 4v16l13-8Z',
    pause:      'M6 4h4v16H6ZM14 4h4v16h-4Z',
    landing:    'M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4',
    orbit:      'M18 9a7 7 0 1 0-1 8M6 12C-4 24 10 20 18 12S20 2 13 5m7 12a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z',
    reset:      'M3 4v6h6M3 10a9 9 0 1 1 1.5 7',
    fullscreen: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
    camera:     'M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
    video:      'M3 6h12v12H3ZM15 10l6-4v12l-6-4Z',
    folder:     'M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 10h20',
    focus:      'M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3M3 16v3q0 2 2 2h3m8 0h3q2 0 2-2v-3M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    down:       'm6 9 6 6 6-6',
    person:     'M14.5 4.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM6 15l2.5-6h7l2.5 6m-8-4v4l-1 7m5-11v4l1 7',
    occupied:   'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2q0-5 8-5t8 5v2Z',
    vacant:     'M6 13V6q0-3 3-3h6q3 0 3 3v7M3 11v4q0 2 2 2h14q2 0 2-2v-4M6 17v4m12-4v4',
    moon:       'M21 14a9 9 0 0 1-11-11A9.3 9.3 0 1 0 21 14Z',
    terrain:    'M2 19 9 6l4 7 3-5 6 11ZM6.5 11l2.5 1.5 2.5-1.5m1.5 2 1.5 2.5',
    gear:       'M4 4h16m-9 0v4m2-4v4M8 8h8v5H8ZM10 13l-5 7m9-7 5 7M2 20h6m8 0h6',
    systems:    'M3 5h10m4 0h4M3 12h4m4 0h10M3 19h10m4 0h4M13 3h4v4h-4Zm-6 7h4v4H7Zm6 7h4v4h-4Z',
    bulb:       'M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9ZM9 20h6m-5 2h4',
    shuffle:    'M3 6h3c6 0 6 12 12 12h3m-3-3 3 3-3 3M3 18h3c2 0 3-1.5 4-3m4-6c1-1.5 2-3 4-3h3m-3-3 3 3-3 3'
};

const byId   = id => document.getElementById ( id );
const number = index => String ( index + 1 ).padStart ( 2, '0' );
const metres = value => value.toFixed ( 2 ) + ' m';

function element ( parent, name, className = '', text = '' )
{
    const item       = document.createElement ( name );
    item.className   = className;
    item.textContent = text;
    parent.append ( item );
    return item;
}

function heading ( parent, text, note )
{
    const row = element ( parent, 'div', 'heading' );
    element ( row, 'h2', '', text );
    if ( note ) element ( row, 'small', '', note );
    return row;
}

function disclosure ( parent, text, open = false )
{
    const details = element ( parent, 'details' );
    details.open  = open;
    element ( details, 'summary', '', text );
    return details;
}

//--------------------------------------------------------------------------------------------------
// Each input reads from the same state as its group switch and the rendering loop.
//--------------------------------------------------------------------------------------------------

export function createControls ( settings, mechanisms, lights, actions )
{
    const bindings      = [];
    const panels        = [ ...document.querySelectorAll ( 'nav button' ) ];
    const camera        = byId ( 'camera' );
    const crew          = byId ( 'crew' );
    const descent       = createDescent ( settings );
    const roles         = [ '', 'Mission specialist', 'Commander', 'Flight engineer' ];

    function refresh ()
    {
        for ( const update of bindings ) update ();
        actions.invalidate ();
    }

    function toggle ( parent, label, read, write, disabled = () => false )
    {
        const row   = label ? element ( parent, 'label', 'row', label ) : parent;
        const input = element ( row, 'input' );
        input.type  = 'checkbox';
        input.setAttribute ( 'aria-label', label || parent.textContent );
        input.onchange = () =>
        {
            write ( input.checked );
            refresh ();
        };
        bindings.push ( () =>
        {
            const value         = read ();
            input.checked       = value === true;
            input.indeterminate = value === null;
            input.disabled      = disabled ();
        } );
        return input;
    }

    function group ( parent, label, children, read, write, disabled )
    {
        toggle ( parent, label, () =>
        {
            const count = children.filter ( read ).length;
            return !count ? false : count === children.length ? true : null;
        }, enabled => children.forEach ( child => write ( child, enabled ) ), disabled );
    }

    function slider ( parent, label, min, max, step, format, read, write, disabled = () => false )
    {
        const row    = element ( parent, 'label', 'slider' );
        const line   = element ( row, 'span', '', label );
        const output = element ( line, 'output' );
        const input  = element ( row, 'input' );
        Object.assign ( input, { type: 'range', min, step } );
        input.setAttribute ( 'aria-label', label );
        input.oninput = () =>
        {
            write ( input.valueAsNumber );
            refresh ();
        };
        function update ()
        {
            const value = read ();
            input.max   = typeof max === 'function' ? max () : max;
            input.value = value;
            input.style.setProperty ( '--amount', ( value - min ) / ( input.max - min ) * 100 + '%' );
            input.disabled = disabled ();
            output.value   = format ( value );
            input.setAttribute ( 'aria-valuetext', output.value );
        }
        bindings.push ( update );
        return update;
    }

    function panel ( name )
    {
        for ( const button of panels )
        {
            const active = button.dataset.panel === name;
            button.setAttribute ( 'aria-pressed', active );
            byId ( button.dataset.panel ).hidden = !active;
        }
        byId ( 'panels' ).scrollTop = 0;
        document.querySelector ( 'aside' ).scrollTop = 0;
    }

    function frame ( name )
    {
        camera.value = name;
        actions.frame ( name );
    }

    function restoreCamera ()
    {
        actions.fieldOfView.restore ();
        frame ( camera.value );
    }

    function mode ( landing )
    {
        if ( settings.landing === landing ) return;
        descent.pause ( performance.now () );
        settings.landing = landing;
        settings.extended.fill ( landing );
        settings.deployment.fill ( Number ( landing ) );
        settings.released.forEach ( hooks => hooks.fill ( landing ) );
        settings.unlock.forEach ( hooks => hooks.fill ( Number ( landing ) ) );
        for ( const seat of mechanisms.seats ) seat.target = landing ? 0 : 1;
        if ( !landing && !byId ( 'terrain' ).hidden ) panel ( 'systems' );
        else if ( landing && crew.hidden && byId ( 'capture' ).hidden ) panel ( 'terrain' );
        actions.environment ();
        actions.pose ();
        frame ( [ 'commander', 'hinge', 'deck2', 'crew', 'toilet', 'crane' ].includes ( camera.value ) ? camera.value : 'overview' );
        refresh ();
    }

    for ( const button of panels ) button.onclick = () => panel ( button.dataset.panel );
    camera.onchange            = () => frame ( camera.value );
    byId ( 'landing' ).onclick = () => mode ( true );
    byId ( 'orbit' ).onclick   = () => mode ( false );
    byId ( 'frame' ).onclick   = restoreCamera;
    byId ( 'lighting' ).onclick = () =>
    {
        settings.dim = !settings.dim;
        lights.setNight ( settings.dim );
        actions.environment ();
        refresh ();
    };
    byId ( 'fullscreen' ).onclick = () =>
    {
        if ( document.fullscreenElement ) document.exitFullscreen ();
        else document.documentElement.requestFullscreen ();
    };
    window.addEventListener ( 'keydown', event =>
    {
        if ( event.key === 'f' && !event.ctrlKey && !event.altKey && !event.metaKey ) restoreCamera ();
    } );

    bindings.push ( () =>
    {
        byId ( 'landing' ).setAttribute ( 'aria-pressed', settings.landing );
        byId ( 'orbit' ).setAttribute ( 'aria-pressed', !settings.landing );
        byId ( 'lighting' ).setAttribute ( 'aria-pressed', settings.dim );
        panels [ 0 ].disabled = !settings.landing;
        for ( const option of camera.querySelectorAll ( '[data-ground]' ) ) option.disabled = !settings.landing;
    } );

    //----------------------------------------------------------------------------------------------
    // Camera
    //----------------------------------------------------------------------------------------------

    const cameraControls = byId ( 'cameraControls' );
    const fieldOfView    = actions.fieldOfView;
    const viewName       = element ( heading ( cameraControls, 'Camera' ), 'small' );
    const updateFov      = slider ( cameraControls, 'FOV', DEFAULT_FOV, () => fieldOfView.maximum, 1,
                                   value => Math.round ( value ) + '°', () => fieldOfView.value, fieldOfView.set );
    fieldOfView.onChange = () =>
    {
        viewName.textContent = camera.selectedOptions [ 0 ].textContent;
        updateFov ();
    };

    element ( cameraControls, 'div', 'divider' );
    heading ( cameraControls, 'Camera travel' );
    for ( const [ movement, shortcut ] of [
        [ 'Dolly', 'Shift + ↑ / ↓' ],
        [ 'Truck', 'Shift + ← / →' ],
        [ 'Pedestal', 'Shift + Ctrl + ↑ / ↓' ]
    ] )
    {
        const row = element ( cameraControls, 'div', 'row', movement );
        element ( row, 'kbd', '', shortcut );
    }
    element ( cameraControls, 'p', '', 'Click the 3D view, then hold a shortcut to accelerate. Release to slow to a stop.' );

    //----------------------------------------------------------------------------------------------
    // The two rows mirror the ten numbered couches. Occupancy is independent of recline.
    //----------------------------------------------------------------------------------------------

    const seats      = heading ( crew, 'Seated explorers' );
    const occupied   = element ( seats, 'small' );
    const seatingMap = element ( crew, 'div', 'seat-map' );
    seatingMap.setAttribute ( 'role', 'group' );
    seatingMap.setAttribute ( 'aria-label', 'Seat occupancy' );
    mechanisms.seats.forEach ( ( _, i ) =>
    {
        const button = element ( seatingMap, 'button' );
        const label  = 'Seat ' + number ( i ) + ( roles [ i ] ? ' · ' + roles [ i ] : '' );
        button.title = label;
        button.setAttribute ( 'aria-label', label );
        element ( button, 'i' ).dataset.icon = 'vacant';
        element ( button, 'i' ).dataset.icon = 'occupied';
        element ( button, 'span', '', number ( i ) );
        button.onclick = () =>
        {
            const selected = settings.explorers.seats;
            selected [ i ] = !selected [ i ];
            actions.environment ();
            refresh ();
        };
        bindings.push ( () => button.setAttribute ( 'aria-pressed', settings.explorers.seats [ i ] ) );
    } );
    toggle ( crew, 'All seats', () =>
    {
        const selected = settings.explorers.seats;
        const count    = selected.filter ( Boolean ).length;
        occupied.textContent = count + ' / ' + selected.length;
        return !count ? false : count === selected.length ? true : null;
    }, state =>
    {
        settings.explorers.seats.fill ( state );
        actions.environment ();
    } );
    const deckView = element ( crew, 'button', 'wide', 'View crew deck' );
    deckView.insertAdjacentHTML ( 'afterbegin', '<i data-icon="camera"></i>' );
    deckView.onclick = () => frame ( 'deck2' );

    element ( crew, 'div', 'divider' );
    heading ( crew, 'Toilet compartment', 'Deck 2' );
    function setOccupant ( state )
    {
        settings.explorers.toilet = state;
        actions.environment ();
    }
    toggle ( crew, 'Seated on toilet', () => settings.explorers.toilet, setOccupant );
    const toiletView = element ( crew, 'button', 'wide', 'View toilet cutaway' );
    toiletView.insertAdjacentHTML ( 'afterbegin', '<i data-icon="camera"></i>' );
    toiletView.onclick = () => frame ( 'toilet' );

    element ( crew, 'div', 'divider' );
    heading ( crew, 'Standing explorers', 'Landing only' );
    for ( const [ key, label ] of [ [ 'ground', 'On terrain' ], [ 'doorway', 'Crew doorway' ] ] )
    {
        toggle ( crew, label, () => settings.landing && settings.explorers [ key ], state =>
        {
            settings.explorers [ key ] = state;
            actions.environment ();
        }, () => !settings.landing );
    }
    const hatchView = element ( crew, 'button', 'wide', 'Open and view crew hatch' );
    hatchView.insertAdjacentHTML ( 'afterbegin', '<i data-icon="camera"></i>' );
    hatchView.onclick = () =>
    {
        mechanisms.crew.target = 1;
        frame ( 'crew' );
        refresh ();
    };
    bindings.push ( () => hatchView.hidden = !settings.landing || !settings.explorers.doorway );

    //----------------------------------------------------------------------------------------------
    // Terrain and shared flight controls
    //----------------------------------------------------------------------------------------------

    const terrain = byId ( 'terrain' );
    const ground  = ( key, value ) =>
    {
        settings [ key ] = value;
        if ( key === 'minimum' ) settings.maximum = Math.max ( value, settings.maximum );
        if ( key === 'maximum' ) settings.minimum = Math.min ( value, settings.minimum );
        actions.rebuild ();
    };
    const noRocks = () => !settings.boulders;
    heading ( terrain, 'Ground', TERRAIN_SIZE + ' × ' + TERRAIN_SIZE + ' m' );
    slider ( terrain, 'Roughness', 0, 1, .01, metres, () => settings.roughness, value => ground ( 'roughness', value ) );
    element ( terrain, 'div', 'divider' );
    toggle ( heading ( terrain, 'Boulders' ), '', () => settings.boulders, value => ground ( 'boulders', value ) );
    slider ( terrain, 'Count', 0, MAXIMUM_BOULDERS, 1, String, () => settings.count, value => ground ( 'count', value ), noRocks );
    slider ( terrain, 'Minimum diameter', .1, 2, .01, metres, () => settings.minimum, value => ground ( 'minimum', value ), noRocks );
    slider ( terrain, 'Maximum diameter', .1, 2, .01, metres, () => settings.maximum, value => ground ( 'maximum', value ), noRocks );
    const shuffle = element ( terrain, 'button', 'wide', 'Randomize terrain' );
    shuffle.insertAdjacentHTML ( 'afterbegin', '<i data-icon="shuffle"></i>' );
    shuffle.onclick = () => ground ( 'seed', settings.seed + 1 );

    const playButton     = byId ( 'playDescent' );
    const speeds         = byId ( 'descentSpeed' );
    const updateAltitude = slider ( byId ( 'altitudeControl' ), 'Altitude', 0, MAXIMUM_ALTITUDE, .01,
        value => settings.landing ? metres ( value ) : 'Orbit', () => settings.altitude, value =>
        {
            descent.seek ( value );
            actions.pose ();
        }, () => !settings.landing );

    playButton.onclick = () =>
    {
        if ( descent.playing ) descent.pause ( performance.now () );
        else descent.play ( performance.now () );
        actions.pose ();
        refresh ();
    };
    for ( const button of speeds.children )
    {
        button.onclick = () =>
        {
            const moving = descent.playing;
            descent.setSpeed ( Number ( button.value ), performance.now () );
            if ( moving ) actions.pose ();
            refresh ();
        };
    }
    bindings.push ( () =>
    {
        playButton.hidden = speeds.hidden = !settings.landing;
        playButton.querySelector ( 'span' ).textContent            = descent.playing ? 'Pause' : 'Play';
        playButton.querySelector ( '[data-icon="play"]' ).hidden  = descent.playing;
        playButton.querySelector ( '[data-icon="pause"]' ).hidden = !descent.playing;
        playButton.title = descent.playing ? 'Pause descent' : settings.altitude ? 'Descend from this altitude' : 'Descend from 10 m';
        for ( const button of speeds.children )
        {
            button.setAttribute ( 'aria-pressed', descent.speed === Number ( button.value ) );
        }
    } );

    function advanceDescent ( time )
    {
        if ( !descent.advance ( time ) ) return false;
        if ( descent.playing ) updateAltitude ();
        else refresh ();
        return true;
    }

    const stations = [ 0, 1, 2, 3 ];
    const extend   = ( i, state ) =>
    {
        settings.extended [ i ] = state;
        settings.released [ i ].fill ( state );
    };
    group ( byId ( 'allGear' ), 'Landing gear', stations, i => settings.extended [ i ], extend );

    //----------------------------------------------------------------------------------------------
    // Station controls and live measurements
    //----------------------------------------------------------------------------------------------

    const gear = byId ( 'gear' );
    heading ( gear, 'Landing gear' );
    toggle ( gear, 'Automatic suspension', () => settings.automatic, state =>
    {
        settings.automatic = state;
        actions.pose ();
    } );
    element ( gear, 'p', '', 'Turn off automatic suspension to set each stroke and tilt. Unlock the hooks to articulate a foot.' );
    const readings = [];
    for ( const i of stations )
    {
        const name    = 'Foot ' + number ( i );
        const details = disclosure ( gear, name, true );
        const row     = element ( details, 'div', 'leg' );
        toggle ( row, 'Extended', () => settings.extended [ i ], state => extend ( i, state ) );
        const released = j => settings.released [ i ] [ j ];
        const release  = ( j, state ) => settings.released [ i ] [ j ] = state;
        const stowed   = () => !settings.extended [ i ];
        const hooks    = [ 0, 1, 2, 3 ];
        group ( row, 'Unlocked', hooks, released, release, stowed );
        const capture  = disclosure ( details, 'Individual hooks' );
        for ( const j of hooks )
        {
            toggle ( capture, 'Release hook ' + number ( j ), () => released ( j ), state => release ( j, state ), stowed );
        }
        const manual = element ( details, 'div' );
        bindings.push ( () => manual.hidden = settings.automatic );
        const degrees = value => value.toFixed ( 1 ) + '°';
        for ( const [ key, label ] of [ [ 'compression', 'Stroke' ], [ 'tilt', 'Radial tilt' ], [ 'crossTilt', 'Cross tilt' ] ] )
        {
            const stroke = key === 'compression';
            slider ( manual, label, stroke ? 0 : -8, stroke ? 200 : 8, stroke ? 1 : .1,
                     stroke ? value => Math.round ( value ) + ' mm' : degrees,
                     () => settings [ key ] [ i ] * ( stroke ? 200 : 1 ), value =>
                     {
                         settings [ key ] [ i ] = value / ( stroke ? 200 : 1 );
                         actions.pose ();
                     }, () => stowed () || ( !stroke && !hooks.every ( released ) ) );
        }

        const cells  = element ( byId ( 'stations' ), 'tr' );
        const button = element ( element ( cells, 'td' ), 'button' );
        element ( button, 'span', '', number ( i ) );
        button.title   = 'Inspect ' + name;
        button.onclick = () => frame ( 'foot' + ( i + 1 ) );
        readings.push ( { button, stroke: element ( cells, 'td' ), tilt: element ( cells, 'td' ), gap: element ( cells, 'td' ) } );
    }

    function report ( contacts )
    {
        const status = byId ( 'contact' );
        let planted  = 0;
        contacts.forEach ( ( { compression, tilt, gap }, i ) =>
        {
            const row     = readings [ i ];
            const contact = gap !== null && Math.abs ( gap ) <= .001 && settings.deployment [ i ] === 1;
            const stroke  = Math.round ( compression * 1000 );
            if ( contact ) ++planted;
            row.stroke.style.setProperty ( '--stroke', stroke / 200 * 42 + '%' );
            row.stroke.textContent = stroke + ' mm';
            row.tilt.textContent   = tilt.toFixed ( 1 ) + '°';
            row.gap.textContent    = gap === null ? '—' : gap < 1 ? Math.round ( gap * 1000 ) + ' mm' : metres ( gap );
            row.button.className   = contact ? 'planted' : settings.landing ? 'warning' : '';
        } );
        status.textContent = settings.landing ? planted + ' / 4 supported' : 'In orbit';
        status.dataset.state = !settings.landing ? '' : planted === 4 ? 'planted' : 'warning';
    }

    //----------------------------------------------------------------------------------------------
    // Mechanisms
    //----------------------------------------------------------------------------------------------

    const systems = byId ( 'systems' );
    function switchMotion ( parent, label, control, prepare )
    {
        toggle ( parent, label, () => Boolean ( control.target ), state =>
        {
            if ( prepare ) prepare ( state );
            control.target = Number ( state );
        } );
    }

    function entrance ( name, hatch, ladder )
    {
        switchMotion ( systems, name + ' hatch', hatch, state =>
        {
            if ( state ) return;
            ladder.set ( false );

            // Cancel an unstarted transfer if the operator reverses the opening door.

            if ( hatch === mechanisms.cargo )
            {
                mechanisms.crane.set ( false );
                if ( hatch.value < 1 ) mechanisms.unload.target = mechanisms.unload.value;
            }
        } );
        const input = toggle ( systems, name + ' ladder', () => Boolean ( ladder.target ), state =>
        {
            ladder.set ( state );
            actions.invalidate ( true );
        } );
        input.parentElement.title = 'Deploy after opening the hatch. Closing the hatch stows the ladder.';
    }

    heading ( systems, 'Hatches and ladders' );
    entrance ( 'Crew', mechanisms.crew, mechanisms.crewLadder );
    entrance ( 'Cargo', mechanisms.cargo, mechanisms.cargoLadder );
    switchMotion ( systems, 'Nose cone', mechanisms.nose, state =>
    {
        if ( !state ) mechanisms.docking.target = 0;
    } );
    switchMotion ( systems, 'Docking hatch', mechanisms.docking, state =>
    {
        if ( state ) mechanisms.nose.target = 1;
    } );

    element ( systems, 'div', 'divider' );
    const { crane, hoist, cargoLadder, unload } = mechanisms;
    const craneView = element ( heading ( systems, 'Cargo crane' ), 'button', '', 'View' );
    craneView.insertAdjacentHTML ( 'afterbegin', '<i data-icon="camera"></i>' );
    craneView.setAttribute ( 'aria-label', 'View cargo crane' );
    craneView.title   = 'Open the cargo hatch to inspect the crane';
    craneView.onclick = () =>
    {
        mechanisms.cargo.target = 1;
        frame ( 'crane' );
        refresh ();
        craneNote.scrollIntoView ( { block: 'nearest' } );
    };
    toggle ( systems, 'Deploy crane', () => Boolean ( crane.target ), crane.set );
    const MAXIMUM_PAYOUT = 5;
    slider ( systems, 'Cable payout', 0, MAXIMUM_PAYOUT, .01, metres,
             () => hoist.target * MAXIMUM_PAYOUT, value => hoist.target = value / MAXIMUM_PAYOUT,
             () => !crane.target || Boolean ( cargoLadder.target ) );
    const craneNote = element ( systems, 'p' );
    bindings.push ( () =>
    {
        craneNote.textContent = cargoLadder.target ? 'Remove the cargo ladder to lower the carabiner.'
                                                  : 'Deploying opens the cargo hatch. The cable reels in before the crane folds.';
    } );

    element ( systems, 'div', 'divider' );
    heading ( systems, 'Cabin' );
    switchMotion ( systems, 'Remove aeroshell', mechanisms.shell );
    const cutaway = element ( element ( systems, 'label', 'row', 'Aeroshell cutaway' ), 'select' );
    cutaway.title = 'Hide both skins and the landing rockets on one side. ±xz cuts the corresponding Y side and ±xy cuts the corresponding Z side.';
    for ( const plane of [ 'None', '+xz', '+xy', '-xz', '-xy' ] ) cutaway.add ( new Option ( plane, plane ) );
    cutaway.onchange = () =>
    {
        settings.cutaway = cutaway.value;
        actions.invalidate ( true );
    };
    bindings.push ( () => cutaway.value = settings.cutaway );
    switchMotion ( systems, 'Toilet cover', mechanisms.toilet );
    toggle ( systems, 'Unload cargo', () => Boolean ( unload.target ), unload.set );
    function seatSelector ( parent, label, seats )
    {
        const select = element ( element ( parent, 'label', 'row', label ), 'select' );
        for ( const [ value, text ] of [ [ 1, 'Orbit · 90°' ], [ 0, 'Entry · 65°' ], [ -1, 'Ground · 20°' ] ] )
        {
            select.add ( new Option ( text, value ) );
        }
        if ( seats.length > 1 )
        {
            const mixed = new Option ( 'Mixed', '' );
            mixed.disabled = true;
            select.add ( mixed );
        }
        select.onchange = () =>
        {
            for ( const seat of seats ) seat.target = Number ( select.value );
            refresh ();
        };
        bindings.push ( () => select.value = seats.every ( seat => seat.target === seats [ 0 ].target ) ? seats [ 0 ].target : '' );
    }
    seatSelector ( systems, 'All seats', mechanisms.seats );
    seatSelector ( systems, 'Seats 02–04', mechanisms.seats.slice ( 1, 4 ) );
    element ( systems, 'p', '', 'The console stays lit between Entry and Orbit. It goes dark when seats 02–04 disagree or the panel folds away for Ground.' );
    const seating = disclosure ( systems, 'Individual seats' );
    mechanisms.seats.forEach ( ( seat, i ) =>
    {
        const label = roles [ i ] ? number ( i ) + ' · ' + roles [ i ] : 'Seat ' + number ( i );
        seatSelector ( seating, label, [ seat ] );
    } );
    element ( systems, 'div', 'divider' );
    heading ( systems, 'Recovery bays' );
    element ( systems, 'p', '', 'Release an entire bay or expand it to test its parts separately.' );
    for ( const { name, parts } of mechanisms.bays )
    {
        const details = disclosure ( systems, ( name.startsWith ( 'D' ) ? 'Drogue ' : 'Main ' ) + name );
        group ( details.firstChild, '', parts, part => part.control.target, ( part, state ) => part.control.target = Number ( state ) );
        for ( const part of parts ) switchMotion ( details, part.name, part.control );
    }

    //----------------------------------------------------------------------------------------------
    // Lighting
    //----------------------------------------------------------------------------------------------

    const lamps    = byId ( 'lights' );
    const fixtures = lights.groups.flatMap ( item => item.fixtures );
    const enabled  = fixture => fixture.enabled;
    const apply    = ( fixture, state ) => fixture.set ( state );

    group ( heading ( lamps, 'All lights' ), '', fixtures, enabled, apply );
    slider ( lamps, 'Spotlight brightness', 0, 1, 'any', value => spotlightBrightness ( value ).toFixed ( 4 ),
             () => Math.sqrt ( settings.brightness / 2 ), value =>
             {
                 settings.brightness = spotlightBrightness ( value );
                 lights.setBrightness ( settings.brightness );
             } );
    element ( lamps, 'p', '', 'Use the moon button to switch all ten spotlights. Choose Overhead to inspect the light pools.' );

    function lightGroup ( parent, name, members )
    {
        const details = disclosure ( parent, name, parent === lamps );
        group ( details.firstChild, '', members, enabled, apply );
        return details;
    }

    function beamSliders ( parent, name, beam )
    {
        const panel = element ( parent, 'div', 'beam-controls' );
        panel.setAttribute ( 'role', 'group' );
        panel.setAttribute ( 'aria-label', name + ' beam controls' );
        const degrees = value => value + '°';
        slider ( panel, 'Angle from vertical', 20, 70, 1, degrees, () => beam.angle, value => beam.angle = value );
        slider ( panel, 'Beam width', 10, 90, 1, degrees, () => beam.width, value => beam.width = value );
        slider ( panel, 'Ground light pool diffusion', 0, 100, 1, value => value + '%',
                 () => beam.diffusion, value => beam.diffusion = value );
        const restore = element ( panel, 'button', 'wide', 'Reset beam settings' );
        restore.onclick = () =>
        {
            Object.assign ( beam, beam.defaults );
            refresh ();
        };
    }

    const spotlights  = lightGroup ( lamps, 'Spotlights', lights.floodlights );
    const otherLights = lightGroup ( lamps, 'Other lights', fixtures.filter ( fixture => !fixture.spotlight ) );
    for ( const { name, fixtures, beam } of lights.groups )
    {
        const parent  = fixtures [ 0 ].spotlight ? spotlights : otherLights;
        const details = lightGroup ( parent, name, fixtures );
        if ( beam ) beamSliders ( details, name, beam );
        for ( const fixture of fixtures ) toggle ( details, fixture.name, () => fixture.enabled, fixture.set );
    }

    for ( const icon of document.querySelectorAll ( '[data-icon]' ) )
    {
        icon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS [ icon.dataset.icon ]}"/></svg>`;
    }

    byId ( 'reset' ).onclick = () =>
    {
        descent.reset ();
        fieldOfView.reset ();
        actions.reset ();
        for ( const fixture of fixtures ) fixture.set ( !fixture.spotlight );
        for ( const details of document.querySelectorAll ( 'details' ) )
        {
            details.open = details.parentElement === gear || details.parentElement === lamps;
        }
        frame ( 'overview' );
        panel ( 'terrain' );
        refresh ();
    };

    function inspectConsole ()
    {
        mode ( false );
        frame ( 'hinge' );
    }

    function inspectToilet ()
    {
        panel ( 'crew' );
        setOccupant ( true );
        frame ( 'toilet' );
        refresh ();
        toiletView.scrollIntoView ( { block: 'nearest' } );
    }

    function inspectCrane ()
    {
        panel ( 'systems' );
        craneView.click ();
    }

    function inspectLights ()
    {
        panel ( 'lights' );
        frame ( 'overhead' );
        if ( !settings.dim ) byId ( 'lighting' ).click ();
    }

    return { report, advanceDescent, inspectConsole, inspectToilet, inspectCrane, inspectLights, reset: byId ( 'reset' ).onclick };
}
