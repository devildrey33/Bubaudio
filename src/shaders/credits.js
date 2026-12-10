/**
 * credits.js
 * Loads shader metadata and exposes per-shader attribution info for the UI.
 * Metadata files live in src/shaders/metadata/<category>/<id>.json
 */

import coreBarras         from "./metadata/core/barras.json";
import coreBarras3d       from "./metadata/core/barras3d.json";
import coreDigitalocean   from "./metadata/core/digitalocean.json";
import coreDualoscy       from "./metadata/core/dualoscy.json";
import coreDualwaveform   from "./metadata/core/dualwaveform.json";
import coreEspectrograma  from "./metadata/core/espectrograma.json";
import coreFullscreen     from "./metadata/core/fullscreen.json";
import coreLiquidorb      from "./metadata/core/liquidorb.json";
import coreLivingorb      from "./metadata/core/livingorb.json";
import coreLivingorb2     from "./metadata/core/livingorb2.json";
import coreLivingorb3     from "./metadata/core/livingorb3.json";
import coreNeuralsynapse  from "./metadata/core/neuralsynapse.json";
import corePlasma         from "./metadata/core/plasma.json";
import coreTunnel         from "./metadata/core/tunnel.json";
import thirdPartyBlackhole from "./metadata/third-party/blackhole.json";
import thirdPartySpaceTunnels from "./metadata/third-party/spaceTunnels.json";
import thirdPartyCombustibleVoronoi from "./metadata/third-party/combustibleVoronoi.json";
import thirdPartyRhodiumLiquidCarbon from "./metadata/third-party/rhodiumLiquidCarbon.json";
import thirdPartyProteanClouds from "./metadata/third-party/proteanClouds.json";
import thirdPartyW10 from "./metadata/third-party/w10.json";
import thirdPartyBlue002 from "./metadata/third-party/blue002.json";
import thirdPartyGlassyField from "./metadata/third-party/glassyField.json";

export const shaderMetadata = {
  barras        : coreBarras,
  barras3d      : coreBarras3d,
  digitalocean  : coreDigitalocean,
  dualoscy      : coreDualoscy,
  dualwaveform  : coreDualwaveform,
  espectrograma : coreEspectrograma,
  fullscreen    : coreFullscreen,
  liquidorb     : coreLiquidorb,
  livingorb     : coreLivingorb,
  livingorb2    : coreLivingorb2,
  livingorb3    : coreLivingorb3,
  neuralsynapse : coreNeuralsynapse,
  plasma        : corePlasma,
  tunnel        : coreTunnel,
  blackhole     : thirdPartyBlackhole,
  spaceTunnels  : thirdPartySpaceTunnels,
  combustibleVoronoi : thirdPartyCombustibleVoronoi,
  rhodiumLiquidCarbon : thirdPartyRhodiumLiquidCarbon,
  proteanClouds : thirdPartyProteanClouds,
  w10           : thirdPartyW10,
  blue002       : thirdPartyBlue002,
  glassyField   : thirdPartyGlassyField,
};

export function getCredits(id) {
  return shaderMetadata[id] ?? null;
}
