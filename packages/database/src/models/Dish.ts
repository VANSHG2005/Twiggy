import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { VegType } from "@twiggy/shared";

export interface IDish extends Document {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  /**
   * Mixed type intentionally preserves missing/null/uncertain allergen values
   * so GuardrailService can enforce fail-closed behavior.
   */
  allergens: string[] | null | undefined;
  price: number;
  prep_minutes: number;
  rating: number;
}

const dishSchema = new Schema<IDish>(
  {
    id: { type: String, required: true, unique: true, index: true },
    restaurant_id: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    veg_type: {
      type: String,
      enum: ["veg", "egg", "nonveg"],
      required: true,
      index: true,
    },
    jain_friendly: { type: Boolean, required: true, default: false, index: true },
    spice_level: { type: Number, required: true, min: 0, max: 5, index: true },
    allergens: { type: Schema.Types.Mixed, default: null },
    price: { type: Number, required: true, min: 0, index: true },
    prep_minutes: { type: Number, required: true, min: 1 },
    rating: { type: Number, required: true, min: 0, max: 5 },
  },
  { timestamps: true, collection: "dishes" }
);

dishSchema.index({ restaurant_id: 1, veg_type: 1, price: 1 });
dishSchema.index({ restaurant_id: 1, jain_friendly: 1 });
dishSchema.index({ name: "text" });

export const DishModel: Model<IDish> =
  mongoose.models.Dish ?? mongoose.model<IDish>("Dish", dishSchema);
