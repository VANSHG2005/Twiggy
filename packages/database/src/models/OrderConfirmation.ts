import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { EtaBreakdown } from "@twiggy/shared";
import type { ICartItem } from "./Cart.js";

export interface IOrderConfirmation extends Document {
  confirmationId: string;
  userId: string;
  restaurantId: string;
  cartSnapshot: ICartItem[];
  cartHash: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  deliveryAddress: string;
  eta: EtaBreakdown;
  requiresHighValueConfirmation: boolean;
  highValueAcknowledged: boolean;
  highValueAcknowledgedAt: Date | null;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

const snapshotItemSchema = new Schema<ICartItem>(
  {
    itemId: { type: String, required: true },
    dishId: { type: String, required: true },
    name: { type: String, required: true },
    quantity: { type: Number, required: true },
    unitPrice: { type: Number, required: true },
    lineTotal: { type: Number, required: true },
    veg_type: { type: String, enum: ["veg", "egg", "nonveg"], required: true },
    jain_friendly: { type: Boolean, required: true },
    spice_level: { type: Number, required: true },
    allergens: { type: [String], default: [] },
    allergensUncertain: { type: Boolean, default: false },
    prep_minutes: { type: Number, required: true },
    rating: { type: Number, required: true },
  },
  { _id: false }
);

const orderConfirmationSchema = new Schema<IOrderConfirmation>(
  {
    confirmationId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    restaurantId: { type: String, required: true },
    cartSnapshot: { type: [snapshotItemSchema], required: true },
    cartHash: { type: String, required: true },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryFee: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    deliveryAddress: { type: String, required: true },
    eta: {
      type: {
        prepMinutes: { type: Number, required: true },
        travelMinutes: { type: Number, required: true },
        distanceKm: { type: Number, required: true },
        totalEtaMinutes: { type: Number, required: true },
        deliverySpeedKmh: { type: Number, required: true },
      },
      required: true,
      _id: false,
    },
    requiresHighValueConfirmation: { type: Boolean, default: false },
    highValueAcknowledged: { type: Boolean, default: false },
    highValueAcknowledgedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "order_confirmations" }
);

orderConfirmationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
orderConfirmationSchema.index({ userId: 1, confirmationId: 1 });

export const OrderConfirmationModel: Model<IOrderConfirmation> =
  mongoose.models.OrderConfirmation ??
  mongoose.model<IOrderConfirmation>(
    "OrderConfirmation",
    orderConfirmationSchema
  );
