# Planetary Lander

[![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-F7DF1E?style=flat&logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat&logo=html5&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/HTML)
[![CSS](https://img.shields.io/badge/CSS-663399?style=flat&logo=css&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/CSS)
[![Three.js](https://img.shields.io/badge/Three.js-r187-000000?style=flat&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![WebGL](https://img.shields.io/badge/WebGL-2-990000?style=flat&logo=webgl&logoColor=white)](https://www.khronos.org/webgl/)
[![glTF](https://img.shields.io/badge/glTF-2.0-87C540?style=flat&logo=gltf&logoColor=white)](https://www.khronos.org/gltf/)
[![Node.js](https://img.shields.io/badge/Node.js-22.12%2B-5FA04E?style=flat&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![esbuild](https://img.shields.io/badge/esbuild-0.28.2-FFCF00?style=flat&logo=esbuild&logoColor=black)](https://esbuild.github.io/)

<p align="center">
  <a href="https://rohingosling.github.io/planetary-lander/"><img src="docs/images/launch.svg" alt="Launch Lander Test Environment"></a>
</p>

<p align="center">
  <img src="docs/images/test-environment.png" width="100%" alt="Lander Test Environment showing the capsule on rocky terrain with the landing gear deployed">
</p>

<table>
  <tr>
    <td width="25%"><a href="assets/images/screenshots/crew-ladder.png"><img src="assets/images/screenshots/crew-ladder.png" width="100%" alt="Lander on rocky terrain with the crew ladder deployed and an explorer standing nearby"></a></td>
    <td width="25%"><a href="assets/images/screenshots/orbital-docking-port.png"><img src="assets/images/screenshots/orbital-docking-port.png" width="100%" alt="Lander in orbit with the nose cone open and docking port exposed"></a></td>
    <td width="25%"><a href="assets/images/screenshots/flight-console.png"><img src="assets/images/screenshots/flight-console.png" width="100%" alt="Crew member seated at the illuminated flight console"></a></td>
    <td width="25%"><a href="assets/images/screenshots/cargo-crane.png"><img src="assets/images/screenshots/cargo-crane.png" width="100%" alt="Close-up of the cargo crane extended through the open hatch"></a></td>
  </tr>
  <tr>
    <td width="25%"><a href="assets/images/screenshots/aeroshell-cutaway.png"><img src="assets/images/screenshots/aeroshell-cutaway.png" width="100%" alt="Aeroshell cutaway showing the three decks and landing gear"></a></td>
    <td width="25%"><a href="assets/images/screenshots/exposed-decks.png"><img src="assets/images/screenshots/exposed-decks.png" width="100%" alt="Exposed decks, crew seats and tanks with the aeroshell removed"></a></td>
    <td width="25%"><a href="assets/images/screenshots/night-floodlights-1.png"><img src="assets/images/screenshots/night-floodlights-1.png" width="100%" alt="Elevated view of the lander's floodlights illuminating rocky terrain at night"></a></td>
    <td width="25%"><a href="assets/images/screenshots/night-floodlights-2.png"><img src="assets/images/screenshots/night-floodlights-2.png" width="100%" alt="Floodlights illuminating the crew ladder and an explorer at night"></a></td>
  </tr>
</table>

Explore an animated 3D model of a ten-person spacecraft designed for propulsive landings. Use the **Lander Test Environment** online or offline to inspect the vehicle, deploy the landing gear and test how the suspension responds to uneven ground.

The capsule stands **12 m** tall with its nose closed and gear stowed. Behind a **10 m** heat shield there are three decks, ten seats and a folding cargo crane. Remove the aeroshell to inspect the interior, or follow an individual foot mechanism as it touches a boulder and the suspension takes the load.

<p align="center">
  <img src="assets/images/planetary-lander.gif" width="100%" alt="The lander opens its nose cap, deploys its landing gear and touches down on rocky terrain. Exterior lights illuminate the ground after dark.">
</p>

<br>

<a id="table-of-contents"></a>

## 📋 Table of Contents

- [🚀 Quick Start](#quick-start)
- [🎛️ Lander Test Environment](#lander-test-environment)
- [📷 Screenshots and Video Recording](#screenshots-and-video-recording)
- [🧩 3D Models and Animations](#models-and-animations)
- [🛠️ Build From Source](#build-from-source)
- [🗂️ Project Layout](#project-layout)
- [⚠️ Notes and Limitations](#notes-and-limitations)

<br>

<a id="quick-start"></a>

## 🚀 Quick Start

1. [Launch Lander Test Environment](https://rohingosling.github.io/planetary-lander/) in a browser with JavaScript and WebGL 2 enabled.

2. In **Landing** mode, press **Play**. The lander starts 10 m above its resting position and descends in 10 seconds at **1.0x**. Watch **Foot contact** to see which pad touches first.

To use the viewer **offline**, [download the ZIP archive](https://github.com/rohingosling/planetary-lander/archive/refs/heads/main.zip), extract it and open [`dist/lander-test-environment/index.html`](dist/lander-test-environment/index.html) in your browser. On Windows, you can also double-click [`lander-test-environment.cmd`](lander-test-environment.cmd).

The HTML file contains the viewer, the full-detail lander and the explorer model. You can copy that file to another computer and run it offline. Node.js is only needed to [rebuild the viewer](#build-from-source).

<br>

<a id="lander-test-environment"></a>

## 🎛️ Lander Test Environment

Drag to orbit the camera, right-drag to pan and scroll to zoom. Choose a preset from the camera menu and press **F** to restore its framing.

For a smooth camera move, hold **Shift + ↑ / ↓** to dolly forward or back, **Shift + ← / →** to truck left or right, or **Shift + Ctrl + ↑ / ↓** to pedestal up or down. The camera eases into motion and coasts to a stop when you release the keys.

| To inspect | Try this |
|---|---|
| First contact | Press **Reset**, select **Foot 03**, set **Altitude** to 0.40 m and press **Play** at **0.25x**. The pad touches a boulder at about 0.28 m. |
| Level ground | In **Terrain**, turn off **Boulders** and set **Roughness** to 0 m. At rest, each leg compresses 95 mm. |
| Landing lights | Choose **Overhead** and press the moon button. Adjust the six landing lights and two hatch lights under **Lights**. |
| Cabin layout | Open **Systems → Cabin** and select **Remove aeroshell** to expose the cargo, crew and docking decks. |
| Cargo handling | Choose the **Cargo crane** camera. Under **Systems**, switch on **Deploy crane** and adjust **Cable payout** with the cargo ladder stowed. |
| Flight console | Choose **Console hinge** and switch to **Orbit**. Watch the linkages move as the seats recline and the gear retracts. |

<br>

<a id="screenshots-and-video-recording"></a>

## 📷 Screenshots and Video Recording

Open **Capture** in the right-hand panel. Each folder button lets you choose where to save that type of file. The field shows the selected folder name. Press **×** to return to browser downloads, which are also the default when the folder picker is unavailable.

| Include full UI | What the file contains | Resolution |
|---|---|---|
| Off | The 3D view alone | Set the screenshot and video dimensions independently. Both start at 1920 × 1080. |
| On | The entire viewer, including controls and telemetry | Both fields show the current application size and are read-only. |

Turning **Include full UI** off restores your previous custom dimensions.

- Press **Screenshot** beside the timeline to save a PNG of the current view.
- To film a touchdown, press **Record**, then **Play**. Press **Stop** after the lander settles. The viewer saves silent WebM video, with MP4 as a fallback where supported. Resizing the window during a full-UI recording stops and saves the clip.

<br>

<a id="models-and-animations"></a>

## 🧩 3D Models and Animations

Each binary glTF file embeds its textures and animation clips. Use the full-detail model whenever the camera can see through a window or an open hatch.

| Model | Triangles with gear stowed | Clips | Intended use |
|---|---:|---:|---|
| [LOD0](assets/models/planetary-lander.glb) | 365,956 | 50 | Close views and interiors |
| [LOD1](assets/models/planetary-lander-lod1.glb) | 79,966 | 35 | Exterior views with simplified suspension |
| [LOD2](assets/models/planetary-lander-lod2.glb) | 29,940 | 35 | Distant views with moving landing gear |

<p align="center">
  <img src="docs/images/game-landed-open.png" width="100%" alt="Crew hatch on the left and cargo hatch on the right, both open with their ladders deployed">
</p>

To reproduce these views in a glTF player, play `Pose_Landed_Open` once and hold the last frame. The crew ladder appears at 1 second and the cargo ladder at 2 seconds. Use `Pose_Landed` to close both hatches or `Pose_Stowed` to return to the flight configuration.

In a Y-up scene, place the model origin **2.25 m above level ground** for first contact with the legs extended. The lowest point of the heat shield then sits 1 m above the surface.

<br>

<a id="build-from-source"></a>

## 🛠️ Build From Source

Install [Node.js](https://nodejs.org/) 22.12 or newer with npm. Run these commands from the project directory.

```powershell
npm install --prefix .build --ignore-scripts three@0.187.0 esbuild@0.28.2
node tools/build/build.mjs
node tests/check_model_viewer.cjs
```

The [builder](tools/build/build.mjs) packages the viewer and both embedded models into `dist/lander-test-environment/index.html`. The [tests](tests/check_model_viewer.cjs) exercise the cameras, terrain contact, suspension, crew positions, lighting and moving mechanisms.

On Windows, `.\lander-test-environment.cmd --check` runs the build and tests without opening a browser.

<br>

<a id="project-layout"></a>

## 🗂️ Project Layout

Print the [lander specifications](docs/reference/planetary-lander-specifications.pdf) (18 sheets) and [cargo crane drawings](docs/reference/lander-cargo-bay-crane.pdf) (5 sheets) on A4 paper in portrait orientation. Use the labelled dimensions for measurements.

The drawings cite studies and file names from the original design revision. For the viewer checks, open the [current test environment](https://rohingosling.github.io/planetary-lander/) or go straight to the [cargo crane view](https://rohingosling.github.io/planetary-lander/#crane).

The [Pages workflow](.github/workflows/pages.yml) publishes the same distribution that the Windows launcher opens locally. The following layout covers the public repository.

```text
planetary-lander/
├─ .github/workflows/pages.yml      Publish the verified viewer to GitHub Pages
├─ assets/
│  ├─ images/                       Demo animation and gallery screenshots
│  ├─ models/                       Lander models at three levels of detail
│  └─ sources/planetfall/           Explorer model
│
├─ dist/lander-test-environment/
│  ├─ index.html                    Standalone viewer for offline use and Pages
│  └─ model-viewer.html             Compatibility link for older bookmarks
│
├─ docs/
│  ├─ images/                       README illustrations and launch button
│  └─ reference/                    Lander specifications and cargo crane drawings (PDF)
│
├─ src/lander-test-environment/
│  ├─ main.js                       Scene setup and frame loop
│  ├─ index.html                    Application template
│  ├─ style.css                     Interface styles
│  ├─ camera/                       Lens and camera movement
│  ├─ capture/                      Screenshots and video
│  ├─ controls/                     Settings and timeline
│  ├─ crew/                         Explorers and seating
│  ├─ environment/                  Terrain, fixtures and beams
│  ├─ mechanisms/                   Vehicle motion and interlocks
│  ├─ rendering/                    Three.js scene and viewport
│  └─ simulation/                   Descent and gear contact
│
├─ tests/check_model_viewer.cjs     Viewer tests
├─ tools/build/build.mjs            Build the standalone HTML
├─ lander-test-environment.cmd      Windows launcher
└─ README.md                        This guide
```

<br>

<a id="notes-and-limitations"></a>

## ⚠️ Notes and Limitations

The touchdown model is quasi-static. At each altitude the viewer balances the loads on the four legs and adjusts the capsule's attitude to the terrain. Moving the altitude slider to a given height produces the same pose as playing the descent to that height.

Playback speed changes how quickly you see the descent. The model omits impact forces, rebound, soil deformation and tip-over.
