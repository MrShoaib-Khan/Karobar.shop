/**
 * EasyPaisa online checkout. Telenor Microfinance Bank shares the EasyPaisa merchant API
 * (hosted checkout, hash key encryption) only with onboarded merchants — there are no public
 * docs to build a real client from, so this adapter answers NOT_CONFIGURED. Customers can still
 * pay by sending money to the seller's EasyPaisa number and uploading a screenshot, and the mock
 * gateway stands in during development (see `gatewayFor`).
 */
import { notConfigured, type PaymentGateway } from "./types";

export const easypaisaGateway: PaymentGateway = {
  name: "easypaisa",
  async createCheckout() {
    throw notConfigured("EasyPaisa online payment");
  },
  async verifyCallback() {
    throw notConfigured("EasyPaisa online payment");
  },
};
