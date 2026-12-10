/**
 * Shipping service (Phase 3A). Entry points other modules may call:
 *  - quoteRates({ sellerId, originCity?, destinationCity, weightGrams, dimensionsCm?, codAmount, fragile? })
 *    → internal quotes (cost + markup); use toSellerQuotes() before sending to a seller.
 *  - bookShipment(sellerId, { orderId, courier?, weightGrams?, pieces?, codAmount?, fragile? }, actor)
 *  - cancelShipment / editShipment / requestPickup / requestReattempt / acceptReturn
 *  - applyTrackingEvents(shipmentId, events, source) / handleCourierEvents(courier, events) / syncShipments()
 *  - searchCities / resolveCity
 */
export * from "./cities";
export * from "./rates";
export * from "./rate-cards";
export * from "./settings";
export * from "./dto";
export * from "./booking";
export * from "./tracking";
export * from "./queries";
export { SHIPPING_ERROR_CODES, RTO_WARNING_MESSAGE, SHIPMENT_LOCKED_MESSAGE } from "./common";
export { codDueDate } from "./ledger";
