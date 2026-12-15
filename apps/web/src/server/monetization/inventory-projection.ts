import {productKey} from "@/lib/inventory/stock-details";
import {stockContext} from "./stock-questions";
/**
 * Shared write-path helper — one builder for create / import / update.
 */

import {
  buildInventoryDiscoveryProjection,
  writeInventoryProjectionAttributes,
  type InventoryProjectionInput,
} from "@/lib/inventory";

export function buildInventoryAttributesForWrite(
  input: InventoryProjectionInput,
  existingAttributes?: unknown,
) {
  let projection = buildInventoryDiscoveryProjection(input);
  if(input.name?.trim() && (!projection.categoryId||projection.categoryId==="services"||projection.categoryId==="real-estate")){
    const resolved=stockContext(input.name);
    const root=input.taxonomyCategoryId||projection.categoryId||resolved.categoryId;
    if(root!=="unresolved"&&root===resolved.categoryId){
      projection=buildInventoryDiscoveryProjection({...input,taxonomyCategoryId:root,
        needType:input.needType??(root==="services"?"service":resolved.needType)});
      if(root==="real-estate"&&resolved.leaf&&resolved.detected.listingType){
        projection.primaryLeafId=resolved.leaf;
        projection.attributes.listingType=resolved.detected.listingType;
        if(resolved.detected.propertyType)projection.attributes.propertyType=resolved.detected.propertyType;
      }
    }
  }
  const attributes = writeInventoryProjectionAttributes(
    projection,
    existingAttributes,
  );
  attributes.stockSubject=productKey(input.name);
  return { projection, attributes };
}
