/**
 * Processes a seller's account-deletion request: anonymises the seller's and their customers'
 * personal data and disconnects channels, but keeps every financial record (orders' amounts,
 * ledger, invoices, charges, refunds, shipments' money fields) for accounting.
 */
import type { Types } from "mongoose";

import { badRequest, conflict, notFound } from "@/lib/api/errors";
import { connectDB } from "@/lib/db";
import { Channel } from "@/models/Channel";
import { Conversation } from "@/models/Conversation";
import { Customer } from "@/models/Customer";
import Invite from "@/models/Invite";
import { Message } from "@/models/Message";
import { Order } from "@/models/Order";
import { Otp } from "@/models/Otp";
import { Payment } from "@/models/Payment";
import { Shipment } from "@/models/Shipment";
import User from "@/models/User";

export const DELETED_CUSTOMER = "Deleted customer";

export async function processAccountDeletion(sellerId: Types.ObjectId, confirmBusinessName: string, now = new Date()) {
  await connectDB();
  const seller = await User.findOne({ _id: sellerId, role: "seller" }).lean();
  if (!seller) throw notFound("Seller not found");
  if (seller.deletedAt) throw conflict("This account was already deleted.", "ALREADY_DELETED");
  const expected = (seller.businessName || seller.fullName).trim().toLowerCase();
  if (confirmBusinessName.trim().toLowerCase() !== expected) {
    throw badRequest("The name doesn't match. Type the business name exactly.", { confirmBusinessName: ["Doesn't match the business name"] }, "CONFIRM_MISMATCH");
  }

  const tag = sellerId.toString().slice(-6);
  const oldPhone = seller.phoneNumber;
  await User.updateOne(
    { _id: sellerId },
    {
      $set: {
        fullName: "Deleted seller",
        businessName: `Deleted business #${tag}`,
        phoneNumber: `deleted:${sellerId.toString()}`,
        isActive: false,
        isVerified: false,
        phoneVerified: false,
        deletedAt: now,
        suspendedAt: null,
        suspendedReason: null,
        "businessProfile.logoFileId": null,
        "businessProfile.description": "",
        "businessProfile.address": "",
        "businessProfile.contactPhone": null,
      },
      $unset: { email: 1, password: 1 },
    }
  );

  const [customers, orders, shipments, conversations, messages, channels, payments] = await Promise.all([
    Customer.updateMany(
      { sellerId },
      { $set: { name: DELETED_CUSTOMER, phone: null, phoneHash: null, email: null, addresses: [], channelHandles: [], notes: "", tags: [], anonymizedAt: now } }
    ),
    Order.updateMany(
      { sellerId },
      {
        $set: {
          "customerSnapshot.name": DELETED_CUSTOMER,
          "customerSnapshot.phone": null,
          "customerSnapshot.email": null,
          "shippingAddress.line1": "Removed",
          "shippingAddress.name": null,
          "shippingAddress.phone": null,
          "shippingAddress.location": null,
          notes: [],
        },
        $unset: { "shippingAddress.line2": 1, "shippingAddress.landmark": 1, "shippingAddress.area": 1, customerNote: 1 },
      }
    ),
    Shipment.updateMany(
      { sellerId },
      {
        $set: { "destination.line1": "Removed", "destination.name": null, "destination.phone": null, "destination.location": null, "pickup.address": null },
        $unset: { "destination.line2": 1, "destination.landmark": 1, "destination.area": 1 },
      }
    ),
    Conversation.updateMany({ sellerId }, { $set: { customerHandle: "deleted", customerName: null, lastMessagePreview: null, addressHint: null, agentState: null } }),
    Message.deleteMany({ sellerId }),
    Channel.updateMany({ sellerId }, { $set: { status: "disconnected", accessTokenEncrypted: null, displayName: null } }),
    Payment.updateMany({ sellerId }, { $set: { "proof.senderName": null } }),
  ]);
  await Invite.updateMany({ acceptedUserId: sellerId }, { $set: { email: null, phone: null, fullName: null, tokenEncrypted: null } });
  if (oldPhone) await Otp.deleteMany({ phone: oldPhone });

  return {
    customers: customers.modifiedCount,
    orders: orders.modifiedCount,
    shipments: shipments.modifiedCount,
    conversations: conversations.modifiedCount,
    messagesDeleted: messages.deletedCount,
    channels: channels.modifiedCount,
    payments: payments.modifiedCount,
  };
}
