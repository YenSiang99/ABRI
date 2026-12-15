// Turns whatever a member picks into a small square JPEG before it is sent:
// a phone photo is several MB, and carries the GPS spot it was taken at.
// Redrawing it on a canvas fixes the size and leaves that data behind.
const PHOTO_PX = 512;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file couldn't be opened as a photo. Try a JPG or PNG."));
    };
    img.src = url;
  });
}

async function squarePhoto(file) {
  const { img, url } = await loadImage(file);
  try {
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const size = Math.min(side, PHOTO_PX);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    // JPEG has no transparency; without this a clear background turns black.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size, size);
    // Middle of a wide photo; nearer the top of a tall one, where faces are.
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 3;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob) throw new Error("That photo couldn't be prepared. Try another one.");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export { squarePhoto };
