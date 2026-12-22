import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { EtaBreakdown, OrderStatus } from "@twiggy/shared";
import type { ICartItem } from "./Cart.js";

export interface IOrderStatusHistoryItem {
  status: OrderStatus;
  timestamp: Date;
  note?: string;
}

export interface IOrder extends Document {
  orderId: string;
  userId: string;
  restaurantId: string;
  restaurantName: string;
  restaurantCity: string;
  items: ICartItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  deliveryAddress: string;
  eta: EtaBreakdown;
  status: OrderStatus;
  statusHistory: IOrderStatusHistoryItem[];
  confirmationId: string;
  cancellationReason?: string;
  lastTransitionAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const statusHistorySchema = new Schema<IOrderStatusHistoryItem>(
  {
    status: {
      type: String,
      enum: [
        "PLACED",
        "ACCEPTED",
        "PREPARING",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
        "CANCELLED",
      ],
      required: true,
    },
    timestamp: { type: Date, required: true, default: Date.now },
    note: { type: String },
  },
  { _id: false }
);

const etaSchema = new Schema<EtaBreakdown>(
  {
    prepMinutes: { type: Number, required: true },
    travelMinutes: { type: Number, required: true },
    distanceKm: { type: Number, required: true },
    totalEtaMinutes: { type: Number, required: true },
    deliverySpeedKmh: { type: Number, required: true },
  },
  { _id: false }
);

const orderItemSchema = new Schema<ICartItem>(
  {
    itemId: { type: String, required: true },
    dishId: { type: String, required: true },
    name: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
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

const orderSchema = new Schema<IOrder>(
  {
    orderId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    restaurantId: { type: String, required: true, index: true },
    restaurantName: { type: String, required: true },
    restaurantCity: { type: String, required: true },
    items: { type: [orderItemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryFee: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    deliveryAddress: { type: String, required: true },
    eta: { type: etaSchema, required: true },
    status: {
      type: String,
      enum: [
        "PLACED",
        "ACCEPTED",
        "PREPARING",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
        "CANCELLED",
      ],
      required: true,
      default: "PLACED",
      index: true,
    },
    statusHistory: { type: [statusHistorySchema], default: [] },
    confirmationId: { type: String, required: true, unique: true, index: true },
    cancellationReason: { type: String },
    lastTransitionAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true, collection: "orders" }
);

orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ status: 1, lastTransitionAt: 1 });

export const OrderModel: Model<IOrder> =
  mongoose.models.Order ?? mongoose.model<IOrder>("Order", orderSchema);
