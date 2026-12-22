import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { VegType } from "@twiggy/shared";

export interface ICartItem {
  itemId: string;
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  allergensUncertain: boolean;
  prep_minutes: number;
  rating: number;
}

export interface ICart extends Document {
  userId: string;
  restaurantId: string | null;
  items: ICartItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  updatedAt: Date;
}

const cartItemSchema = new Schema<ICartItem>(
  {
    itemId: { type: String, required: true },
    dishId: { type: String, required: true },
    name: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1, max: 50 },
    unitPrice: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
    veg_type: { type: String, enum: ["veg", "egg", "nonveg"], required: true },
    jain_friendly: { type: Boolean, required: true },
    spice_level: { type: Number, required: true, min: 0, max: 5 },
    allergens: { type: [String], default: [] },
    allergensUncertain: { type: Boolean, default: false },
    prep_minutes: { type: Number, required: true, min: 1 },
    rating: { type: Number, required: true, min: 0, max: 5 },
  },
  { _id: false }
);

const cartSchema = new Schema<ICart>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    restaurantId: { type: String, default: null },
    items: { type: [cartItemSchema], default: [] },
    subtotal: { type: Number, required: true, default: 0, min: 0 },
    deliveryFee: { type: Number, required: true, default: 0, min: 0 },
    total: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: true, collection: "carts" }
);

export const CartModel: Model<ICart> =
  mongoose.models.Cart ?? mongoose.model<ICart>("Cart", cartSchema);
