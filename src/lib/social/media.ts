export async function fileToImageData(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image.");
  const data = await blobToImage(file);
  let quality = 0.84;
  let edge = 1400;
  let url = draw(data, edge, quality);
  while (url.length > 1_200_000 && (quality > 0.55 || edge > 800)) {
    quality = Math.max(0.55, quality - 0.1);
    edge = Math.max(800, Math.round(edge * 0.85));
    url = draw(data, edge, quality);
  }
  if (url.length > 1_500_000) throw new Error("That image is still too heavy.");
  return url;
}

export async function fileToVideoData(file: File): Promise<string> {
  if (!file.type.startsWith("video/")) throw new Error("Choose a video.");
  if (file.size > 1_500_000) {
    throw new Error("Keep the video under 1.5 MB, or paste a direct https link.");
  }
  return readAsDataUrl(file);
}

function draw(img: HTMLImageElement, maxEdge: number, quality: number) {
  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read that image.");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}

function blobToImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that image."));
    };
    img.src = url;
  });
}

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}
