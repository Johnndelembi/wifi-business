/** Bundled captive-portal artwork: no external assets are needed before guest authorization. */
export const PORTAL_THEMES = [
  {
    id: "new_year",
    name: "New Year",
    description: "A midnight celebration with warm gold details.",
    background: "#101934",
    button: "#F5D275",
  },
  {
    id: "coast",
    name: "Coastline",
    description: "Easy sea colours and a sunlit welcome.",
    background: "#C9E7E3",
    button: "#ED785E",
  },
  {
    id: "night_market",
    name: "Night Market",
    description: "Electric colour for a lively evening spot.",
    background: "#1D1222",
    button: "#D5EF66",
  },
  {
    id: "hearth",
    name: "Hearth",
    description: "HashiNet's warm, familiar original.",
    background: "#0D1B2A",
    button: "#F59E2A",
  },
] as const;

export type PortalThemeId = (typeof PORTAL_THEMES)[number]["id"];

export function isPortalThemeId(value: unknown): value is PortalThemeId {
  return typeof value === "string" && PORTAL_THEMES.some((theme) => theme.id === value);
}

export function portalTheme(id: PortalThemeId) {
  return PORTAL_THEMES.find((theme) => theme.id === id) ?? PORTAL_THEMES[3];
}
