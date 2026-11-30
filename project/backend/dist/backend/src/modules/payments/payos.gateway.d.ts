import { ConfigService } from '@nestjs/config';
import PayOS = require('@payos/node');
export declare class PayosGateway {
    private config;
    constructor(config: ConfigService);
    private client;
    private bounded;
    create(data: Parameters<PayOS['createPaymentLink']>[0]): Promise<import("@payos/node/lib/type").CheckoutResponseDataType>;
    get(orderCode: number): Promise<import("@payos/node/lib/type").PaymentLinkDataType>;
    verify(body: any): import("@payos/node/lib/type").WebhookDataType;
}
