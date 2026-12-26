function luminance(hex: string) {
  const channels = hex.slice(1).match(/.{2}/g);
  if (channels === null || channels.length !== 3) return 0;
  const linear = channels.map((channel) => {
    const value = Number.parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (linear[0] ?? 0) + 0.7152 * (linear[1] ?? 0) + 0.0722 * (linear[2] ?? 0);
}

export function readableTextColour(background: string) {
  const value = luminance(background);
  const lightContrast = 1.05 / (value + 0.05);
  const darkContrast = (value + 0.05) / 0.05;
  return darkContrast >= lightContrast ? "#0D1B2A" : "#FFFFFF";
}

/** Black and white maximize label contrast for an owner-selected button fill. */
export function highContrastTextColour(background: string) {
  const value = luminance(background);
  return (value + 0.05) / 0.05 >= 1.05 / (value + 0.05) ? "#000000" : "#FFFFFF";
}
