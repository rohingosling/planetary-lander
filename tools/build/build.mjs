//--------------------------------------------------------------------------------------------------
// Project:     Lander Test Environment
// Version:     1.1
// Date:        2026-12-25
// Author:      Rohin Gosling
// Description: Pack the live LOD0, Planetfall explorer and viewer into a portable HTML file.
//--------------------------------------------------------------------------------------------------

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath }              from 'node:url';
import { gzipSync }                   from 'node:zlib';
import { build }                      from '../../.build/node_modules/esbuild/lib/main.js';

const ROOT         = new URL ( '../../', import.meta.url );
const SOURCE       = new URL ( 'src/lander-test-environment/', ROOT );
const DEPENDENCIES = new URL ( '.build/node_modules/', ROOT );
const DISTRIBUTION = new URL ( 'dist/lander-test-environment/', ROOT );
const DESTINATION  = new URL ( 'index.html', DISTRIBUTION );

async function pack ( path )
{
    const bytes = await readFile ( new URL ( path, ROOT ) );
    return gzipSync ( bytes, { level: 6 } ).toString ( 'base64' );
}

const bundle = await build (
{
    absWorkingDir: fileURLToPath ( ROOT ),
    entryPoints:   [ fileURLToPath ( new URL ( 'main.js', SOURCE ) ) ],
    nodePaths:     [ fileURLToPath ( DEPENDENCIES ) ],
    bundle:        true,
    minify:        true,
    legalComments: 'inline',
    format:        'iife',
    target:        'es2022',
    write:         false
} );

const template = await readFile ( new URL ( 'index.html', SOURCE ), 'utf8' );
const style    = await readFile ( new URL ( 'style.css', SOURCE ), 'utf8' );
const license  = await readFile ( new URL ( 'three/LICENSE', DEPENDENCIES ), 'utf8' );
const script   = bundle.outputFiles [ 0 ].text.replace ( /<\/script/gi, '<\\/script' );
const lander   = await pack ( 'assets/models/planetary-lander.glb' );
const explorer = await pack ( 'assets/sources/planetfall/crew-male.lod0.glb' );
const html     = template.replace ( '<!-- styles -->', () => `<style>\n${style}\n</style>` )
                         .replace ( '<!-- runtime -->', () =>
                             `<!-- Three.js license\n${license} -->\n` +
                             `<script id="lander" type="application/octet-stream">${lander}</script>\n` +
                             `<script id="explorer" type="application/octet-stream">${explorer}</script>\n` +
                             `<script>${script}</script>` );

await mkdir ( DISTRIBUTION, { recursive: true } );
await writeFile ( DESTINATION, html );
console.log ( `Built ${fileURLToPath ( DESTINATION )} (${( Buffer.byteLength ( html ) / 1048576 ).toFixed ( 1 )} MiB)` );
