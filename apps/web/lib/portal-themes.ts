/** Built-in captive-portal palettes; uploaded logos are served on the portal origin. */
export const PORTAL_THEMES = [
  {
    id: "new_year",
    name: "New Year",
    description: "A centered midnight celebration with gold framing.",
    background: "#101934",
    button: "#F5D275",
    secondary: "#27385E",
    secondaryInk: "#FFF9E9",
    logoPosition: "center",
    textAlignment: "center",
    buttonShape: "pill",
    buttonLayout: "stack",
  },
  {
    id: "coast",
    name: "Coastline",
    description: "An airy, asymmetric coastal welcome.",
    background: "#C9E7E3",
    button: "#ED785E",
    secondary: "#D3EBE4",
    secondaryInk: "#153F49",
    logoPosition: "left",
    textAlignment: "left",
    buttonShape: "pill",
    buttonLayout: "row",
  },
  {
    id: "night_market",
    name: "Night Market",
    description: "A bold after-dark poster with neon edges.",
    background: "#1D1222",
    button: "#D5EF66",
    secondary: "#3C2C42",
    secondaryInk: "#FFF5E7",
    logoPosition: "left",
    textAlignment: "left",
    buttonShape: "square",
    buttonLayout: "stack",
  },
  {
    id: "hearth",
    name: "Hearth",
    description: "A warm editorial page with quiet typography.",
    background: "#0D1B2A",
    button: "#F59E2A",
    secondary: "#EEDAC2",
    secondaryInk: "#142939",
    logoPosition: "left",
    textAlignment: "left",
    buttonShape: "soft",
    buttonLayout: "row",
  },
] as const;

export type PortalThemeId = (typeof PORTAL_THEMES)[number]["id"];

export function isPortalThemeId(value: unknown): value is PortalThemeId {
  return typeof value === "string" && PORTAL_THEMES.some((theme) => theme.id === value);
}

export function portalTheme(id: PortalThemeId) {
  return PORTAL_THEMES.find((theme) => theme.id === id) ?? PORTAL_THEMES[3];
}
