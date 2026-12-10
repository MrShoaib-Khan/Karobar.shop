/** Client-side types for shipping (type-only imports: nothing server-side is bundled). */
export type { ShipmentDTO, TrackingEventDTO } from "@/services/shipping/dto";
export type { SellerQuoteDTO, SellerQuoteResultDTO } from "@/services/shipping/rates";
export type { BookingContextDTO } from "@/services/shipping/booking";
export type { ShippingListDTO, ToBookRowDTO, ShippingTabCounts, LabelDTO } from "@/services/shipping/queries";
export type { ShippingSettingsDTO, PickupAddressDTO } from "@/services/shipping/settings";
export type { ShippingTab } from "@/validators/shipping";

export interface CityOption {
  name: string;
  slug: string;
  province: string;
  isRemote: boolean;
}
