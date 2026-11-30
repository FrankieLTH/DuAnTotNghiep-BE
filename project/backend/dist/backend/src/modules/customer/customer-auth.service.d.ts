import { OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import Redis from 'ioredis';
import { CustomerMailService } from './customer-mail.service';
import { Customer } from '../../entities/user.entity';
export declare class CustomerAuthService implements OnModuleDestroy {
    private config;
    private jwt;
    private db;
    private mail;
    readonly redis: Redis;
    private memStore;
    private redisAvailable;
    constructor(config: ConfigService, jwt: JwtService, db: DataSource, mail: CustomerMailService);
    onModuleDestroy(): void;
    normalize(email: string): string;
    private digest;
    private key;
    private memGet;
    private memSet;
    private memDel;
    requestOtp(emailInput: string, purpose: 'lookup' | 'booking' | 'account', ip: string): Promise<{
        message: string;
        expires_in: number;
        retry_after: number;
        dev_code: string;
    }>;
    lookupCheck(emailInput: string, ip: string): Promise<{
        has_bookings: boolean;
        has_customer: boolean;
        message: string;
    }>;
    verifyOtp(emailInput: string, purpose: 'lookup' | 'booking' | 'account', code: string): Promise<{
        has_bookings?: boolean;
        access_token: string;
        customer: import("./customer-profile.service").CustomerProfileView;
        scope: "lookup" | "account";
        expires_in: number;
    }>;
    credentialVersion(customer: Customer): string;
    accountVersion(customer: Customer): string;
    issueSession(customer: Customer, scope: 'account' | 'lookup', hasBookings?: boolean): Promise<{
        has_bookings?: boolean;
        access_token: string;
        customer: import("./customer-profile.service").CustomerProfileView;
        scope: "lookup" | "account";
        expires_in: number;
    }>;
    profile(customer: Customer): import("./customer-profile.service").CustomerProfileView;
    authenticate(token: string): Promise<{
        customer: Customer;
        scope: any;
        jti: any;
    }>;
    logout(jti: string): Promise<{
        message: string;
    }>;
}
