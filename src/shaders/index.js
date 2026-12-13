import fullscreen from "./core/fullscreen.vert?raw";

import plasma from "./core/plasma.frag?raw";
import tunnel from "./core/tunnel.frag?raw";
import barras from "./core/barras.frag?raw";
import dualoscy from "./core/dualoscy.frag?raw";
import liquidorb from "./core/liquidorb.frag?raw";
import barras3d from "./core/barras3d.frag?raw";
import livingorb2 from "./core/livingorb2.frag?raw";
import livingorb3 from "./core/livingorb3.frag?raw";
import dualwaveform from "./core/dualwaveform.frag?raw";
import digitalocean from "./core/digitalocean.frag?raw";
import espectrograma from "./core/espectrograma.frag?raw";
import neuralsynapse from "./core/neuralsynapse.frag?raw";
import blackhole from "./third-party/blackhole.frag?raw";
import spaceTunnels from "./third-party/spaceTunnels.frag?raw";
import combustibleVoronoi from "./third-party/combustibleVoronoi.frag?raw";
import rhodiumLiquidCarbon from "./third-party/rhodiumLiquidCarbon.frag?raw";
import proteanClouds from "./third-party/proteanClouds.frag?raw";
import w10 from "./third-party/w10.frag?raw";
import blue002 from "./third-party/blue002.frag?raw";
import glassyField from "./third-party/glassyField.frag?raw";
//import livingorb from "./core/livingorb.frag?raw";
//import espectrograma from "./core/espectrograma.frag?raw";

import { shaderMetadata } from "./credits.js";

function shader(id, name, fragment) {
    return {
        id,
        name,
        fragment,
        category: "core",
        metadata: shaderMetadata[id] ?? null
    };
}

function thirdPartyShader(id, name, fragment) {
    return {
        id,
        name,
        fragment,
        category: "third-party",
        metadata: shaderMetadata[id] ?? null
    };
}

const shaders = [
    shader("plasma", "Plasma", plasma),
    shader("tunnel", "Tunnel", tunnel),
    shader("barras3d", "Barras3d", barras3d),
//    shader("barras", "Barras", barras),
    //    { name : "Living Orb",   fragment : livingorb    },
    shader("livingorb2", "Living Orb 2", livingorb2),
//    shader("livingorb3", "Living Orb 3", livingorb3),
//    shader("espectrograma", "Espectrograma", espectrograma),
//    shader("dualoscy", "Dual Oscy", dualoscy),
//    shader("liquidorb", "Liquid Orb", liquidorb),
    shader("dualwaveform", "Dual Wave", dualwaveform),
//    shader("digitalocean", "DigitalOcean", digitalocean),
//    shader("neuralsynapse", "neuralsynapse", neuralsynapse),
    thirdPartyShader("blackhole", "Black Hole", blackhole),
//    thirdPartyShader("spaceTunnels", "Space Tunnels", spaceTunnels),
    thirdPartyShader("combustibleVoronoi", "Combustible Voronoi", combustibleVoronoi),
//    thirdPartyShader("rhodiumLiquidCarbon", "Rhodium Liquid Carbon", rhodiumLiquidCarbon),
    thirdPartyShader("proteanClouds", "Protean Clouds", proteanClouds),
//    thirdPartyShader("w10", "Windows 10 Wallpaper", w10),
//    thirdPartyShader("blue002", "002-Blue", blue002),
//    thirdPartyShader("glassyField", "Abstract Glassy Field", glassyField),
];

export default {
    fullscreen,
    shaders
};
