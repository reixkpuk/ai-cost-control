/** The model, built once in the browser by the same engine that writes data/. */
import { buildModel, type Model } from "../../src/engine/model";

let cached: Model | null = null;
export function getModel(): Model {
  if (!cached) cached = buildModel();
  return cached;
}
