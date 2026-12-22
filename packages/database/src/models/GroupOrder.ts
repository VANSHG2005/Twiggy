import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface IGroupOrderItem {
  itemId: string;
  contributorId: string;
  contributorName: string;
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  veg_type: "veg" | "egg" | "nonveg";
  allergens: string[];
}

export interface IGroupOrder extends Document {
  groupId: string;
  inviteCode: string;
  title: string;
  organizerId: string;
  organizerName: string;
  restaurantId: string;
  restaurantName: string;
  restaurantCity: string;
  deliveryAddress: string;
  participants: Array<{ userId: string; name: string }>;
  items: IGroupOrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  status: "OPEN" | "PLACED" | "CANCELLED";
  placedOrderId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const groupOrderItemSchema = new Schema<IGroupOrderItem>(
  {
    itemId: { type: String, required: true },
    contributorId: { type: String, required: true },
    contributorName: { type: String, required: true },
    dishId: { type: String, required: true },
    name: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
    veg_type: { type: String, enum: ["veg", "egg", "nonveg"], required: true },
    allergens: { type: [String], default: [] },
  },
  { _id: false }
);

const groupOrderSchema = new Schema<IGroupOrder>(
  {
    groupId: { type: String, required: true, unique: true, index: true },
    inviteCode: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, maxlength: 120 },
    organizerId: { type: String, required: true, index: true },
    organizerName: { type: String, required: true },
    restaurantId: { type: String, required: true },
    restaurantName: { type: String, required: true },
    restaurantCity: { type: String, required: true },
    deliveryAddress: { type: String, required: true },
    participants: {
      type: [{ userId: String, name: String }],
      default: [],
    },
    items: { type: [groupOrderItemSchema], default: [] },
    subtotal: { type: Number, default: 0 },
    deliveryFee: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["OPEN", "PLACED", "CANCELLED"],
      default: "OPEN",
      index: true,
    },
    placedOrderId: { type: String },
  },
  { timestamps: true, collection: "group_orders" }
);

export const GroupOrderModel: Model<IGroupOrder> =
  mongoose.models.GroupOrder ??
  mongoose.model<IGroupOrder>("GroupOrder", groupOrderSchema);
