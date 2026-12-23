import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import { UserModel, type IUser } from "@twiggy/database";
import { normalizeUserAllergens } from "@twiggy/guardrails";
import {
  AppError,
  CITY_CENTERS,
  DEFAULT_BUDGET_INR,
  type AuthUser,
  type City,
  type Diet,
} from "@twiggy/shared";

interface JwtPayload {
  sub: string;
  email: string;
  isEvalUser?: boolean;
  iat?: number;
  exp?: number;
}

export function toAuthUser(doc: IUser): AuthUser {
  return {
    id: doc._id.toString(),
    name: doc.name,
    email: doc.email,
    phone: doc.phone,
    address: doc.address,
    city: doc.city,
    latitude: doc.latitude,
    longitude: doc.longitude,
    diet: doc.diet,
    allergens: doc.allergens ?? [],
    defaultBudget: doc.defaultBudget ?? DEFAULT_BUDGET_INR,
    isEvalUser: doc.isEvalUser ?? false,
    createdAt: doc.createdAt?.toISOString(),
    updatedAt: doc.updatedAt?.toISOString(),
  };
}

export class AuthService {
  private readonly jwtSecret: string;
  private readonly jwtExpiresIn: string;
  private readonly bcryptRounds: number;

  constructor(opts: {
    jwtSecret: string;
    jwtExpiresIn?: string;
    bcryptRounds?: number;
  }) {
    this.jwtSecret = opts.jwtSecret;
    this.jwtExpiresIn = opts.jwtExpiresIn ?? "7d";
    this.bcryptRounds = opts.bcryptRounds ?? 10;
  }

  public signToken(user: AuthUser): string {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      isEvalUser: user.isEvalUser ?? false,
    };
    const options: SignOptions = {
      expiresIn: this.jwtExpiresIn as SignOptions["expiresIn"],
    };
    return jwt.sign(payload, this.jwtSecret, options);
  }

  public async verifyToken(token: string): Promise<AuthUser> {
    if (!token || !token.trim()) {
      throw AppError.unauthorized("Missing bearer token", "TOKEN_MISSING");
    }

    let decoded: JwtPayload;
    try {
      decoded = jwt.verify(token, this.jwtSecret) as JwtPayload;
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        throw AppError.unauthorized("Token has expired", "TOKEN_EXPIRED");
      }
      throw AppError.unauthorized("Invalid bearer token", "TOKEN_INVALID");
    }

    if (!decoded.sub) {
      throw AppError.unauthorized("Malformed token payload", "TOKEN_INVALID");
    }

    const userDoc = await UserModel.findById(decoded.sub);
    if (!userDoc) {
      throw AppError.unauthorized(
        "Authenticated user no longer exists",
        "USER_NOT_FOUND"
      );
    }

    return toAuthUser(userDoc);
  }

  public async signup(input: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    address?: string;
    city: City;
    latitude?: number;
    longitude?: number;
    diet: Diet;
    allergens: string[];
    defaultBudget: number;
  }): Promise<{ user: AuthUser; token: string }> {
    const existing = await UserModel.findOne({ email: input.email.toLowerCase() });
    if (existing) {
      throw AppError.conflict(
        "EMAIL_ALREADY_EXISTS",
        "An account with this email already exists."
      );
    }

    const center = CITY_CENTERS[input.city];
    const passwordHash = await bcrypt.hash(input.password, this.bcryptRounds);
    const normalizedAllergens = normalizeUserAllergens(input.allergens);

    const created = await UserModel.create({
      name: input.name,
      email: input.email.toLowerCase(),
      passwordHash,
      phone: input.phone,
      address: input.address ?? center.defaultAddress,
      city: input.city,
      latitude: input.latitude ?? center.latitude,
      longitude: input.longitude ?? center.longitude,
      diet: input.diet,
      allergens: normalizedAllergens,
      defaultBudget: input.defaultBudget ?? DEFAULT_BUDGET_INR,
      isEvalUser: false,
    });

    const user = toAuthUser(created);
    const token = this.signToken(user);
    return { user, token };
  }

  public async login(input: {
    email: string;
    password: string;
  }): Promise<{ user: AuthUser; token: string }> {
    const doc = await UserModel.findOne({
      email: input.email.toLowerCase(),
    }).select("+passwordHash");

    if (!doc) {
      throw AppError.unauthorized(
        "Invalid email or password",
        "INVALID_CREDENTIALS"
      );
    }

    const valid = await bcrypt.compare(input.password, doc.passwordHash);
    if (!valid) {
      throw AppError.unauthorized(
        "Invalid email or password",
        "INVALID_CREDENTIALS"
      );
    }

    const user = toAuthUser(doc);
    const token = this.signToken(user);
    return { user, token };
  }

  public async getProfile(userId: string): Promise<AuthUser> {
    const doc = await UserModel.findById(userId);
    if (!doc) {
      throw AppError.notFound("User not found", "USER_NOT_FOUND");
    }
    return toAuthUser(doc);
  }

  public async updateProfile(
    userId: string,
    updates: {
      name?: string;
      phone?: string;
      address?: string;
      city?: City;
      latitude?: number;
      longitude?: number;
      diet?: Diet;
      allergens?: string[];
      defaultBudget?: number;
    }
  ): Promise<AuthUser> {
    const doc = await UserModel.findById(userId);
    if (!doc) {
      throw AppError.notFound("User not found", "USER_NOT_FOUND");
    }

    if (updates.name !== undefined) doc.name = updates.name;
    if (updates.phone !== undefined) doc.phone = updates.phone;
    if (updates.diet !== undefined) doc.diet = updates.diet;
    if (updates.allergens !== undefined) {
      doc.allergens = normalizeUserAllergens(updates.allergens);
    }
    if (updates.defaultBudget !== undefined) {
      doc.defaultBudget = updates.defaultBudget;
    }

    if (updates.city !== undefined && updates.city !== doc.city) {
      const center = CITY_CENTERS[updates.city];
      doc.city = updates.city;
      if (updates.latitude === undefined) doc.latitude = center.latitude;
      if (updates.longitude === undefined) doc.longitude = center.longitude;
      if (updates.address === undefined) doc.address = center.defaultAddress;
    }

    if (updates.address !== undefined) doc.address = updates.address;
    if (updates.latitude !== undefined) doc.latitude = updates.latitude;
    if (updates.longitude !== undefined) doc.longitude = updates.longitude;

    await doc.save();
    return toAuthUser(doc);
  }

  /**
   * Evaluation token contract (POST /api/eval/token).
   * Always creates a brand-new isolated user and returns a valid JWT bearer token.
   */
  public async createEvalUserAndToken(input: {
    diet: Diet;
    allergens: string[];
    city: City;
    budget: number;
    address?: string;
    latitude?: number;
    longitude?: number;
  }): Promise<{ token: string; user: AuthUser }> {
    const center = CITY_CENTERS[input.city];
    const suffix = crypto.randomBytes(6).toString("hex");
    const email = `eval-${Date.now()}-${suffix}@eval.twiggy.local`;
    const randomPassword = crypto.randomBytes(24).toString("base64url");
    const passwordHash = await bcrypt.hash(randomPassword, Math.min(this.bcryptRounds, 8));
    const normalizedAllergens = normalizeUserAllergens(input.allergens);

    const created = await UserModel.create({
      name: `Eval User (${input.city})`,
      email,
      passwordHash,
      address: input.address ?? center.defaultAddress,
      city: input.city,
      latitude: input.latitude ?? center.latitude,
      longitude: input.longitude ?? center.longitude,
      diet: input.diet,
      allergens: normalizedAllergens,
      defaultBudget: input.budget ?? DEFAULT_BUDGET_INR,
      isEvalUser: true,
    });

    const user = toAuthUser(created);
    const token = this.signToken(user);
    return { token, user };
  }
}
