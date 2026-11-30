import { DataSource } from 'typeorm';
import { CustomerAuthService } from './customer-auth.service';
export declare class CustomerAccountService {
    private db;
    private auth;
    constructor(db: DataSource, auth: CustomerAuthService);
    activateFromBooking(customerId: number, bookingId: number): Promise<{
        activated: boolean;
        has_bookings?: boolean;
        access_token: string;
        customer: import("./customer-profile.service").CustomerProfileView;
        scope: "lookup" | "account";
        expires_in: number;
    }>;
}
