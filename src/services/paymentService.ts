import { loadStripe } from '@stripe/stripe-js';

// Environment variables
const STRIPE_KEY = (import.meta as any).env.VITE_STRIPE_PUBLISHABLE_KEY;
const MOYASAR_KEY = (import.meta as any).env.VITE_MOYASAR_PUBLISHABLE_KEY;
const TAP_KEY = (import.meta as any).env.VITE_TAP_PUBLISHABLE_KEY;

export interface PaymentDetails {
  cardNumber: string;
  expiry: string;
  cvc: string;
  fullName: string;
  email: string;
  amount: number;
  currency: string;
}

export type PaymentGateway = 'stripe' | 'moyasar' | 'tap';

class PaymentService {
  private stripePromise = STRIPE_KEY ? loadStripe(STRIPE_KEY) : null;

  /**
   * Validates a card using Stripe logic if available, otherwise fallback to local logic
   */
  async validateCard(cardNumber: string) {
    if (this.stripePromise) {
      // In a real scenario, we'd use Stripe Elements, 
      // but for standard inputs we can at least check formatting/type
      const stripe = await this.stripePromise;
      if (!stripe) return false;
      // Stripe normally handles this via Elements, here we just return true for local validation
    }
    return true; // Actual validation happens in the component for now
  }

  /**
   * Processes payment through the specified gateway (Simulated)
   * 
   * REAL IMPLEMENTATION FLOW:
   * 1. The frontend collects card data safely.
   * 2. The frontend calls a BACKEND endpoint (e.g., /api/pay).
   * 3. The Backend uses a SECRET KEY to create a PaymentIntent with the provider (Stripe/Moyasar).
   * 4. The Payment Gateway charges the customer's card.
   * 5. The money is stored in your Gateway Merchant Account.
   * 6. The Gateway transfers the money to YOUR BANK ACCOUNT (IBAN) based on your Payout settings.
   */
  async processPayment(gateway: PaymentGateway, details: PaymentDetails): Promise<{ success: boolean; transactionId?: string; error?: string }> {
    console.log(`Processing ${gateway} payment for ${details.amount} ${details.currency}...`);
    
    // Simulate API latency
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Mock success logic
    // In a real app, this would be a fetch to your server which then calls Moyasar/Tap/Stripe
    return {
      success: true,
      transactionId: `${gateway.toUpperCase()}_${Math.random().toString(36).substring(7).toUpperCase()}`
    };
  }

  /**
   * Supports GCC specific payment methods via Tap
   */
  async processTapGCC(details: PaymentDetails) {
    return this.processPayment('tap', details);
  }

  /**
   * Supports Local Saudi methods via Moyasar
   */
  async processMoyasar(details: PaymentDetails) {
    return this.processPayment('moyasar', details);
  }
}

export const paymentService = new PaymentService();
