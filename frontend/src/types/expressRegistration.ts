import type { CurrencyType, OrderPaymentStatus } from './order';
import type { MeasurementValueRequest } from './measurement';
import type { ProductType } from './production';

export type ExpressCustomerRequest = {
  firstName: string;
  lastName: string;
  phone: string;
  email?: string;
  birthDate?: string;
  occupation?: string;
  address?: string;
  notes?: string;
  heightCm?: number;
  weightKg?: number;
};

export type ExpressMeasurementRequest = {
  measuredAt?: string;
  notes?: string;
  values: MeasurementValueRequest[];
};

export type ExpressOrderRequest = {
  productType: ProductType;
  orderDate?: string;
  expectedDeliveryDate?: string;
  totalAmount?: number;
  currency?: CurrencyType;
  paymentStatus?: OrderPaymentStatus;
  notes?: string;
};

export type ExpressRegistrationRequest = {
  customer: ExpressCustomerRequest;
  measurement: ExpressMeasurementRequest;
  order: ExpressOrderRequest;
};

export type ExpressRegistrationResponse = {
  customerId: number;
  customerFullName: string;
  measurementSetId: number;
  orderId: number;
  orderNumber: string;
  productionJobId: number;
  productionJobNumber: string;
  productionStageName: string;
  message: string;
};
