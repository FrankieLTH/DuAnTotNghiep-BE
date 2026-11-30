import { Apartment } from './room.entity';
export declare class Role {
    id: number;
    role_name: string;
}
export declare class Staff {
    id: number;
    role_id: number;
    role: Role;
    apartment_id: number;
    apartment: Apartment;
    full_name: string;
    email: string;
    phone: string;
    password_hash: string;
    is_blocked: boolean;
    created_at: Date;
    updated_at: Date;
}
export declare class Customer {
    id: number;
    full_name: string;
    email: string;
    phone: string;
    date_of_birth: string | null;
    id_type: 'cccd' | 'passport' | null;
    id_number: string | null;
    password_hash: string;
    account_created_at: Date;
    email_verified_at: Date;
    wallet_balance: number;
    wallet_reserved: number;
    is_blocked: boolean;
    is_hidden: boolean;
    created_at: Date;
    updated_at: Date;
}
export declare class User {
    id: number;
    role_id: number;
    role: Role;
    full_name: string;
    email: string;
    phone: string;
    password_hash: string;
    status: string;
    created_at: Date;
    updated_at: Date;
}
