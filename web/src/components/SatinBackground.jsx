import './SatinBackground.css';

// The backdrop for every page except home (template B, "Brushed Satin").
// Three CSS layers and nothing else — no canvas, no WebGL, no animation
// frame — so inner pages cost the GPU nothing and the heavy ChromeArcs
// shader only ever runs on the one page that is built around it.
//
// Fixed behind everything and click-through, exactly as the arcs backdrop
// is, so the two are interchangeable from Layout's point of view.
export default function SatinBackground() {
  return <div className="satin" aria-hidden="true" />;
}
