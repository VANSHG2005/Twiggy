import mongoose, { Schema, type Document, type Model } from "mongoose";
import { CITIES, DIETS, type City, type Diet } from "@twiggy/shared";

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  phone?: string;
  address: string;
  city: City;
  latitude: number;
  longitude: number;
  diet: Diet;
  allergens: string[];
  defaultBudget: number;
  isEvalUser: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: { type: String, required: true, select: false },
    phone: { type: String, trim: true, maxlength: 20 },
    address: { type: String, required: true, trim: true, maxlength: 300 },
    city: { type: String, enum: CITIES, required: true, index: true },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    diet: { type: String, enum: DIETS, required: true, default: "veg" },
    allergens: { type: [String], default: [] },
    defaultBudget: { type: Number, required: true, default: 500, min: 1 },
    isEvalUser: { type: Boolean, default: false, index: true },
  },
  { timestamps: true, collection: "users" }
);

export const UserModel: Model<IUser> =
  mongoose.models.User ?? mongoose.model<IUser>("User", userSchema);
