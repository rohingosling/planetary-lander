//--------------------------------------------------------------------------------------------------
// Project: Lander Test Environment
// Version: 1.0
// Date:    2026-12-24
// Author:  Rohin Gosling
// Description: Save PNG stills and silent video from the current camera or the complete viewer.
//--------------------------------------------------------------------------------------------------

const byId        = id => document.getElementById ( id );
const FRAME_RATE  = 30;
const MAX_PIXELS  = 16777216;
const VIDEO_TYPES = [ 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4' ];

function screenSize ()
{
    return [ Math.round ( window.innerWidth * devicePixelRatio ), Math.round ( window.innerHeight * devicePixelRatio ) ];
}

function canvasContext ( width, height )
{
    const canvas  = document.createElement ( 'canvas' );
    canvas.width  = width;
    canvas.height = height;
    const context = canvas.getContext ( '2d', { alpha: false } );
    if ( !context ) throw new Error ( 'Unable to create the capture canvas. Try a smaller resolution.' );
    return context;
}

//--------------------------------------------------------------------------------------------------
// Rasterize only the viewer controls. Never request desktop access or include other windows.
// The serialized page needs the live form properties and panel scroll positions from the DOM.
//--------------------------------------------------------------------------------------------------

function interfaceMarkup ()
{
    // Copy just the active panel. Hidden pages contain hundreds of controls.

    function copy ( element )
    {
        if ( element.hidden || element.id === 'world' || element.id === 'captureNotice' ) return '';
        const clone = element.cloneNode ( false );
        if ( element instanceof HTMLInputElement )
        {
            clone.setAttribute ( 'value', element.value );
            clone.toggleAttribute ( 'checked', element.checked );
            if ( element.indeterminate ) clone.classList.add ( 'mixed' );
        }
        if ( element instanceof HTMLOptionElement ) clone.toggleAttribute ( 'selected', element.selected );
        for ( const child of element.childNodes )
        {
            if ( child.nodeType === Node.TEXT_NODE ) clone.append ( child.data );
            else if ( child.nodeType === Node.ELEMENT_NODE ) clone.append ( copy ( child ) );
        }
        return clone;
    }

    const body = document.createElement ( 'body' );
    body.append ( copy ( document.querySelector ( 'header' ) ), copy ( document.querySelector ( 'main' ) ) );
    const panelScroll = byId ( 'panels' ).scrollTop;
    const asideScroll = document.querySelector ( 'aside' ).scrollTop;
    const style       = document.createElement ( 'style' );
    style.textContent = document.head.querySelector ( 'style' ).textContent + `
        :root { background: transparent; }
        input.mixed::before { transform: translateX( 7.5px ); background: var( --amber ); }
        #panels > section { transform: translateY( -${panelScroll}px ); }
        #panels, #telemetry { transform: translateY( -${asideScroll}px ); }
        aside, #panels { overflow: hidden; }
        * { transition: none !important; }`;
    body.prepend ( style );
    const markup = new XMLSerializer ().serializeToString ( body );
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${innerWidth}" height="${innerHeight}">` +
           `<foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`;
}

function createFrame ( scene, settings, width, height, includeUI )
{
    const output = canvasContext ( width, height );
    if ( !includeUI )
    {
        return { canvas: output.canvas, draw: async () => scene.drawCapture ( output, settings.cutaway ) };
    }
    const overlay = new Image ();
    let previous  = '';
    let content;

    function bounds ( name )
    {
        const rectangle = byId ( name ).getBoundingClientRect ();
        return [ rectangle.left, rectangle.top, rectangle.width, rectangle.height ]
            .map ( value => Math.round ( value * devicePixelRatio ) );
    }

    async function draw ()
    {
        // Switching between Landing and Orbit can change the timeline height on narrow screens.

        const [ left, top, viewWidth, viewHeight ] = bounds ( 'world' );
        const [ x, y, axesWidth, axesHeight ]      = bounds ( 'axes' );
        if ( content?.canvas.width !== viewWidth || content.canvas.height !== viewHeight )
        {
            content = canvasContext ( viewWidth, viewHeight );
        }
        scene.drawCapture ( content, settings.cutaway );

        // Finish the overlay before updating the recorded canvas so a partial frame cannot escape.

        content.drawImage ( byId ( 'axes' ), x - left, y - top, axesWidth, axesHeight );
        const markup = interfaceMarkup ();
        if ( previous !== markup )
        {
            overlay.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent ( markup );
            await overlay.decode ();
            previous = markup;
        }
        output.drawImage ( content.canvas, left, top );
        output.drawImage ( overlay, 0, 0, width, height );
    }

    return { canvas: output.canvas, draw };
}

//--------------------------------------------------------------------------------------------------
// A browser grants write access to a picked folder. Keep each handle separate and fall back to
// a normal download if access expires or writing fails.
//--------------------------------------------------------------------------------------------------

function createDestination ( kind, notify )
{
    const path   = byId ( kind + 'Path' );
    const choose = byId ( kind + 'Folder' );
    const clear  = byId ( kind + 'Clear' );
    let folder   = null;

    function select ( directory )
    {
        folder       = directory;
        path.value   = folder ? folder.name : 'Browser downloads';
        path.title   = folder ? folder.name : choose.title;
        clear.hidden = !folder;
    }

    choose.hidden  = !window.showDirectoryPicker;
    choose.onclick = async () =>
    {
        try
        {
            select ( await window.showDirectoryPicker ( { id: 'lander-' + kind, mode: 'readwrite' } ) );
        }
        catch ( error )
        {
            if ( error.name !== 'AbortError' ) notify ( 'Cannot select that folder. ' + error.message, true );
        }
    };
    if ( !choose.hidden ) path.onclick = () => choose.click ();
    clear.onclick = () => select ( null );
    select ( null );

    return async ( data, extension ) =>
    {
        if ( !data?.size ) throw new Error ( 'Capture produced no data. Try a smaller resolution.' );
        const timestamp = new Date ().toISOString ().replace ( /[:.]/g, '-' );
        const filename  = `lander-${timestamp}.${extension}`;
        const directory = folder;
        if ( directory )
        {
            try
            {
                const file   = await directory.getFileHandle ( filename, { create: true } );
                const writer = await file.createWritable ();
                await writer.write ( data );
                await writer.close ();
                notify ( `Saved to ${directory.name}/${filename}` );
                return;
            }
            catch
            {
                notify ( 'Could not write to ' + directory.name + '. Downloading instead.', true );
            }
        }
        const link    = document.createElement ( 'a' );
        link.href     = URL.createObjectURL ( data );
        link.download = filename;
        link.click ();
        setTimeout ( () => URL.revokeObjectURL ( link.href ), 60000 );
        if ( !directory ) notify ( 'Downloading ' + filename );
    };
}

//--------------------------------------------------------------------------------------------------
// Keep the two custom sizes independent of the read-only display dimensions.
//--------------------------------------------------------------------------------------------------

function createResolution ( kind, includeUI )
{
    const fields = [ byId ( kind + 'Width' ), byId ( kind + 'Height' ) ];
    const custom = fields.map ( field => field.valueAsNumber );
    fields.forEach ( ( field, index ) =>
    {
        field.oninput = () =>
        {
            if ( !includeUI.checked && field.validity.valid ) custom [ index ] = field.valueAsNumber;
        };
    } );

    function refresh ()
    {
        const values = includeUI.checked ? screenSize () : custom;
        fields.forEach ( ( field, index ) =>
        {
            field.disabled = includeUI.checked;
            field.value    = values [ index ];
        } );
    }

    function read ()
    {
        if ( includeUI.checked ) return screenSize ();
        if ( fields.some ( field => !field.validity.valid ) )
        {
            throw new Error ( 'Enter a whole number from 1 to 8192 for each ' + kind + ' dimension.' );
        }
        if ( custom [ 0 ] * custom [ 1 ] > MAX_PIXELS ) throw new Error ( 'Choose a resolution of 16 megapixels or less.' );
        return custom;
    }

    return { refresh, read };
}

export function createCapture ( scene, settings )
{
    const screenshot = byId ( 'screenshot' );
    const record     = byId ( 'record' );
    const includeUI  = byId ( 'includeUI' );
    const notice     = byId ( 'captureNotice' );
    const stillSize  = createResolution ( 'screenshot', includeUI );
    const videoSize  = createResolution ( 'video', includeUI );
    const saveStill  = createDestination ( 'screenshot', notify );
    const saveVideo  = createDestination ( 'video', notify );
    const videoType  = window.MediaRecorder && HTMLCanvasElement.prototype.captureStream &&
                       VIDEO_TYPES.find ( type => MediaRecorder.isTypeSupported ( type ) );
    const extension  = videoType?.includes ( 'mp4' ) ? 'mp4' : 'webm';
    let recording    = null;
    let timer;

    function notify ( message, warning = false )
    {
        clearTimeout ( timer );
        notice.textContent = message;
        notice.classList.toggle ( 'warning', warning );
        notice.hidden = false;
        timer = setTimeout ( () => notice.hidden = true, warning ? 6000 : 3000 );
    }

    function refresh ()
    {
        stillSize.refresh ();
        videoSize.refresh ();
        byId ( 'captureMode' ).textContent = includeUI.checked ? 'Full viewer' : '3D view';
        byId ( 'captureHint' ).textContent = includeUI.checked
            ? 'Use the current window size, including controls and telemetry.'
            : 'Capture only the 3D view at the sizes below.';
    }

    byId ( 'videoFormat' ).textContent = videoType ? extension.toUpperCase () + ' · ' + FRAME_RATE + ' fps' : 'Unavailable';
    record.disabled = !videoType;
    if ( !videoType ) record.title = 'Video recording is unavailable in this browser';
    if ( !window.showDirectoryPicker )
    {
        byId ( 'captureSupport' ).hidden      = false;
        byId ( 'captureSupport' ).textContent = 'This browser saves captures through its download settings.';
    }

    function resize ()
    {
        if ( !includeUI.checked ) return;
        refresh ();
        if ( !recording ) return;
        const [ width, height ] = screenSize ();
        const canvas            = recording.frame.canvas;
        if ( canvas.width !== width || canvas.height !== height ) stop ( 'Window resized. Recording stopped.' );
    }

    function watchPixelRatio ()
    {
        const query = matchMedia ( `(resolution: ${devicePixelRatio}dppx)` );
        query.addEventListener ( 'change', () =>
        {
            watchPixelRatio ();
            resize ();
        }, { once: true } );
    }

    includeUI.onchange = refresh;
    window.addEventListener ( 'resize', resize );
    watchPixelRatio ();
    refresh ();

    screenshot.onclick = async () =>
    {
        try
        {
            const frame = createFrame ( scene, settings, ...stillSize.read (), includeUI.checked );
            const drawn = frame.draw ();
            if ( !recording ) scene.endCapture ();
            screenshot.disabled = true;
            await drawn;
            const image = await new Promise ( resolve => frame.canvas.toBlob ( resolve, 'image/png' ) );
            await saveStill ( image, 'png' );
        }
        catch ( error )
        {
            notify ( error.message, true );
        }
        finally
        {
            screenshot.disabled = false;
        }
    };

    function recordingControls ( active )
    {
        record.setAttribute ( 'aria-pressed', active );
        record.setAttribute ( 'aria-label', active ? 'Stop recording' : 'Record' );
        record.title = active ? 'Stop recording' : 'Record video';
        record.querySelector ( 'span' ).textContent = active ? 'Stop' : 'Record';
        includeUI.disabled = active;
        for ( const name of [ 'videoWidth', 'videoHeight', 'videoFolder', 'videoClear', 'videoPath' ] )
        {
            byId ( name ).disabled = active || ( includeUI.checked && byId ( name ).type === 'number' );
        }
    }

    function stop ( message )
    {
        if ( !recording || recording.recorder.state === 'inactive' ) return;
        record.disabled = true;
        recording.recorder.stop ();
        if ( message ) notify ( message, true );
    }

    function release ( stream )
    {
        for ( const track of stream?.getTracks () || [] ) track.stop ();
        recording = null;
        scene.endCapture ();
        recordingControls ( false );
        record.disabled = false;
    }

    record.onclick = async () =>
    {
        if ( recording ) return stop ();
        let stream;
        try
        {
            const frame = createFrame ( scene, settings, ...videoSize.read (), includeUI.checked );
            record.disabled = true;
            recordingControls ( true );
            await frame.draw ();
            stream = frame.canvas.captureStream ( FRAME_RATE );
            const recorder = new MediaRecorder ( stream, { mimeType: videoType } );
            const chunks   = [];
            recorder.ondataavailable = event =>
            {
                if ( event.data.size ) chunks.push ( event.data );
            };
            recorder.onerror = event => notify ( event.error?.message || 'Recording failed. Try a smaller size.', true );
            recorder.onstop  = async () =>
            {
                release ( stream );
                try
                {
                    await saveVideo ( new Blob ( chunks, { type: recorder.mimeType } ), extension );
                }
                catch ( error )
                {
                    notify ( error.message, true );
                }
            };
            recorder.start ( 1000 );
            recording = { recorder, frame, drawing: false, next: performance.now () };
            record.disabled = false;
            resize ();
        }
        catch ( error )
        {
            release ( stream );
            notify ( error.message, true );
        }
    };

    // Called immediately after the live render. Skip frames when the encoder or overlay is busy.

    return time =>
    {
        const current = recording;
        if ( !current || current.drawing || time < current.next || current.recorder.state !== 'recording' ) return;
        current.drawing = true;
        const interval  = 1000 / FRAME_RATE;
        current.next   += ( 1 + Math.floor ( ( time - current.next ) / interval ) ) * interval;
        current.frame.draw ().catch ( error =>
        {
            if ( recording === current ) stop ( error.message );
        } ).finally ( () => current.drawing = false );
    };
}
