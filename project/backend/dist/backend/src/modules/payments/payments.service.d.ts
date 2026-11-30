import { RoomInventoryService } from '../rooms/room-inventory.service';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { CustomerMailService } from '../customer/customer-mail.service';
import { PayosGateway } from './payos.gateway';
import { PinDeliveryService } from '../locks/pin-delivery.service';
export declare class PaymentsService {
    private db;
    private gateway;
    private config;
    private mail;
    private inventory;
    private pinDelivery;
    private readonly log;
    private syncing;
    syncPending(): Promise<void>;
    constructor(db: DataSource, gateway: PayosGateway, config: ConfigService, mail: CustomerMailService, inventory: RoomInventoryService, pinDelivery: PinDeliveryService);
    private demoCharge;
    private owned;
    private view;
    wallet(customerId: number): Promise<{
        balance: number;
        available: number;
    }>;
    private checkoutUrl;
    createPayOSUrl(customerId: number, bookingId: number, useWallet?: boolean, clientOrigin?: string): Promise<{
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
    status(customerId: number, bookingId: number): Promise<{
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
    private reconcile;
    handlePayOSWebhook(body: any): Promise<{
        success: boolean;
        ignored: boolean;
    } | {
        success: boolean;
        ignored?: undefined;
    }>;
    private applyState;
    private getFrontendOrigin;
}
