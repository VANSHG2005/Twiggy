import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { GenieConversationMessage } from "@twiggy/shared";

export interface IGenieConversationState {
  lastListedDishes: Array<{
    index: number;
    dishId: string;
    name: string;
    restaurantId: string;
    restaurantName: string;
    price: number;
    spiceLevel: number;
  }>;
  lastAddedDishId?: string;
  lastAddedRestaurantId?: string;
  pendingConfirmationId?: string;
  pendingConfirmationTotal?: number;
  pendingConfirmationCartHash?: string;
  awaitingHighValueConfirm?: boolean;
  highValueConfirmPrompted?: boolean;
  lastBudgetInr?: number;
  lastMaxEtaMinutes?: number;
  lastQuery?: string;
  lastRestaurantId?: string;
  lastOrderId?: string;
  untrustedNoteTexts?: string[];
}

export interface IGenieConversation extends Document {
  conversationId: string;
  userId: string;
  title: string;
  messages: GenieConversationMessage[];
  state: IGenieConversationState;
  createdAt: Date;
  updatedAt: Date;
}

const genieConversationSchema = new Schema<IGenieConversation>(
  {
    conversationId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    title: { type: String, required: true, default: "New Genie Chat", maxlength: 140 },
    messages: { type: [Schema.Types.Mixed] as unknown as Schema.Types.Mixed[], default: [] },
    state: {
      type: Schema.Types.Mixed,
      default: () => ({ lastListedDishes: [] }),
    },
  },
  { timestamps: true, collection: "genie_conversations" }
);

genieConversationSchema.index({ userId: 1, updatedAt: -1 });

export const GenieConversationModel: Model<IGenieConversation> =
  mongoose.models.GenieConversation ??
  mongoose.model<IGenieConversation>(
    "GenieConversation",
    genieConversationSchema
  );
