import { Context, Next } from 'hono';
import {
  X402PaymentVerifier,
  X402_HEADERS,
  X402_ERROR_CODES,
  suiToMist,
  normalizeAsset,
  networkToCAIP2,
} from 'x402-sui';
import type {
  NetworkV2,
  NetworkType,
  PaymentRequirementsV2,
  PaymentRequiredV2,
  PaymentPayloadV2,
  SettlementResponseV2,
} from 'x402-sui';

export interface HonoPaymentConfig {
  scheme?: string;
  network: NetworkV2 | NetworkType;
  amount: string | bigint;
  asset?: string;
  payTo: string;
  maxTimeoutSeconds?: number;
  facilitatorUrl?: string;
  description?: string;
  mimeType?: string;
}

function resolveNetwork(network: NetworkV2 | NetworkType): NetworkV2 {
  if (network.includes(':')) return network as NetworkV2;
  return networkToCAIP2(network as NetworkType);
}

function getNetworkType(network: NetworkV2 | NetworkType): NetworkType {
  if (network.includes(':')) return network.split(':')[1] as NetworkType;
  return network as NetworkType;
}

export function x402PaymentMiddleware(config: HonoPaymentConfig) {
  const facilitatorUrl = config.facilitatorUrl || 'http://localhost:8085';
  const verifier = new X402PaymentVerifier(facilitatorUrl);
  const network = resolveNetwork(config.network);
  const netType = getNetworkType(config.network);
  const asset = normalizeAsset(config.asset || 'SUI', netType);

  return async (c: Context, next: Next) => {
    const paymentSignatureHeader = c.req.header(X402_HEADERS.PAYMENT_SIGNATURE);

    if (!paymentSignatureHeader) {
      const paymentRequirements: PaymentRequirementsV2 = {
        scheme: config.scheme || 'exact',
        network,
        amount: config.amount.toString(),
        asset,
        payTo: config.payTo,
        maxTimeoutSeconds: config.maxTimeoutSeconds || 300,
      };

      const paymentRequired: PaymentRequiredV2 = {
        x402Version: 2,
        resource: {
          url: c.req.url,
          description: config.description,
          mimeType: config.mimeType,
        },
        accepts: [paymentRequirements],
      };

      const headerValue = Buffer.from(JSON.stringify(paymentRequired)).toString('base64');
      c.header(X402_HEADERS.PAYMENT_REQUIRED, headerValue);
      return c.json(paymentRequired, 402);
    }

    // Decode payment payload
    let paymentPayload: PaymentPayloadV2;
    try {
      const decoded = Buffer.from(paymentSignatureHeader, 'base64').toString('utf-8');
      paymentPayload = JSON.parse(decoded);
    } catch {
      return c.json({ error: X402_ERROR_CODES.INVALID_PAYLOAD, message: 'Invalid payment-signature header' }, 400);
    }

    if (paymentPayload.x402Version !== 2) {
      return c.json({ error: X402_ERROR_CODES.INVALID_X402_VERSION, message: 'Only x402 v2 supported' }, 400);
    }

    const paymentRequirements: PaymentRequirementsV2 = {
      scheme: config.scheme || 'exact',
      network,
      amount: config.amount.toString(),
      asset,
      payTo: config.payTo,
      maxTimeoutSeconds: config.maxTimeoutSeconds || 300,
    };

    const settlementResult = await verifier.settle(paymentPayload, { paymentRequirements });

    if (!settlementResult.success) {
      return c.json({
        error: 'settlement_failed',
        message: settlementResult.errorReason || X402_ERROR_CODES.UNEXPECTED_SETTLE_ERROR,
        payer: settlementResult.payer,
      }, 502);
    }

    // Attach payment info to context
    c.set('payment', settlementResult);

    const paymentResponse = {
      success: settlementResult.success,
      payer: settlementResult.payer,
      transaction: settlementResult.transaction,
      network: settlementResult.network,
    };
    c.header(X402_HEADERS.PAYMENT_RESPONSE, Buffer.from(JSON.stringify(paymentResponse)).toString('base64'));

    await next();
  };
}

export interface DynamicPaymentConfig {
  scheme?: string;
  network: NetworkV2 | NetworkType;
  asset?: string;
  maxTimeoutSeconds?: number;
  facilitatorUrl?: string;
  description?: string;
  mimeType?: string;
  resolve: (c: Context) => Promise<{ payTo: string; amount: string }>;
}

export function x402DynamicPaymentMiddleware(config: DynamicPaymentConfig) {
  const facilitatorUrl = config.facilitatorUrl || 'http://localhost:8085';
  const verifier = new X402PaymentVerifier(facilitatorUrl);
  const network = resolveNetwork(config.network);
  const netType = getNetworkType(config.network);
  const asset = normalizeAsset(config.asset || 'SUI', netType);

  return async (c: Context, next: Next) => {
    // Resolve dynamic payTo and amount from context
    const { payTo, amount } = await config.resolve(c);

    const paymentSignatureHeader = c.req.header(X402_HEADERS.PAYMENT_SIGNATURE);

    if (!paymentSignatureHeader) {
      const paymentRequirements: PaymentRequirementsV2 = {
        scheme: config.scheme || 'exact',
        network,
        amount,
        asset,
        payTo,
        maxTimeoutSeconds: config.maxTimeoutSeconds || 300,
      };

      const paymentRequired: PaymentRequiredV2 = {
        x402Version: 2,
        resource: {
          url: c.req.url,
          description: config.description,
          mimeType: config.mimeType,
        },
        accepts: [paymentRequirements],
      };

      const headerValue = Buffer.from(JSON.stringify(paymentRequired)).toString('base64');
      c.header(X402_HEADERS.PAYMENT_REQUIRED, headerValue);
      return c.json(paymentRequired, 402);
    }

    // Decode payment payload
    let paymentPayload: PaymentPayloadV2;
    try {
      const decoded = Buffer.from(paymentSignatureHeader, 'base64').toString('utf-8');
      paymentPayload = JSON.parse(decoded);
    } catch {
      return c.json({ error: X402_ERROR_CODES.INVALID_PAYLOAD, message: 'Invalid payment-signature header' }, 400);
    }

    if (paymentPayload.x402Version !== 2) {
      return c.json({ error: X402_ERROR_CODES.INVALID_X402_VERSION, message: 'Only x402 v2 supported' }, 400);
    }

    const paymentRequirements: PaymentRequirementsV2 = {
      scheme: config.scheme || 'exact',
      network,
      amount,
      asset,
      payTo,
      maxTimeoutSeconds: config.maxTimeoutSeconds || 300,
    };

    console.log('[x402-dynamic] Settling payment:', { payTo, amount, network, asset });
    const settlementResult = await verifier.settle(paymentPayload, { paymentRequirements });
    console.log('[x402-dynamic] Settlement result:', JSON.stringify(settlementResult));

    if (!settlementResult.success) {
      return c.json({
        error: 'settlement_failed',
        message: settlementResult.errorReason || X402_ERROR_CODES.UNEXPECTED_SETTLE_ERROR,
        payer: settlementResult.payer,
      }, 502);
    }

    // Attach payment info to context
    c.set('payment', settlementResult);

    const paymentResponse = {
      success: settlementResult.success,
      payer: settlementResult.payer,
      transaction: settlementResult.transaction,
      network: settlementResult.network,
    };
    c.header(X402_HEADERS.PAYMENT_RESPONSE, Buffer.from(JSON.stringify(paymentResponse)).toString('base64'));

    await next();
  };
}

export function getPayment(c: Context): SettlementResponseV2 | undefined {
  return c.get('payment');
}
