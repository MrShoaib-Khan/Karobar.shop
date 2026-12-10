import { Schema, type HydratedDocument, type Types } from "mongoose";

import { defineModel, type Timestamps } from "./shared";

/** A mobile wallet (JazzCash / EasyPaisa) the customer can send money to by hand. */
export interface IWalletSettings {
  enabled: boolean;
  accountTitle?: string | null;
  /** E.164 mobile number. */
  accountNumber?: string | null;
  /** Offer the online checkout when the platform gateway is configured. */
  useGateway: boolean;
}

export interface IBankSettings {
  enabled: boolean;
  bankName?: string | null;
  accountTitle?: string | null;
  /** PK IBAN, stored without spaces, upper-case (PK36SCBL0000001123456702). */
  iban?: string | null;
  accountNumber?: string | null;
}

/** Which payment methods a seller offers customers, and where manual transfers go. One per seller. */
export interface IPaymentSettings extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  cod: { enabled: boolean };
  jazzcash: IWalletSettings;
  easypaisa: IWalletSettings;
  bankTransfer: IBankSettings;
  card: { enabled: boolean };
  /** Extra line shown on the pay page, e.g. "Send the screenshot on WhatsApp too". */
  instructions?: string | null;
}

export type PaymentSettingsDoc = HydratedDocument<IPaymentSettings>;

const wallet = {
  enabled: { type: Boolean, default: false },
  accountTitle: { type: String, trim: true, maxlength: 100, default: null },
  accountNumber: { type: String, trim: true, default: null },
  useGateway: { type: Boolean, default: false },
};

const paymentSettingsSchema = new Schema<IPaymentSettings>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    cod: { enabled: { type: Boolean, default: true } },
    jazzcash: wallet,
    easypaisa: wallet,
    bankTransfer: {
      enabled: { type: Boolean, default: false },
      bankName: { type: String, trim: true, maxlength: 100, default: null },
      accountTitle: { type: String, trim: true, maxlength: 100, default: null },
      iban: { type: String, trim: true, uppercase: true, default: null },
      accountNumber: { type: String, trim: true, maxlength: 40, default: null },
    },
    card: { enabled: { type: Boolean, default: false } },
    instructions: { type: String, trim: true, maxlength: 300, default: null },
  },
  { timestamps: true, versionKey: false, collection: "payment_settings" }
);

paymentSettingsSchema.index({ sellerId: 1 }, { unique: true });

const PaymentSettings = defineModel<IPaymentSettings>("PaymentSettings", paymentSettingsSchema);
export { PaymentSettings };
export default PaymentSettings;
