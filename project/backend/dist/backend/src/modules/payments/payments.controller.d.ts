import { PaymentsService } from './payments.service';
declare class CreatePaymentDto {
    booking_id: number;
    use_wallet?: boolean;
}
export declare class PaymentsController {
    private readonly paymentsService;
    constructor(paymentsService: PaymentsService);
    createPayOSUrl(req: any, body: CreatePaymentDto): Promise<{
        payment_id: number;
        booking_id: number;
        amount: number;
        status: string;
        checkout_url: string;
        order_code: number;
        review_required: boolean;
        wallet_used: number;
    } | {
        booking_id: number;
        amount: number;
        status: string;
        wallet_used: number;
    }>;
    wallet(req: any): Promise<{
        balance: number;
        available: number;
    }>;
    status(req: any, id: number): Promise<{
        booking_id: number;
        payments: {
            payment_id: number;
            booking_id: number;
            amount: number;
            status: string;
            checkout_url: string;
            order_code: number;
            review_required: boolean;
            wallet_used: number;
        }[];
    }>;
    handlePayOSWebhook(body: any): Promise<{
        success: boolean;
        ignored: boolean;
    } | {
        success: boolean;
        ignored?: undefined;
    }>;
}
export {};
