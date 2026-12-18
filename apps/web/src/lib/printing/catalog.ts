import data from "./catalog.json";
import type { PrintGroup } from "./types";

// Only the labels are editable. Product IDs are stable keys for company preferences.
export const groups: PrintGroup[] = data;
export const products = groups.flatMap((group) => group.products);
