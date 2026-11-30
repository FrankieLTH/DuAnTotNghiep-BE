import { DataSource } from 'typeorm';
export declare class VoucherService {
    private readonly db;
    constructor(db: DataSource);
    private vnd;
    private normalize;
    private parseCheckout;
    private calculate;
    private validate;
    listPublic(): Promise<{
        id: number;
        code: string;
        title: string;
        discount_type: "percentage" | "fixed_amount";
        discount_value: number;
        max_discount_amount: number;
        min_order_value: number;
        start_date: string | Date;
        end_date: string | Date;
    }[]>;
    preview(code: string, orderValue: number): Promise<{
        voucher_id: number;
        code: string;
        title: string;
        discount_amount: number;
        final_price: number;
        order_value: number;
    }>;
    applyToBooking(customerId: number, bookingId: number, code: string): Promise<{
        success: boolean;
        voucher: any;
        total_price: number;
        discount_amount: number;
    }>;
    removeFromBooking(customerId: number, bookingId: number): Promise<{
        success: boolean;
        total_price: number;
        discount_amount: number;
    }>;
}
