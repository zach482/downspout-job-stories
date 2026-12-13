type Scene = "roof" | "house" | "gutter" | "window" | "paver" | "lights" | "storefront";

export function sceneFor(service: string): Scene {
  const value = service.toLowerCase();
  if (value.includes("light")) return "lights";
  if (value.includes("gutter")) return "gutter";
  if (value.includes("window")) return "window";
  if (value.includes("paver") || value.includes("patio")) return "paver";
  if (value.includes("commercial")) return "storefront";
  if (value.includes("roof")) return "roof";
  return "house";
}

export function projectSvg(options: { service: string; town: string; role: "before" | "after" | "general" }): string {
  const scene = sceneFor(options.service);
  const clean = options.role !== "before";
  const sky = clean ? "#d7f4fb" : "#b7c6c4";
  const roof = scene === "roof" ? (clean ? "#3e4c59" : "#6d7c62") : clean ? "#31424e" : "#5c6a62";
  const siding = clean ? "#f7f4ee" : "#ddd4c4";
  const trim = "#003b4b";
  const accent = "#00b2e2";
  const ground = clean ? "#d5e4cf" : "#c3b89a";
  const stains = clean
    ? ""
    : scene === "roof"
      ? `<g fill="#5d6b3a" opacity="0.8">
          <ellipse cx="430" cy="230" rx="90" ry="22"/><ellipse cx="620" cy="250" rx="70" ry="18"/><ellipse cx="780" cy="220" rx="60" ry="16"/>
        </g>`
      : scene === "gutter"
        ? `<g><rect x="250" y="292" width="700" height="22" rx="4" fill="#6b4a28"/><ellipse cx="400" cy="300" rx="40" ry="10" fill="#3d2a16"/></g>`
        : scene === "window"
          ? `<g fill="#8a9490" opacity="0.65"><rect x="394" y="364" width="112" height="142"/><rect x="694" y="364" width="112" height="142"/></g>`
          : scene === "paver"
            ? `<g fill="#4e463c" opacity="0.45"><rect x="180" y="560" width="860" height="140"/></g>`
            : `<g fill="#6a7350" opacity="0.55"><ellipse cx="430" cy="430" rx="80" ry="24"/><ellipse cx="700" cy="460" rx="60" ry="18"/></g>`;
  const lights =
    scene === "lights"
      ? `<g>
          <path d="M250 250 C360 310, 520 200, 700 280 S980 240, 1080 300" fill="none" stroke="${accent}" stroke-width="4"/>
          ${[280, 380, 480, 580, 700, 820, 920, 1020]
            .map(
              (x, i) =>
                `<circle cx="${x}" cy="${250 + Math.sin(i) * 28}" r="7" fill="${i % 2 ? "#ffe08a" : "#ffffff"}"/>`,
            )
            .join("")}
        </g>`
      : "";
  const windows =
    scene === "window"
      ? `<g>
          <rect x="390" y="360" width="120" height="150" fill="${clean ? "#c9f1fb" : "#9bb0b4"}" stroke="${trim}" stroke-width="8"/>
          <rect x="690" y="360" width="120" height="150" fill="${clean ? "#c9f1fb" : "#9bb0b4"}" stroke="${trim}" stroke-width="8"/>
          <path d="M450 360 V510 M390 435 H510 M750 360 V510 M690 435 H810" stroke="${trim}" stroke-width="4"/>
        </g>`
      : `<g>
          <rect x="420" y="380" width="90" height="110" rx="2" fill="${clean ? "#bfeaf6" : "#a9b8b4"}" stroke="${trim}" stroke-width="6"/>
          <rect x="690" y="380" width="90" height="110" rx="2" fill="${clean ? "#bfeaf6" : "#a9b8b4"}" stroke="${trim}" stroke-width="6"/>
        </g>`;
  const pavers =
    scene === "paver"
      ? `<g>
          ${Array.from({ length: 8 }, (_, row) =>
            Array.from({ length: 12 }, (_, col) => {
              const x = 180 + col * 72 + (row % 2 ? 20 : 0);
              const y = 560 + row * 28;
              const fill = clean ? (col % 2 ? "#c9b59a" : "#b7a48c") : "#8d8474";
              return `<rect x="${x}" y="${y}" width="66" height="24" rx="2" fill="${fill}"/>`;
            }).join(""),
          ).join("")}
        </g>`
      : "";
  const gutter = scene === "gutter" ? `<rect x="250" y="300" width="700" height="14" rx="4" fill="${clean ? trim : "#6b5a3e"}"/>` : "";
  const shop =
    scene === "storefront"
      ? `<rect x="300" y="430" width="600" height="150" fill="${clean ? "#e7f7fb" : "#c5d0d2"}" stroke="${trim}" stroke-width="8"/>
         <path d="M300 505 H900" stroke="${trim}" stroke-width="6"/>`
      : `<rect x="560" y="470" width="80" height="130" fill="${trim}"/>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
  <rect width="1200" height="800" fill="${sky}"/>
  <circle cx="980" cy="120" r="54" fill="${clean ? "#fff6d8" : "#d5ddd8"}"/>
  <rect y="600" width="1200" height="200" fill="${ground}"/>
  <path d="M220 330 L600 150 L980 330 V600 H220 Z" fill="${siding}"/>
  <path d="M180 340 L600 110 L1020 340 L940 340 L600 180 L260 340 Z" fill="${roof}"/>
  ${stains}
  ${gutter}
  ${windows}
  ${shop}
  ${lights}
  ${pavers}
</svg>`;
}
