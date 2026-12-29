/**
 * Gula animated status stickers
 * Browser ES module — place this file beside the "assets" folder.
 */

export const GULA_STICKERS = {
  success: new URL("./assets/mint-success.gif", import.meta.url).href,
  processing: new URL("./assets/processing.gif", import.meta.url).href,
  idle: new URL("./assets/gula.gif", import.meta.url).href,
};

/**
 * Show a Gula sticker inside an existing HTML element.
 *
 * @param {HTMLElement|string} target - Element or CSS selector.
 * @param {"success"|"processing"|"idle"} status
 * @param {{alt?: string, width?: number|string, className?: string}} options
 * @returns {HTMLImageElement}
 */
export function showGulaStatus(target, status = "processing", options = {}) {
  const container =
    typeof target === "string" ? document.querySelector(target) : target;

  if (!container) {
    throw new Error("Gula status target element was not found.");
  }

  const src = GULA_STICKERS[status];
  if (!src) {
    throw new Error(`Unknown Gula status: ${status}`);
  }

  const img = document.createElement("img");
  img.src = src;
  img.alt =
    options.alt ||
    ({
      success: "Mint Success",
      processing: "Processing",
      idle: "Gula",
    }[status]);

  img.loading = "eager";
  img.decoding = "async";
  img.style.display = "block";
  img.style.height = "auto";
  img.style.maxWidth = "100%";

  if (options.width) {
    img.style.width =
      typeof options.width === "number" ? `${options.width}px` : options.width;
  }

  if (options.className) {
    img.className = options.className;
  }

  container.replaceChildren(img);
  return img;
}

/**
 * Example:
 * import { showGulaStatus } from "./gula-stickers.js";
 * showGulaStatus("#status", "processing", { width: 240 });
 * showGulaStatus("#status", "success", { width: 240 });
 */
