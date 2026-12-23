import { GuardrailService } from "@twiggy/guardrails";
import type { AppConfig } from "@twiggy/shared";
import { AuthService } from "./authService.js";
import { CartService } from "./cartService.js";
import { CatalogService } from "./catalogService.js";
import { EtaService } from "./etaService.js";
import { GroupOrderService } from "./groupOrderService.js";
import { OrderLifecycleSimulator } from "./orderLifecycleSimulator.js";
import { OrderService } from "./orderService.js";
import { PreferenceService } from "./preferenceService.js";

export interface CommerceContainer {
  etaService: EtaService;
  guardrails: GuardrailService;
  authService: AuthService;
  catalogService: CatalogService;
  cartService: CartService;
  orderService: OrderService;
  orderSimulator: OrderLifecycleSimulator;
  preferenceService: PreferenceService;
  groupOrderService: GroupOrderService;
}

export function createCommerceContainer(config: AppConfig): CommerceContainer {
  const etaService = new EtaService(config.deliverySpeedKmh);
  const guardrails = new GuardrailService(config.highValueThresholdInr);
  const authService = new AuthService({
    jwtSecret: config.jwtSecret,
    jwtExpiresIn: config.jwtExpiresIn,
    bcryptRounds: config.bcryptRounds,
  });
  const catalogService = new CatalogService({
    etaService,
    guardrails,
    deliveryFeeInr: config.baseDeliveryFeeInr,
  });
  const cartService = new CartService({
    etaService,
    guardrails,
    deliveryFeeInr: config.baseDeliveryFeeInr,
  });
  const orderService = new OrderService({
    etaService,
    guardrails,
    deliveryFeeInr: config.baseDeliveryFeeInr,
    confirmationTtlMinutes: config.confirmationTtlMinutes,
  });
  const orderSimulator = new OrderLifecycleSimulator(
    config.orderSimulatorIntervalMs
  );
  orderService.setOrderEventListener((order) => {
    orderSimulator.broadcast(order);
  });

  const preferenceService = new PreferenceService(guardrails);
  const groupOrderService = new GroupOrderService({
    guardrails,
    etaService,
    deliveryFeeInr: config.baseDeliveryFeeInr,
  });

  return {
    etaService,
    guardrails,
    authService,
    catalogService,
    cartService,
    orderService,
    orderSimulator,
    preferenceService,
    groupOrderService,
  };
}

export * from "./etaService.js";
export * from "./authService.js";
export * from "./catalogService.js";
export * from "./cartService.js";
export * from "./orderService.js";
export * from "./orderLifecycleSimulator.js";
export * from "./preferenceService.js";
export * from "./groupOrderService.js";
