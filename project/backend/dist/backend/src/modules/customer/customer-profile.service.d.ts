import { Customer } from '../../entities/user.entity';
export interface CustomerProfileView {
    id: number;
    full_name: string;
    email: string;
    phone: string | null;
    date_of_birth: string | null;
    id_type: 'cccd' | 'passport' | null;
    id_number: string | null;
    has_account: boolean;
    account_created_at: Date | null;
    email_verified_at: Date | null;
    wallet_balance: number;
    wallet_available: number;
}
export declare function toCustomerProfile(customer: Customer): CustomerProfileView;
