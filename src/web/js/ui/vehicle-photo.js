import { photoUrls, vehicleName } from "../domain/vehicle.js";
import { createIcon, ICON_PATHS } from "./icons.js";

// Miniatura da primeira foto; sem foto (ou se ela falhar), mostra um ícone do tipo de veículo.
export function createVehiclePhoto(vehicle, className = "vehicle-photo") {
  const frame = document.createElement("div");
  frame.className = className;
  const placeholder = () => frame.replaceChildren(createIcon(vehicle.tipo === "Moto" ? ICON_PATHS.moto : ICON_PATHS.car));
  const [first] = photoUrls(vehicle);
  if (!first) {
    placeholder();
    return frame;
  }
  const image = document.createElement("img");
  image.src = first;
  image.alt = `Foto de ${vehicleName(vehicle)}`;
  image.loading = "lazy";
  image.decoding = "async";
  image.referrerPolicy = "no-referrer";
  image.addEventListener("error", placeholder, { once: true });
  frame.append(image);
  return frame;
}
