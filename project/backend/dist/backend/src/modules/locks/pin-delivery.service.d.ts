import { DataSource } from 'typeorm';
import { CustomerMailService } from '../customer/customer-mail.service';
export declare class PinDeliveryService {
    private readonly db;
    private readonly mail;
    private readonly logger;
    constructor(db: DataSource, mail: CustomerMailService);
    private formatBangkok;
    private bookerEmail;
    private audit;
    ensureAndSend(bookingId: number, actor?: string, throwOnMailError?: boolean): Promise<{
        sent: boolean;
        reason: "NOT_CONFIRMED";
        pin?: undefined;
        email?: undefined;
        room_number?: undefined;
        lock_id?: undefined;
    } | {
        sent: boolean;
        reason: "VERIFICATION_PENDING";
        pin?: undefined;
        email?: undefined;
        room_number?: undefined;
        lock_id?: undefined;
    } | {
        sent: boolean;
        reason: "NO_ROOM";
        pin?: undefined;
        email?: undefined;
        room_number?: undefined;
        lock_id?: undefined;
    } | {
        sent: boolean;
        reason: "NO_LOCK";
        pin?: undefined;
        email?: undefined;
        room_number?: undefined;
        lock_id?: undefined;
    } | {
        sent: boolean;
        reason: "NO_EMAIL";
        pin: any;
        email?: undefined;
        room_number?: undefined;
        lock_id?: undefined;
    } | {
        sent: boolean;
        reason: "MAIL_FAILED";
        pin: any;
        email?: undefined;
        room_number?: undefined;
        lock_id?: undefined;
    } | {
        sent: boolean;
        email: any;
        pin: any;
        room_number: any;
        lock_id: any;
        reason?: undefined;
    }>;
}
