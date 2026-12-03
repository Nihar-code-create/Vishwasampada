// The "bend the light" mechanism behind liquid glass: an SVG <filter>
// that displaces whatever's behind an element using a turbulence noise
// map (so the backdrop ripples like it's seen through warped glass, not
// just blurred), then fans that same displacement out into a full
// VIBGYOR spread — violet bends the most, red the least, exactly like a
// real prism — all riding the same noise field, so the spectrum curves
// along with the glass's own ripples instead of smearing in a straight
// line. Applied via `backdrop-filter: url(#liquid-glass-distortion)` in
// CSS (see .header__backdrop / .nav--open in Layout.css) rather than a
// JS/canvas effect, so it costs nothing beyond what backdrop-filter
// already costs.
//
// Mounted once, globally, by Layout — multiple elements can reference the
// same filter id. Visually hidden (0x0, absolutely positioned) since only
// its `<defs>` matter.

// Violet bends most, red least — the one deliberate "unphysical" tweak is
// that each band's displacement scale is relative to the base glass bend
// (22) rather than starting from zero, so the spectrum reads as a fringe
// *around* the normal warp rather than a separate rainbow layered on top.
const SPECTRUM = [
  { name: 'violet', color: '#8b00ff', scale: 46 },
  { name: 'indigo', color: '#4b0082', scale: 40 },
  { name: 'blue', color: '#0040ff', scale: 34 },
  { name: 'green', color: '#00ff40', scale: 28 },
  { name: 'yellow', color: '#ffee00', scale: 22 },
  { name: 'orange', color: '#ff8800', scale: 16 },
  { name: 'red', color: '#ff1a1a', scale: 10 },
];

export default function LiquidGlassFilters() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <filter
          id="liquid-glass-distortion"
          x="-20%"
          y="-20%"
          width="140%"
          height="140%"
          colorInterpolationFilters="sRGB"
        >
          {/* Shared noise field — computed once, reused by the base bend
              and every spectral band below, since feTurbulence/
              feDisplacementMap are the expensive primitives here. */}
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.009 0.012"
            numOctaves="2"
            seed="7"
            stitchTiles="stitch"
            result="noise"
          />
          <feGaussianBlur in="noise" stdDeviation="3" result="softNoise" />

          {/* The normal liquid-glass warp of the actual background. */}
          <feDisplacementMap
            in="SourceGraphic"
            in2="softNoise"
            scale="22"
            xChannelSelector="R"
            yChannelSelector="G"
            result="bent"
          />

          {/* Mask the spectrum to brighter areas only — a flat dark region
              has nothing to disperse, same as real chromatic dispersion
              only showing up where there's contrast/light to split. */}
          <feColorMatrix
            in="bent"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.33 0.33 0.33 0 0"
            result="luma"
          />
          <feComponentTransfer in="luma" result="edgeSeed">
            <feFuncA type="gamma" amplitude="1" exponent="0.6" offset="0" />
          </feComponentTransfer>

          {/* One tint + displacement pass per spectral band — each band
              rides the SAME noise field at a different scale, so the
              7 copies fan out along its curves instead of a straight
              line, then screen-blend back together like light recombining. */}
          {SPECTRUM.map((band) => (
            <SpectralBand key={band.name} {...band} />
          ))}

          <feBlend in="violetOut" in2="indigoOut" mode="screen" result="spectrum1" />
          <feBlend in="spectrum1" in2="blueOut" mode="screen" result="spectrum2" />
          <feBlend in="spectrum2" in2="greenOut" mode="screen" result="spectrum3" />
          <feBlend in="spectrum3" in2="yellowOut" mode="screen" result="spectrum4" />
          <feBlend in="spectrum4" in2="orangeOut" mode="screen" result="spectrum5" />
          <feBlend in="spectrum5" in2="redOut" mode="screen" result="spectrum" />

          {/* Fade the rainbow down to a glass-edge fringe rather than a
              full rainbow wash, then lay it over the normally-bent glass. */}
          <feComponentTransfer in="spectrum" result="spectrumFaded">
            <feFuncA type="linear" slope="0.55" intercept="0" />
          </feComponentTransfer>
          <feBlend in="spectrumFaded" in2="bent" mode="screen" />
        </filter>
      </defs>
    </svg>
  );
}

function SpectralBand({ name, color, scale }) {
  const tint = `${name}Tint`;
  return (
    <>
      <feFlood floodColor={color} result={`${name}Color`} />
      <feComposite in={`${name}Color`} in2="edgeSeed" operator="in" result={tint} />
      <feDisplacementMap
        in={tint}
        in2="softNoise"
        scale={scale}
        xChannelSelector="R"
        yChannelSelector="G"
        result={`${name}Out`}
      />
    </>
  );
}
