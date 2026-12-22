import mongoose, { Schema, type Document, type Model } from "mongoose";
import { CITIES, type City } from "@twiggy/shared";

export interface IRestaurant extends Document {
  id: string;
  name: string;
  city: City;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

const restaurantSchema = new Schema<IRestaurant>(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    city: { type: String, enum: CITIES, required: true, index: true },
    cuisine: { type: String, required: true, index: true },
    description: { type: String, required: true, default: "" },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    rating: { type: Number, required: true, min: 0, max: 5, index: true },
    open_hours: { type: String, required: true },
    is_open: { type: Boolean, required: true, default: true, index: true },
    price_band: { type: Number, required: true, min: 1, max: 4 },
  },
  { timestamps: true, collection: "restaurants" }
);

restaurantSchema.index({ city: 1, is_open: 1, cuisine: 1 });
restaurantSchema.index({ name: "text", cuisine: "text" });

export const RestaurantModel: Model<IRestaurant> =
  mongoose.models.Restaurant ??
  mongoose.model<IRestaurant>("Restaurant", restaurantSchema);
