/**
 * A gray copy of a picture. It is made by painting, not with the canvas' `filter`: Safari has no such filter and leaves
 * the colors as they are, without an error.
 */
export function grayCopy(picture: HTMLImageElement | HTMLCanvasElement, width: number, height: number): HTMLCanvasElement | null {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.drawImage(picture, 0, 0, width, height);
  // Black has no saturation: every pixel takes that and keeps its own brightness.
  g.globalCompositeOperation = "saturation";
  g.fillStyle = "#000";
  g.fillRect(0, 0, width, height);
  // That filled the empty parts too: only what the picture covers stays.
  g.globalCompositeOperation = "destination-in";
  g.drawImage(picture, 0, 0, width, height);
  return canvas;
}
