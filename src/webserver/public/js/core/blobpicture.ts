/** A picture that was loaded, ready to be drawn. Not by an object URL: that is asked of the browser's main process, and the whole
 *  game stands still until it answers, which took a quarter of a second in a busy fight. */
export async function pictureFrom(blob: Blob): Promise<HTMLImageElement> {
  const src = await new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(new Error("the picture could not be read"));
    reader.readAsDataURL(blob);
  });
  const image = new Image();
  image.src = src;
  // (unpacked now, beside the game, not when it is first drawn)
  await image.decode();
  return image;
}
